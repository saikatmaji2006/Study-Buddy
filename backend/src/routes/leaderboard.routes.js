import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { validatePagination } from '../middleware/validate.js';
import { getLeaderboard } from '../services/leaderboard.service.js';

const router = express.Router();

/**
 * GET /api/leaderboard
 * Get top contributors.
 */
router.get('/', authenticate, validatePagination, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const entries = await getLeaderboard(limit);
    res.json({ leaderboard: entries });
  } catch (error) {
    console.error('Leaderboard error:', error);
    res.status(500).json({ error: 'Failed to load leaderboard' });
  }
});

export default router;
