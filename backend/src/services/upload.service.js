import { Queue } from 'bullmq';
import { getBullMQConnection } from '../config/redis.js';
import Post from '../models/Post.js';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';

let uploadQueue = null;

export const getUploadQueue = () => {
  if (!uploadQueue) {
    const { connection } = getBullMQConnection();
    uploadQueue = new Queue('upload', { connection: { ...connection, maxRetriesPerRequest: 1, commandTimeout: 3000, connectTimeout: 3000 } });
    uploadQueue.on('error', error => console.error('Upload queue:', error.message));
  }
  return uploadQueue;
};

/**
 * Create a post entry and queue the upload job.
 */
export const createUploadJob = async (user, metadata, files, uploadRequestId) => {
  let uploadFingerprint;
  if (uploadRequestId) {
    const fingerprint = createHash('sha256');
    fingerprint.update(JSON.stringify(metadata));
    for (const file of files) {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(file.path)) hash.update(chunk);
      fingerprint.update(JSON.stringify([file.originalname, file.mimetype, file.size, hash.digest('hex')]));
    }
    uploadFingerprint = fingerprint.digest('hex');
  }
  const stagedFiles = files.map(file => ({
    tempPath: path.resolve(file.path),
    originalname: file.originalname,
    mimetype: file.mimetype,
    size: file.size,
  }));
  // Persist the upload intent before attempting delivery to Redis.
  let post;
  try {
    post = await Post.create({
      author: user._id,
      course: metadata.course,
      semester: metadata.semester || '',
      year: metadata.year || '',
      session: metadata.session || '',
      subject: metadata.subject,
      teacher: metadata.teacher || '',
      description: metadata.description || '',
      tags: metadata.tags || [],
      files: files.map((f) => ({
        filename: f.originalname,
        mimetype: f.mimetype,
        size: f.size,
      })),
      stagedFiles,
      uploadRequestId,
      uploadFingerprint,
      visible: false,
      status: 'processing',
    });
  } catch (error) {
    if (!uploadRequestId || error.code !== 11000) throw error;
    const existing = await Post.findOne({ author: user._id, uploadRequestId }).select('+uploadFingerprint');
    if (!existing) throw error;
    if (existing.uploadFingerprint !== uploadFingerprint) {
      const conflict = new Error('Upload request key was already used for different content');
      conflict.status = 409;
      throw conflict;
    }
    await Promise.allSettled(files.map(file => fs.unlink(file.path)));
    return { post: existing, replayed: true };
  }

  try {
    let timeout;
    try {
      await Promise.race([enqueueUpload(post, stagedFiles), new Promise((_, reject) => {
        const dispatchTimeout = process.env.NODE_ENV === 'test' && process.env.BENCH_INLINE_UPLOAD === '1' ? 120000 : 4000;
        timeout = setTimeout(() => reject(new Error('Upload dispatch timed out')), dispatchTimeout);
      })]);
    } finally { clearTimeout(timeout); }
  } catch (error) {
    // The durable intent remains recoverable on the shared staging volume.
    console.error('Upload dispatch deferred:', error.message);
  }
  return { post, replayed: false };
};

const enqueueUpload = (post, files) => getUploadQueue().add('process-upload', {
  postId: String(post._id), userId: String(post.author), files,
}, {
  jobId: String(post._id), attempts: 3,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: 100, removeOnFail: 50,
});

export const recoverUploads = async () => {
  const queue = getUploadQueue();
  const posts = await Post.find({ status: 'processing', 'stagedFiles.0': { $exists: true } })
    .select('+stagedFiles').sort({ createdAt: 1 }).limit(100).lean();
  for (const post of posts) {
    const job = await queue.getJob(String(post._id));
    if (!job) await enqueueUpload(post, post.stagedFiles);
    else if (await job.isFailed()) {
      await Post.updateOne({ _id: post._id, status: 'processing' }, {
        $set: { status: 'failed', visible: false }, $unset: { stagedFiles: '' },
      });
      await Promise.allSettled(post.stagedFiles.map(file => fs.unlink(file.tempPath)));
    }
  }
};

export const cleanupOrphanedUploads = async () => {
  const directory = path.resolve(process.env.UPLOAD_TMP_DIR || 'tmp');
  let entries;
  try { entries = await fs.opendir(directory); }
  catch (error) { if (error.code === 'ENOENT') return 0; throw error; }
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  let removed = 0;
  for await (const entry of entries) {
    if (!entry.isFile() || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.[a-z0-9]{1,10})?$/i.test(entry.name)) continue;
    const file = path.join(directory, entry.name);
    try {
      if ((await fs.stat(file)).mtimeMs >= cutoff) continue;
      if (await Post.exists({ 'stagedFiles.tempPath': file })) continue;
      await fs.unlink(file);
      removed++;
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Abandoned upload cleanup failed:', error.message);
    }
  }
  return removed;
};

export const closeUploadQueue = async () => {
  if (uploadQueue) await uploadQueue.close();
  uploadQueue = null;
};

export default { getUploadQueue, createUploadJob };
