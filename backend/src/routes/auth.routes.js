import express from 'express';
import User from '../models/User.js';
import { authenticate, authenticateProfile } from '../middleware/auth.js';
import { validateRegister, validateProfile } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimiter.js';

import { getSemesters, validAcademicPair, canonicalCourse } from '../services/semester.service.js';

const router = express.Router();

router.get('/semesters', async (_req, res) => {
  try { res.json({ semesters: await getSemesters() }); }
  catch (error) { console.error('Semester catalog:', error.message); res.status(503).json({ error: 'Academic options unavailable' }); }
});

/**
 * POST /api/auth/register
 * Register or update user profile after Firebase auth.
 */
router.post('/register', authLimiter, authenticate, validateRegister, async (req, res) => {
  try {
    const { name, course, semester, year, session } = req.body;
    if (!await validAcademicPair(course, semester)) return res.status(400).json({ error: 'Select a valid course and semester' });

    const user = await User.findOneAndUpdate(
      { uid: req.user.uid, status: { $ne: 'banned' }, deletedAt: null },
      {
        name,
        course: canonicalCourse(course),
        semester,
        year: year || String(Math.ceil(Number(semester) / 2)),
        session: session ?? req.user.session ?? '',
        avatar: req.firebaseUser.picture || req.user.avatar || '',
      },
      { new: true, runValidators: true }
    );

    if (!user) return res.status(403).json({ error: 'Account unavailable' });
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
router.get('/me', authenticateProfile, async (req, res) => {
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
router.put('/profile', authenticate, validateProfile, async (req, res) => {
  try {
    const allowedFields = ['name', 'course', 'semester', 'year', 'session'];
    const updates = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = field === 'course' ? canonicalCourse(req.body[field]) : req.body[field];
      }
    }

    if (updates.course !== undefined || updates.semester !== undefined) {
      if (!await validAcademicPair(updates.course ?? req.user.course, updates.semester ?? req.user.semester)) return res.status(400).json({ error: 'Select a valid course and semester' });
      if (updates.semester !== undefined && updates.year === undefined) updates.year = String(Math.ceil(Number(updates.semester) / 2));
    }
    const user = await User.findOneAndUpdate(
      { _id: req.user._id, status: { $ne: 'banned' }, deletedAt: null },
      updates, { new: true, runValidators: true }
    ).lean();
    if (!user) return res.status(403).json({ error: 'Account unavailable' });
    res.json({ user });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Profile update failed' });
  }
});

export default router;
