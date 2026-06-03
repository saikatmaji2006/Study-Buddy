import admin from 'firebase-admin';

let firebaseApp = null;

export const initFirebase = () => {
  if (firebaseApp) return firebaseApp;

  try {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '{}');

    if (!serviceAccount.project_id) {
      console.warn('Firebase: No valid service account found. Auth will be mocked in dev.');
      return null;
    }

    firebaseApp = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });

    console.log('Firebase Admin initialized');
    return firebaseApp;
  } catch (error) {
    console.error('Firebase init error:', error.message);
    return null;
  }
};

export const verifyIdToken = async (token) => {
  if (!firebaseApp) {
    // Dev mode: return mock user
    return {
      uid: 'dev-user-001',
      email: 'dev@example.com',
      name: 'Dev User',
    };
  }
  return admin.auth().verifyIdToken(token);
};

export default { initFirebase, verifyIdToken };
