import { cert, initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

if (!getApps().length) {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  initializeApp(serviceAccountJson
    ? { credential: cert(JSON.parse(serviceAccountJson)) }
    : { projectId: firebaseConfig.projectId });
}

export const adminAuth = getAuth();
