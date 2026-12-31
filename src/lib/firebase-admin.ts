import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

export const FIREBASE_PROJECT_ID: string = firebaseConfig.projectId;
export const BOOTSTRAP_ADMIN_EMAIL = 'arthanusantarakonsultan@gmail.com';

const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp({ projectId: FIREBASE_PROJECT_ID });

export const adminAuth = getAuth(adminApp);
