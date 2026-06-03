import { verifyIdToken } from '../config/firebase.js';
import User from '../models/User.js';

export const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = await verifyIdToken(token);

    let user = await User.findOne({ uid: decoded.uid });
    if (!user) {
      // Auto-create user on first auth (status: pending)
      user = await User.create({
        uid: decoded.uid,
        name: decoded.name || decoded.email?.split('@')[0] || 'User',
        email: decoded.email || '',
        avatar: decoded.picture || '',
      });
    }

    req.user = user;
    req.firebaseUser = decoded;
    next();
  } catch (error) {
    console.error('Auth middleware error:', error.message);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

export const requireVerified = (req, res, next) => {
  if (!req.user || req.user.status !== 'verified') {
    return res.status(403).json({ error: 'Account not verified. Please wait for admin approval.' });
  }
  next();
};

export const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

export default { authenticate, requireVerified, requireAdmin };
