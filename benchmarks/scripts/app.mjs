import { Writable } from 'node:stream';
import fs from 'node:fs/promises';
import path from 'node:path';
import { guard, base, mediaDir, requireBackend, sleep } from './env.mjs';

export async function createBenchmarkApp() {
  guard();
  const express = requireBackend('express');
  const helmet = requireBackend('helmet');
  const cors = requireBackend('cors');
  const mongoose = requireBackend('mongoose');
  const { initFirebase } = await import('../../backend/src/config/firebase.js');
  const { getRedis } = await import('../../backend/src/config/redis.js');
  const { cloudinary, initCloudinary } = await import('../../backend/src/config/cloudinary.js');
  const realUploadStream = cloudinary.uploader.upload_stream;
  const realDestroy = cloudinary.uploader.destroy;
  const realUrl = cloudinary.url;
  initFirebase();
  initCloudinary();
  const redis = getRedis();
  try {
    const originalGet = redis.get.bind(redis);
    let cache = true;
    let metrics = emptyMetrics();
    function emptyMetrics() { return { mongoReads: 0, feedReads: 0, authReads: 0, mongoWrites: 0, hits: 0, misses: 0 }; }
    redis.get = async (key, ...args) => {
      if (!cache && key === 'feed:version') throw new Error('Benchmark feed caching disabled');
      const value = await originalGet(key, ...args);
      if (key.startsWith('feed:v') && key !== 'feed:version') {
        if (value) metrics.hits++;
        else metrics.misses++;
      }
      return value;
    };
    await mongoose.connect(process.env.MONGODB_URI, { maxPoolSize: 10, monitorCommands: true, serverSelectionTimeoutMS: 5000 });
    const listener = event => {
      const command = event.commandName;
      if (['find', 'aggregate', 'count', 'distinct', 'getMore'].includes(command)) {
        metrics.mongoReads++;
        const collection = event.command[command] || event.command.collection;
        if (collection === 'posts' || (collection === 'users' && event.command.filter?._id?.$in)) metrics.feedReads++;
        if (collection === 'users' && event.command.filter?.uid) metrics.authReads++;
      }
      if (['insert', 'update', 'delete', 'findAndModify'].includes(command)) metrics.mongoWrites++;
    };
    mongoose.connection.getClient().on('commandStarted', listener);

    // Replace only the vendor boundary. The real Cloudinary service, worker and persistence run.
    let failNext = false;
    let storageDelay = 40;
    const storagePath = id => path.join(mediaDir, encodeURIComponent(id));
    const mediaURL = id => base + '/fixture-media/' + encodeURIComponent(id);
    cloudinary.uploader.upload_stream = (opts, callback) => {
      const chunks = [];
      return new Writable({
        write(chunk, _enc, done) { chunks.push(Buffer.from(chunk)); done(); },
        final(done) {
          (async () => {
            await sleep(storageDelay);
            if (failNext) { failNext = false; callback(new Error('Injected transient storage failure')); return; }
            const id = opts.folder + '/' + opts.public_id;
            const bytes = Buffer.concat(chunks);
            let output = bytes;
            if (opts.folder.endsWith('/previews')) {
              const sharp = requireBackend('sharp');
              output = await sharp(bytes).resize(224, 224, { fit: 'inside' }).jpeg().toBuffer();
            }
            await fs.writeFile(storagePath(id), output);
            callback(null, { public_id: id, secure_url: mediaURL(id), resource_type: 'image' });
          })().then(() => done(), error => { callback(error); done(); });
        }
      });
    };
    cloudinary.uploader.destroy = async id => { await fs.unlink(storagePath(id)).catch(() => {}); return { result: 'ok' }; };
    cloudinary.url = id => mediaURL(id);
    const app = express();
    app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
    app.use(cors({ origin: base, credentials: true }));
    app.use(express.json({ limit: '5mb' }));
    app.use(express.urlencoded({ extended: true, limit: '5mb' }));
    // Avoid the global 200/15m per-IP limit for k6's single loopback IP.
    // Route-local upload/auth limiters are retained, with isolated source IPs for test clients.
    app.set('trust proxy', 'loopback');
    app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
    for (const [prefix, file] of [['auth','auth'], ['posts','post'], ['admin','admin'], ['leaderboard','leaderboard'], ['notifications','notification']]) {
      const { default: router } = await import('../../backend/src/routes/' + file + '.routes.js');
      app.use('/api/' + prefix, router);
    }
    app.get('/fixture-media/:id', async (req, res) => {
      try { res.type('application/octet-stream').send(await fs.readFile(storagePath(req.params.id))); }
      catch { res.sendStatus(404); }
    });
    app.use((_req,res) => res.status(404).json({ error:'Endpoint not found' }));
    app.use((err,_req,res,_next) => res.status(err.status || 500).json({ error: 'Benchmark request failed' }));
    await redis.ping();
    return {
      app, mongoose, redis, storagePath,
      disableCache: value => { cache = !value; },
      resetMetrics: () => { metrics = emptyMetrics(); },
      metrics: () => ({ ...metrics }),
      failStorageOnce: () => { failNext = true; },
      storageDelay: value => { storageDelay = value; },
      activateCloudinary: credentials => {
        guard();
        if (!['CLOUD_NAME','CLOUD_KEY','CLOUD_SECRET'].every(key => credentials[key])) throw Error('Missing test Cloudinary credentials');
        cloudinary.uploader.upload_stream = realUploadStream;
        cloudinary.uploader.destroy = realDestroy;
        cloudinary.url = realUrl;
        Object.assign(process.env, credentials);
        initCloudinary();
        return cloudinary;
      },
      close: async () => { redis.disconnect(); await mongoose.disconnect(); }
    };
  } catch (error) {
    redis.disconnect();
    await mongoose.disconnect();
    throw error;
  }
}
