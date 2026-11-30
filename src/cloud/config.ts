import type { FirebaseOptions } from 'firebase/app';

/**
 * Firebase web config for cloud saving. These values identify the project; they are not secrets
 * (access is controlled by Firestore security rules, see firestore.rules).
 * Leave as null to run without cloud saving. A build can also supply VITE_FIREBASE_CONFIG as JSON.
 */
const committed: FirebaseOptions | null = null;

function fromEnv(): FirebaseOptions | null {
  const raw = import.meta.env.VITE_FIREBASE_CONFIG as string | undefined;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as FirebaseOptions;
  } catch {
    return null;
  }
}

export const firebaseConfig: FirebaseOptions | null = fromEnv() ?? committed;

/** Firestore collection holding one document per signed-in user. */
export const COLLECTION = 'roomRedesign';
