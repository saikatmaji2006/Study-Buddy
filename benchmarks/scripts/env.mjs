import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { generateKeyPairSync } from 'node:crypto';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const local = path.join(root, 'benchmarks', '.local');
export const requireBackend = createRequire(path.join(root, 'backend', 'package.json'));
export const project = 'demo-studybuddy-benchmark';
export const mongoUri = 'mongodb://127.0.0.1:17018/studybuddy_benchmark?directConnection=true';
export const redisUrl = 'redis://127.0.0.1:16380';
export const base = 'http://127.0.0.1:18080';
export const emulator = 'http://127.0.0.1:19098';
export const mediaDir = path.join(local, 'media');
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function configure() {
  fs.mkdirSync(local, { recursive: true });
  fs.mkdirSync(mediaDir, { recursive: true });
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048, privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
    publicKeyEncoding: { format: 'pem', type: 'spki' }
  });
  Object.assign(process.env, {
    NODE_ENV: 'test', MONGODB_URI: mongoUri, REDIS_URL: redisUrl,
    FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:19098', GCLOUD_PROJECT: project,
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      project_id: project, client_email: 'bench@demo-studybuddy-benchmark.iam.gserviceaccount.com', private_key: privateKey
    }),
    // The SDK is replaced by a local filesystem adapter before calling any media function.
    CLOUD_NAME: 'benchmark-local', CLOUD_KEY: 'bench-only', CLOUD_SECRET: 'bench-only',
    FRONTEND_URL: base, AUTO_APPROVE_SAFE_POSTS: 'true', RUN_UPLOAD_WORKER: 'false',
    UPLOAD_TMP_DIR: path.join(local, 'uploads'), MAX_FILE_SIZE_MB: '10', MAX_FILES_PER_UPLOAD: '10',
  });
}
export function guard() {
  if (process.env.NODE_ENV !== 'test' || process.env.MONGODB_URI !== mongoUri ||
      process.env.REDIS_URL !== redisUrl || process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:19098' ||
      process.env.CLOUD_NAME !== 'benchmark-local') throw new Error('Benchmark environment must be isolated.');
}
