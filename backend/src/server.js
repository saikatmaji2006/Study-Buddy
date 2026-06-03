import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import connectDB from './config/db.js';
import { initFirebase } from './config/firebase.js';
import { initCloudinary } from './config/cloudinary.js';
import { getRedis } from './config/redis.js';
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
app.use(generalLimiter);

// ── Routes ──

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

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
  console.error('Unhandled error:', err);
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

// ── Start Server ──

const start = async () => {
  try {
    // Connect to MongoDB
    await connectDB();

    // Initialize services
    initFirebase();
    initCloudinary();

    // Initialize Redis
    try {
      getRedis();
    } catch (err) {
      console.warn('Redis not available. Caching and queues disabled.');
    }

    // Start background workers
    try {
      startUploadWorker();
    } catch (err) {
      console.warn('Upload worker failed to start:', err.message);
    }

    // Start cron jobs
    startLeaderboardCron();

    app.listen(PORT, () => {
      console.log(`\n🚀 NotesShare API running on http://localhost:${PORT}`);
      console.log(`📋 Health check: http://localhost:${PORT}/api/health\n`);
    });
  } catch (error) {
    console.error('Fatal startup error:', error);
    process.exit(1);
  }
};

start();

export default app;
