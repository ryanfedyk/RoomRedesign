import { create } from 'zustand';
import { firebaseConfig, COLLECTION } from './config';
import { useStore, isGestureActive } from '../state/store';
import { chooseOnSignIn, shouldApplyRemote } from './merge';
import type { Cloud, CloudUser } from './firebase';
import { uid } from '../model/id';

export type CloudStatus = 'off' | 'signed-out' | 'loading' | 'saving' | 'saved' | 'offline' | 'error';

interface CloudState {
  available: boolean;
  user: CloudUser | null;
  status: CloudStatus;
  error: string | null;
  lastSaved: number | null;
}

export const useCloud = create<CloudState>(() => ({
  available: !!firebaseConfig,
  user: null,
  status: firebaseConfig ? 'signed-out' : 'off',
  error: null,
  lastSaved: null,
}));

const clientId = uid('client');
let cloud: Cloud | null = null;
let unwatch: (() => void) | null = null;
let unsubStore: (() => void) | null = null;
let pushTimer: ReturnType<typeof setTimeout> | undefined;
let lastPushed = 0;

const set = (p: Partial<CloudState>) => useCloud.setState(p);

async function push() {
  const c = cloud;
  const user = useCloud.getState().user;
  if (!c || !user) return;
  const doc = useStore.getState().doc;
  const at = doc.updatedAt ?? 0;
  if (at <= lastPushed) return;
  if (!doc.updatedAt) doc.updatedAt = Date.now();
  lastPushed = at;
  set({ status: navigator.onLine ? 'saving' : 'offline' });
  try {
    await c.save(user.uid, doc, clientId);
    if (useStore.getState().doc.updatedAt === at) set({ status: 'saved', lastSaved: Date.now(), error: null });
  } catch (e) {
    lastPushed = 0;
    set({ status: 'error', error: (e as Error).message });
  }
}

function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, 1200);
}

async function onSignedIn(user: CloudUser) {
  const c = cloud!;
  set({ user, status: 'loading', error: null });
  try {
    const remote = await c.load(user.uid);
    const local = useStore.getState().doc;
    const choice = chooseOnSignIn(local, remote);
    if (choice === 'pull' && remote) {
      lastPushed = remote.updatedAt;
      useStore.getState().loadRemote(remote.doc);
      useStore.getState().toast('Loaded your saved plan from the cloud.');
      set({ status: 'saved', lastSaved: remote.updatedAt });
    } else if (choice === 'push') {
      lastPushed = -1;
      await push();
    } else {
      lastPushed = remote?.updatedAt ?? 0;
      set({ status: 'saved', lastSaved: lastPushed });
    }
  } catch (e) {
    set({ status: 'error', error: (e as Error).message });
  }
  unwatch?.();
  unwatch = c.watch(user.uid, (remote, pending) => {
    if (pending) return;
    const local = useStore.getState().doc;
    if (!shouldApplyRemote(local, remote, clientId) || isGestureActive()) return;
    lastPushed = remote.updatedAt;
    useStore.getState().loadRemote(remote.doc);
    useStore.getState().toast('Updated with changes from your other device.');
    set({ status: 'saved', lastSaved: remote.updatedAt });
  });
  unsubStore?.();
  unsubStore = useStore.subscribe((s, prev) => {
    if (s.doc.updatedAt !== prev.doc.updatedAt) schedulePush();
  });
}

function onSignedOut() {
  unwatch?.();
  unsubStore?.();
  unwatch = unsubStore = null;
  set({ user: null, status: 'signed-out' });
}

export async function startCloud() {
  if (!firebaseConfig || cloud) return;
  try {
    const { createCloud } = await import('./firebase');
    cloud = createCloud(firebaseConfig, COLLECTION);
    cloud.onUser((u) => (u ? onSignedIn(u) : onSignedOut()));
    window.addEventListener('online', () => useCloud.getState().user && schedulePush());
    window.addEventListener('offline', () => useCloud.getState().user && set({ status: 'offline' }));
  } catch (e) {
    set({ available: false, status: 'off', error: (e as Error).message });
  }
}

export async function signIn() {
  if (!cloud) await startCloud();
  try {
    await cloud?.signIn();
  } catch (e) {
    const msg = (e as Error).message;
    set({ error: msg });
    useStore.getState().toast(/unauthorized-domain/.test(msg) ? 'Sign-in is not allowed on this web address yet. Add it under Authorized domains in Firebase.' : `Sign-in failed: ${msg}`);
  }
}

export async function signOut() {
  await cloud?.signOut();
}

/** Flush a pending save, e.g. before the tab is hidden. */
export function flushCloud() {
  if (pushTimer) {
    clearTimeout(pushTimer);
    void push();
  }
}
