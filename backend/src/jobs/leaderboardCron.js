import cron from 'node-cron';
import { randomUUID } from 'node:crypto';
import { getRedis } from '../config/redis.js';
import { computeLeaderboard } from '../services/leaderboard.service.js';

/**
 * Start the leaderboard cron job.
 * Runs daily at midnight to recompute rankings.
 */
const computeWithLock = async () => {
  const redis = getRedis();
  const key = 'leaderboard:compute-lock';
  const token = randomUUID();
  if (await redis.set(key, token, 'NX', 'PX', 600000) !== 'OK') return;
  try { await computeLeaderboard(); }
  finally {
    await redis.eval("if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end", 1, key, token);
  }
};

export const startLeaderboardCron = () => {
  // Run every day at midnight
  const task = cron.schedule('0 0 * * *', async () => {
    try {
      console.log('Running daily leaderboard computation...');
      await computeWithLock();
    } catch (error) {
      console.error('Leaderboard cron error:', error.message);
    }
  });

  // Also run once at startup for initial data
  const initial = setTimeout(async () => {
    try {
      await computeWithLock();
    } catch (error) {
      console.error('Initial leaderboard computation error:', error.message);
    }
  }, 5000);

  console.log('Leaderboard cron job scheduled (daily at midnight)');
  return () => { clearTimeout(initial); task.stop(); };
};

export default { startLeaderboardCron };
