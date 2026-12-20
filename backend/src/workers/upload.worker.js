import { Worker, UnrecoverableError } from 'bullmq';
import { getBullMQConnection } from '../config/redis.js';
import { uploadOriginal, uploadPreview, deleteOriginal, deletePreview } from '../services/cloudinary.service.js';
import { isImageSafe, loadModel } from '../services/nsfw.service.js';
import { invalidateCache } from '../services/feed.service.js';
import { createNotification } from '../services/notification.service.js';
import { computeLeaderboard } from '../services/leaderboard.service.js';
import Post from '../models/Post.js';
import User from '../models/User.js';
import { recoverUploads, cleanupOrphanedUploads } from '../services/upload.service.js';
import fs from 'fs';
import path from 'path';
import { validateFileContent } from '../middleware/upload.js';
import { scanUpload } from '../services/malware.service.js';


const unsignedAssetUrl = url => url.replace(/\/s--[^/]+--\//, '/');

const cleanupFiles = async (files) => {
  await Promise.all(files.map(file => fs.promises.unlink(file.tempPath).catch(error => {
    if (error.code !== 'ENOENT') console.warn('Temporary file cleanup failed:', error.message);
  })));
};

export const processUpload = async (job) => {
  const { postId, files } = job.data;
  const post = await Post.findById(postId);
  if (!post || post.status !== 'processing') {
    await cleanupFiles(files);
    if (!post || post.status !== 'ready') throw new Error('Post no longer accepts processing');
    return { postId, visible: post.visible, filesProcessed: post.files.length };
  }

  let allSafe = true;
  let visible = false;
  const updatedFiles = [];
  const uploadedAssets = [];

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      await validateFileContent(file.tempPath, file.mimetype);
      const scan = await scanUpload(file.tempPath);
      if (scan.infected) throw new UnrecoverableError('Malware detected in upload');

      // Images require a successful moderation check. PDFs have already passed file validation and the configured malware scan.
      const result = file.mimetype.startsWith('image/')
        ? await isImageSafe(await fs.promises.readFile(file.tempPath))
        : { safe: true };
      const safe = result.safe;
      allSafe = allSafe && safe;

      const originalId = `post_${postId}_orig_${i}${path.extname(file.originalname)}`;
      const original = await uploadOriginal(file.tempPath, originalId, file.mimetype);
      uploadedAssets.push({ original: true, id: original.publicId, type: original.deliveryType });
      const preview = await uploadPreview(file.tempPath, `post_${postId}_file_${i}`, file.mimetype);
      uploadedAssets.push({ original: false, id: preview.publicId, type: preview.deliveryType });
      if (!original.downloadUrl || !preview.previewUrl) throw new Error('File delivery URL missing');
      if (process.env.NODE_ENV === 'production' && (original.deliveryType !== 'authenticated' || preview.deliveryType !== 'authenticated' || !original.format || !preview.format)) throw new Error('Protected asset metadata missing');

      updatedFiles.push({
        cloudinaryOriginalId: original.publicId,
        downloadUrl: original.deliveryType === 'authenticated' ? unsignedAssetUrl(original.downloadUrl) : original.downloadUrl,
        cloudinaryPublicId: preview.publicId,
        previewUrl: preview.deliveryType === 'authenticated' ? unsignedAssetUrl(preview.previewUrl) : preview.previewUrl,
        filename: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        safe,
        malwareScannedAt: scan.scanned ? new Date() : null,
        deliveryType: original.deliveryType || 'upload',
        originalFormat: original.format,
        previewFormat: preview.format,
      });
      await job.updateProgress(Math.round((i + 1) / files.length * 100));
    }

    const verifiedAuthor = await User.exists({ _id: post.author, status: 'verified', deletedAt: null });
    visible = process.env.AUTO_APPROVE_SAFE_POSTS !== 'false' && allSafe && Boolean(verifiedAuthor);
    const completed = await Post.findOneAndUpdate(
      { _id: postId, status: 'processing' },
      { $set: { files: updatedFiles, visible, flagged: !allSafe, status: 'ready' }, $unset: { stagedFiles: '' } },
      { new: true }
    );
    if (!completed) throw new Error('Post was removed or changed during processing');
  } catch (error) {
    // Keep local inputs for retry and remove assets created by this attempt.
    await Promise.allSettled(uploadedAssets.map(asset =>
      asset.original ? deleteOriginal(asset.id, asset.type) : deletePreview(asset.id, asset.type)
    ));
    throw error;
  }

  // Only remove staged input once the completed post has been stored.
  await cleanupFiles(files);
  await invalidateCache();
  if (visible) {
    await computeLeaderboard().catch(error => console.error('Leaderboard refresh:', error.message));
    try {
      await createNotification({
        recipient: post.author,
        type: 'post_approved',
        postId: post._id,
        message: `Your notes on "${post.subject}" are now live!`,
      });
    } catch (error) {
      console.error('Upload notification failed:', error.message);
    }
  }
  return { postId, visible, filesProcessed: updatedFiles.length };
};

/**
 * Start the upload worker.
 */
export const startUploadWorker = () => {
  loadModel().catch(console.warn);
  const { connection } = getBullMQConnection();

  const concurrency = Number(process.env.UPLOAD_WORKER_CONCURRENCY || 2);
  const jobsPerMinute = Number(process.env.UPLOAD_JOBS_PER_MINUTE || 5);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16 ||
      !Number.isInteger(jobsPerMinute) || jobsPerMinute < 1 || jobsPerMinute > 1000) {
    throw new Error('Invalid upload worker capacity settings');
  }
  const worker = new Worker('upload', processUpload, {
    connection,
    concurrency,
    limiter: {
      max: jobsPerMinute,
      duration: 60000,
    },
  });

  worker.on('completed', (job, result) => {
    console.log(`Job ${job.id} completed:`, result);
  });

  worker.on('failed', (job, err) => {
    console.error(`Job ${job?.id} failed:`, err.message);
    if (job?.data?.postId && (err.name === 'UnrecoverableError' || job.attemptsMade >= (job.opts.attempts || 1))) {
      Post.updateOne({ _id: job.data.postId, status: 'processing' }, { $set: { status: 'failed', visible: false }, $unset: { stagedFiles: '' } })
        .then(() => cleanupFiles(job.data.files || []))
        .catch(console.error);
    }
  });

  worker.on('error', (err) => {
    console.error('Worker error:', err.message);
  });

  let recovering = false;
  const recover = async () => {
    if (recovering) return;
    recovering = true;
    try { await recoverUploads(); } catch (error) { console.error('Upload recovery:', error.message); }
    finally { recovering = false; }
  };
  const timer = setInterval(recover, 30000);
  timer.unref();
  let cleaning = false;
  const cleanupTimer = setInterval(async () => {
    if (cleaning) return;
    cleaning = true;
    try { await cleanupOrphanedUploads(); } catch (error) { console.error('Staged upload cleanup:', error.message); }
    finally { cleaning = false; }
  }, 60 * 60 * 1000);
  cleanupTimer.unref();
  worker.once('closed', () => { clearInterval(timer); clearInterval(cleanupTimer); });
  console.log('Upload worker started');
  return worker;
};

export default { startUploadWorker };
