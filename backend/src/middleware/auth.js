import { verifyIdToken } from '../config/firebase.js';
import User from '../models/User.js';

const authenticateUser = (allowSuspended = false) => async (req, res, next) => {
  let decoded;
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    decoded = await verifyIdToken(token);
  } catch (error) {
    console.error('Token verification error:', error.message);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  try {
    // The unique UID index and atomic upsert prevent simultaneous first-login requests
    // from creating duplicate accounts.
    let user = await User.findOne({ uid: decoded.uid });
    if (!user) {
      try {
        user = await User.findOneAndUpdate(
          { uid: decoded.uid },
          { $setOnInsert: {
            uid: decoded.uid,
            name: decoded.name || decoded.email?.split('@')[0] || 'User',
            email: decoded.email || '',
            avatar: decoded.picture || '',
          } },
          { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
        );
      } catch (error) {
        if (error.code !== 11000) throw error;
        user = await User.findOne({ uid: decoded.uid });
        if (!user) return res.status(409).json({ error: 'Account email is already registered' });
      }
    }

    if (user.deletedAt) {
      return res.status(403).json({ error: 'This StudyBuddy account was removed', code: 'ACCOUNT_REMOVED' });
    }
    if (user.status === 'banned' && !allowSuspended) {
      return res.status(403).json({ error: 'Your account is suspended', code: 'ACCOUNT_SUSPENDED' });
    }

    req.user = user;
    req.firebaseUser = decoded;
    next();
  } catch (error) {
    console.error('Account lookup error:', error.message);
    return res.status(503).json({ error: 'Account service temporarily unavailable' });
  }
};

export const authenticate = authenticateUser();
export const authenticateProfile = authenticateUser(true);

export const requireVerified = (req, res, next) => {
  if (!req.user || req.user.status !== 'verified') {
    return res.status(403).json({ error: 'Account not verified. Please wait for admin approval.' });
  }
  next();
};

export const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin' || req.user.status !== 'verified' || req.user.deletedAt) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

export default { authenticate, requireVerified, requireAdmin };
