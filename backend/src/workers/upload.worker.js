import { Worker } from 'bullmq';
import { getBullMQConnection } from '../config/redis.js';
import { uploadOriginal, uploadPreview } from '../services/cloudinary.service.js';
import { isImageSafe, loadModel } from '../services/nsfw.service.js';
import { invalidateCache } from '../services/feed.service.js';
import { createNotification } from '../services/notification.service.js';
import Post from '../models/Post.js';
import fs from 'fs';
import path from 'path';

const AUTO_APPROVE = process.env.AUTO_APPROVE_SAFE_POSTS !== 'false';

/**
 * Process a single upload job.
 * Steps: Cloudinary original upload → Cloudinary preview → NSFW check → DB update
 */
const processUpload = async (job) => {
  const { postId, userId, files } = job.data;
  console.log(`Processing upload job for post ${postId} with ${files.length} files`);

  const post = await Post.findById(postId);
  if (!post) throw new Error(`Post ${postId} not found`);

  let allSafe = true;
  const updatedFiles = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const progress = Math.round(((i + 1) / files.length) * 100);

    try {
      // Verify temp file exists before attempting uploads
      if (!fs.existsSync(file.tempPath)) {
        throw new Error(`Temp file not found: ${file.tempPath}. File may have been deleted before worker picked up the job.`);
      }

      // 1. Upload original file to Cloudinary for storage & download
      let originalId = '';
      let downloadUrl = '';
      try {
        const ext = path.extname(file.originalname);
        const origPublicId = `post_${postId}_orig_${i}${ext}`;
        console.log(`  [${i+1}/${files.length}] Uploading original to Cloudinary: ${file.originalname}`);
        const origResult = await uploadOriginal(file.tempPath, origPublicId, file.mimetype);
        originalId = origResult.publicId;
        downloadUrl = origResult.downloadUrl;
        console.log(`  [${i+1}/${files.length}] Original upload done: ${originalId}`);
      } catch (origError) {
        console.error(`  [${i+1}/${files.length}] Original upload failed: ${origError.message}`);
      }

      // 2. Generate preview via Cloudinary (first-page thumbnail for PDFs, optimized thumb for images)
      let cloudId = '';
      let previewUrl = '';
      try {
        const publicId = `post_${postId}_file_${i}`;

        console.log(`  [${i+1}/${files.length}] Generating preview on Cloudinary...`);
        const cloudResult = await uploadPreview(
          file.tempPath,
          publicId,
          file.mimetype
        );
        cloudId = cloudResult.publicId;
        previewUrl = cloudResult.previewUrl;
        // If original upload failed, use preview URL as download fallback
        if (!downloadUrl && previewUrl) {
          downloadUrl = previewUrl;
        }
        console.log(`  [${i+1}/${files.length}] Preview done: ${previewUrl}`);
      } catch (cloudError) {
        console.error(`  [${i+1}/${files.length}] Preview upload failed: ${cloudError.message}`);
      }

      // 3. NSFW check on preview
      let safe = true;
      try {
        if (file.mimetype.startsWith('image/')) {
          const imageBuffer = fs.readFileSync(file.tempPath);
          const result = await isImageSafe(imageBuffer);
          safe = result.safe;
        }
      } catch (nsfwError) {
        console.warn(`NSFW check failed for file ${i}:`, nsfwError.message);
      }

      if (!safe) allSafe = false;

      updatedFiles.push({
        cloudinaryOriginalId: originalId,
        downloadUrl,
        cloudinaryPublicId: cloudId,
        previewUrl,
        filename: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        safe,
      });
    } catch (fileError) {
      console.error(`ERROR processing file ${i} (${file.originalname}):`, fileError.message);
      console.error('  Full error:', fileError.stack || fileError);
      updatedFiles.push({
        cloudinaryOriginalId: '',
        downloadUrl: '',
        cloudinaryPublicId: '',
        previewUrl: '',
        filename: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        safe: true,
      });
    }

    // Cleanup temp file
    try {
      if (fs.existsSync(file.tempPath)) {
        fs.unlinkSync(file.tempPath);
      }
    } catch (cleanupError) {
      console.warn(`Cleanup failed for ${file.tempPath}:`, cleanupError.message);
    }

    await job.updateProgress(progress);
  }

  // Update post with processed files
  const visible = AUTO_APPROVE && allSafe;
  await Post.findByIdAndUpdate(postId, {
    files: updatedFiles,
    visible,
    flagged: !allSafe,
    status: 'ready',
  });

  // Invalidate feed cache
  await invalidateCache(post.section);

  // Notify admin if flagged
  if (!allSafe) {
    console.log(`Post ${postId} flagged for NSFW content`);
  }

  // Notify user if auto-approved
  if (visible) {
    await createNotification({
      recipient: post.author,
      type: 'post_approved',
      postId: post._id,
      message: `Your notes on "${post.subject}" are now live!`,
    });
  }

  console.log(`Upload job completed for post ${postId}. Visible: ${visible}`);
  return { postId, visible, filesProcessed: updatedFiles.length };
};

/**
 * Start the upload worker.
 */
export const startUploadWorker = () => {
  const { connection } = getBullMQConnection();

  const worker = new Worker('upload', processUpload, {
    connection,
    concurrency: 2,
    limiter: {
      max: 5,
      duration: 60000,
    },
  });

  worker.on('completed', (job, result) => {
    console.log(`Job ${job.id} completed:`, result);
  });

  worker.on('failed', (job, err) => {
    console.error(`Job ${job?.id} failed:`, err.message);
    // Mark post as failed
    if (job?.data?.postId) {
      Post.findByIdAndUpdate(job.data.postId, { status: 'failed' }).catch(console.error);
    }
  });

  worker.on('error', (err) => {
    console.error('Worker error:', err.message);
  });

  console.log('Upload worker started');
  return worker;
};

// Load NSFW model at startup
loadModel().catch(console.warn);

export default { startUploadWorker };
