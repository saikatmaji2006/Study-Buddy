import 'dotenv/config';
import mongoose from 'mongoose';
import path from 'node:path';
import connectDB from '../config/db.js';
import { initCloudinary } from '../config/cloudinary.js';
import { startUploadWorker } from './upload.worker.js';
import { closeUploadQueue } from '../services/upload.service.js';
import { getRedis } from '../config/redis.js';
import { startLeaderboardCron } from '../jobs/leaderboardCron.js';

if (process.env.NODE_ENV === 'production' && (!process.env.UPLOAD_TMP_DIR || !path.isAbsolute(process.env.UPLOAD_TMP_DIR) || !process.env.CLAMAV_HOST)) throw new Error('UPLOAD_TMP_DIR and CLAMAV_HOST are required');
await connectDB();
initCloudinary();
const worker = startUploadWorker();
await worker.waitUntilReady();
const stopCron = process.env.RUN_LEADERBOARD_CRON === 'true' ? startLeaderboardCron() : null;

async function shutdown() {
  stopCron?.();
  await worker.close();
  await closeUploadQueue();
  getRedis().disconnect();
  await mongoose.disconnect();
  process.exit(0);
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
