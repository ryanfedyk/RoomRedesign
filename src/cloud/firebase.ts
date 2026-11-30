// Loaded on demand only when a Firebase config is present, so the app stays small without it.
import { initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signInWithCredential,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import {
  doc as fsDoc,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  onSnapshot,
  getDocFromServer,
  getDoc,
  setDoc,
  serverTimestamp,
  connectFirestoreEmulator,
  type Firestore,
} from 'firebase/firestore';
import type { Doc } from '../model/types';
import type { RemoteDoc } from './merge';

export interface CloudUser {
  uid: string;
  email: string | null;
  name: string | null;
}

export function createCloud(config: FirebaseOptions, collection: string) {
  // A named app keeps this separate from any other app sharing the same Firebase project.
  const app = initializeApp(config, 'room-redesign');
  const auth = getAuth(app);
  let db: Firestore;
  try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch {
    db = initializeFirestore(app, {});
  }
  if (import.meta.env.VITE_FIREBASE_EMULATOR) {
    // local test setup: `firebase emulators:start --only auth,firestore`
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    // lets automated tests sign in without Google's popup (emulator accepts unsigned tokens)
    (window as unknown as Record<string, unknown>).__cloudTestSignIn = (email: string) =>
      signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })));
  }
  const ref = (uid: string) => fsDoc(db, collection, uid);
  const toUser = (u: User): CloudUser => ({ uid: u.uid, email: u.email, name: u.displayName });

  const parse = (data: Record<string, unknown> | undefined): RemoteDoc | null => {
    if (!data || typeof data.json !== 'string') return null;
    try {
      return { doc: JSON.parse(data.json) as Doc, updatedAt: Number(data.updatedAt) || 0, clientId: String(data.clientId ?? '') };
    } catch {
      return null;
    }
  };

  return {
    onUser(cb: (u: CloudUser | null) => void) {
      return onAuthStateChanged(auth, (u) => cb(u ? toUser(u) : null));
    },
    async signIn() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await signInWithPopup(auth, provider);
      } catch (e) {
        const code = (e as { code?: string }).code ?? '';
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/cancelled-popup-request') {
          await signInWithRedirect(auth, provider);
        } else if (code !== 'auth/popup-closed-by-user') throw e;
      }
    },
    signOut() {
      return fbSignOut(auth);
    },
    async load(uid: string): Promise<RemoteDoc | null> {
      try {
        const snap = await getDocFromServer(ref(uid));
        return parse(snap.data());
      } catch {
        const snap = await getDoc(ref(uid)); // offline: use the local cache
        return parse(snap.data());
      }
    },
    save(uid: string, doc: Doc, clientId: string) {
      return setDoc(ref(uid), { json: JSON.stringify(doc), updatedAt: doc.updatedAt ?? Date.now(), clientId, savedAt: serverTimestamp(), app: 'room-redesign', v: 1 });
    },
    watch(uid: string, cb: (r: RemoteDoc, fromCache: boolean) => void) {
      return onSnapshot(ref(uid), (snap) => {
        const r = parse(snap.data());
        if (r) cb(r, snap.metadata.hasPendingWrites || snap.metadata.fromCache);
      });
    },
  };
}

export type Cloud = ReturnType<typeof createCloud>;
