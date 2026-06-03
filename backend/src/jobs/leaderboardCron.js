import cron from 'node-cron';
import { computeLeaderboard } from '../services/leaderboard.service.js';

/**
 * Start the leaderboard cron job.
 * Runs daily at midnight to recompute rankings.
 */
export const startLeaderboardCron = () => {
  // Run every day at midnight
  cron.schedule('0 0 * * *', async () => {
    try {
      console.log('Running daily leaderboard computation...');
      await computeLeaderboard();
    } catch (error) {
      console.error('Leaderboard cron error:', error.message);
    }
  });

  // Also run once at startup for initial data
  setTimeout(async () => {
    try {
      await computeLeaderboard();
    } catch (error) {
      console.error('Initial leaderboard computation error:', error.message);
    }
  }, 5000);

  console.log('Leaderboard cron job scheduled (daily at midnight)');
};

export default { startLeaderboardCron };
