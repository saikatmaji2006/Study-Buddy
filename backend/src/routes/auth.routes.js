import express from 'express';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { validateRegister } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

/**
 * POST /api/auth/register
 * Register or update user profile after Firebase auth.
 */
router.post('/register', authLimiter, authenticate, validateRegister, async (req, res) => {
  try {
    const { name, section, course, semester, year, session } = req.body;

    const user = await User.findOneAndUpdate(
      { uid: req.user.uid },
      {
        name,
        section: section.toUpperCase(),
        course,
        semester: semester || '',
        year: year || '',
        session: session || '',
        avatar: req.firebaseUser.picture || req.user.avatar || '',
      },
      { new: true, upsert: true }
    );

    res.json({ user });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

/**
 * GET /api/auth/me
 * Get current user profile.
 */
router.get('/me', authenticate, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).lean();
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ user });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Failed to get profile' });
  }
});

/**
 * PUT /api/auth/profile
 * Update user profile.
 */
router.put('/profile', authenticate, async (req, res) => {
  try {
    const allowedFields = ['name', 'section', 'course', 'semester', 'year', 'session'];
    const updates = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = field === 'section' ? req.body[field].toUpperCase() : req.body[field];
      }
    }

    const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true }).lean();
    res.json({ user });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Profile update failed' });
  }
});

export default router;
