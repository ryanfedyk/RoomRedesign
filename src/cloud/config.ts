import type { FirebaseOptions } from 'firebase/app';

/**
 * Firebase web config for cloud saving. These values identify the project; they are not secrets
 * (access is controlled by Firestore security rules, see firestore.rules).
 * Leave as null to run without cloud saving. A build can also supply VITE_FIREBASE_CONFIG as JSON.
 */
// Shared with Ryan's Marginalia project; Room Redesign uses its own `roomRedesign` collection.
const committed: FirebaseOptions | null = {
  apiKey: 'AIzaSyAYj0iCaRyRTo7ToqrUzYs-4fCmpLhB9XE',
  authDomain: 'eastern-rider-511520-d9.firebaseapp.com',
  projectId: 'eastern-rider-511520-d9',
  storageBucket: 'eastern-rider-511520-d9.firebasestorage.app',
  messagingSenderId: '561193017763',
  appId: '1:561193017763:web:8cdd1b0051623fc8177a16',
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
