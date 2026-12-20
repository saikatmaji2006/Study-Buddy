import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

let firebaseApp = null;

export const initFirebase = () => {
  if (firebaseApp) return firebaseApp;
  if (process.env.NODE_ENV === 'production' && process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Firebase emulator is forbidden in production');

  try {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '{}');

    if (!serviceAccount.project_id) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is required');
    }

    firebaseApp = initializeApp({
      credential: cert(serviceAccount),
    });

    console.log('Firebase Admin initialized');
    return firebaseApp;
  } catch (error) {
    console.error('Firebase init error:', error.message);
    throw error;
  }
};

export const verifyIdToken = async (token) => {
  if (!firebaseApp) {
    throw new Error('Firebase authentication is unavailable');
  }
  return getAuth(firebaseApp).verifyIdToken(token, process.env.NODE_ENV === 'production');
};

export default { initFirebase, verifyIdToken };
