import type { FirebaseOptions } from 'firebase/app';

/**
 * Firebase web config for cloud saving. These values identify the project; they are not secrets
 * (access is controlled by Firestore security rules, see firestore.rules).
 * Leave as null to run without cloud saving. A build can also supply VITE_FIREBASE_CONFIG as JSON.
 */
// Shared with Ryan's mta-transit-matrix project; Room Redesign uses its own `roomRedesign` collection.
const committed: FirebaseOptions | null = {
  apiKey: 'AIzaSyDwCMctk8dM_juuh_Nkkg10PrJJDk6V-v0',
  authDomain: 'mta-transit-matrix.firebaseapp.com',
  projectId: 'mta-transit-matrix',
  storageBucket: 'mta-transit-matrix.firebasestorage.app',
  messagingSenderId: '247934513234',
  appId: '1:247934513234:web:79827b8a636abdc7b0af8b',
};

function fromEnv(): FirebaseOptions | null {
  const raw = import.meta.env.VITE_FIREBASE_CONFIG as string | undefined;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as FirebaseOptions;
  } catch {
    return null;
  }
}

// The single-file preview runs inside claude.ai, which blocks connections to other sites, so cloud saving is off there.
export const firebaseConfig: FirebaseOptions | null = import.meta.env.MODE === 'single' ? null : (fromEnv() ?? committed);

/** Firestore collection holding one document per signed-in user. */
export const COLLECTION = 'roomRedesign';
