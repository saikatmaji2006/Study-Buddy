import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import Post from './models/Post.js';
import Thanks from './models/Thanks.js';
import AdminAudit from './models/AdminAudit.js';
import Leaderboard from './models/Leaderboard.js';
import Notification from './models/Notification.js';
import { closeUploadQueue } from './services/upload.service.js';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import connectDB from './config/db.js';
import User from './models/User.js';
import { initFirebase } from './config/firebase.js';
import { initCloudinary } from './config/cloudinary.js';
import { getRedis } from './config/redis.js';
import { seedSemesters } from './services/semester.service.js';
import { generalLimiter } from './middleware/rateLimiter.js';
import { startUploadWorker } from './workers/upload.worker.js';
import { startLeaderboardCron } from './jobs/leaderboardCron.js';

import authRoutes from './routes/auth.routes.js';
import postRoutes from './routes/post.routes.js';
import adminRoutes from './routes/admin.routes.js';
import leaderboardRoutes from './routes/leaderboard.routes.js';
import notificationRoutes from './routes/notification.routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure tmp directory exists for file uploads
const tmpDir = path.join(__dirname, '..', 'tmp');
if (!fs.existsSync(tmpDir)) {
  fs.mkdirSync(tmpDir, { recursive: true });
}

const app = express();
const PORT = process.env.PORT || 5000;
const production = process.env.NODE_ENV === 'production';
app.disable('x-powered-by');
if (process.env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));

// ── Middleware ──

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
}));

app.use(morgan('dev'));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));


// ── Routes ──

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

app.get('/api/ready', async (_req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) throw new Error('Database unavailable');
    await Promise.all([mongoose.connection.db.command({ ping: 1 }), getRedis().ping()]);
    res.json({ status: 'ready' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});
app.use('/api', generalLimiter);

app.use('/api/auth', authRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/notifications', notificationRoutes);

// ── 404 Handler ──

app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// ── Global Error Handler ──

app.use((err, req, res, _next) => {
  if (res.headersSent) return _next(err);
  console.error('Unhandled error:', err.message);
  res.status(err.status || 500).json({
    error: err.status === 503 ? 'Service temporarily unavailable' : process.env.NODE_ENV === 'production' ? 'Request failed' : err.message,
  });
});

// ── Start Server ──

const start = async () => {
  try {
    if (production) {
      for (const key of ['MONGODB_URI', 'REDIS_URL', 'FRONTEND_URL', 'UPLOAD_TMP_DIR']) {
        if (!process.env[key]) throw new Error(key + ' is required in production');
      }
      if (new URL(process.env.FRONTEND_URL).protocol !== 'https:') throw new Error('Production frontend must use HTTPS');
      if (!path.isAbsolute(process.env.UPLOAD_TMP_DIR)) throw new Error('UPLOAD_TMP_DIR must be absolute');
      if (process.env.RUN_UPLOAD_WORKER === 'true' && !process.env.CLAMAV_HOST) throw new Error('CLAMAV_HOST is required for upload workers');
    }
    initFirebase();
    initCloudinary();
    await connectDB();
    await Promise.all([User, Post, Thanks, Leaderboard, Notification, AdminAudit].map(model => model.init()));
    await seedSemesters();
    await getRedis().ping();
    const worker = process.env.RUN_UPLOAD_WORKER === 'true' || (!production && process.env.RUN_UPLOAD_WORKER !== 'false')
      ? startUploadWorker() : null;
    if (worker) await worker.waitUntilReady();
    const stopCron = process.env.RUN_LEADERBOARD_CRON === 'true' || (!production && process.env.RUN_LEADERBOARD_CRON !== 'false')
      ? startLeaderboardCron() : null;
    const server = app.listen(PORT, () => console.log('StudyBuddy API listening on port ' + PORT));
    let stopping = false;
    const shutdown = async () => {
      if (stopping) return;
      stopping = true;
      const deadline = setTimeout(() => process.exit(1), 30000);
      deadline.unref();
      stopCron?.();
      server.closeIdleConnections?.();
      await new Promise(resolve => server.close(resolve));
      await worker?.close();
      await closeUploadQueue();
      await mongoose.disconnect();
      getRedis().disconnect();
      clearTimeout(deadline);
      process.exit(0);
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    console.error('Fatal startup error:', error.message);
    process.exit(1);
  }
};

start();

export default app;
