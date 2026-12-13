/**
 * Firebase connection. Fill in the values in a .env file (see .env.example).
 * These keys are safe to ship in an app: what people may read or write is
 * controlled by firestore.rules and storage.rules, not by hiding the keys.
 */
import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { connectStorageEmulator, getStorage } from 'firebase/storage';
import { connectAuthEmulator } from 'firebase/auth';

import { createAuth } from './auth-init';

const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const firebaseConfigured = Boolean(config.apiKey && config.projectId);

// Before the .env file is filled in, start with harmless placeholder values so
// the app can show a "not set up yet" screen instead of crashing.
const placeholder = { apiKey: 'not-configured', projectId: 'demo-babysitter', appId: 'demo' };

export const app = getApps().length ? getApp() : initializeApp(firebaseConfigured ? config : placeholder);
export const auth = createAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
/** Must match the region in functions/src/index.ts. */
export const functions = getFunctions(app, 'us-east4');

// For testing on this computer: EXPO_PUBLIC_USE_EMULATORS=1 talks to `firebase emulators:start`.
if (process.env.EXPO_PUBLIC_USE_EMULATORS === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}
