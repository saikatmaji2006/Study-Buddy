import { Queue } from 'bullmq';
import { getBullMQConnection } from '../config/redis.js';
import Post from '../models/Post.js';

let uploadQueue = null;

export const getUploadQueue = () => {
  if (!uploadQueue) {
    const { connection } = getBullMQConnection();
    uploadQueue = new Queue('upload', { connection });
  }
  return uploadQueue;
};

/**
 * Create a post entry and queue the upload job.
 */
export const createUploadJob = async (user, metadata, files) => {
  // Create the post in "processing" state
  const post = await Post.create({
    author: user._id,
    section: metadata.section,
    course: metadata.course,
    semester: metadata.semester || '',
    subject: metadata.subject,
    teacher: metadata.teacher || '',
    description: metadata.description || '',
    tags: metadata.tags || [],
    files: files.map((f) => ({
      filename: f.originalname,
      mimetype: f.mimetype,
      size: f.size,
    })),
    visible: false,
    status: 'processing',
  });

  // Queue upload job
  const queue = getUploadQueue();
  await queue.add(
    'process-upload',
    {
      postId: post._id.toString(),
      userId: user._id.toString(),
      files: files.map((f) => ({
        tempPath: f.path,
        originalname: f.originalname,
        mimetype: f.mimetype,
        size: f.size,
      })),
    },
    {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 5000,
      },
      removeOnComplete: 100,
      removeOnFail: 50,
    }
  );

  return post;
};

export default { getUploadQueue, createUploadJob };
