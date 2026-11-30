import type { Doc } from '../model/types';

export interface RemoteDoc {
  doc: Doc;
  updatedAt: number;
  clientId: string;
}

/**
 * On sign-in, decide whether this device should load the cloud copy or upload its own.
 * The newer copy wins; a device that never edited anything always takes the cloud copy.
 */
export function chooseOnSignIn(local: Doc, remote: RemoteDoc | null): 'push' | 'pull' | 'same' {
  if (!remote) return 'push';
  const lu = local.updatedAt ?? 0;
  if (lu === remote.updatedAt) return 'same';
  if (!local.updatedAt) return 'pull';
  return remote.updatedAt > lu ? 'pull' : 'push';
}

/** A change arriving from another device is applied only if it is newer than what we have. */
export function shouldApplyRemote(local: Doc, remote: RemoteDoc, myClientId: string): boolean {
  if (remote.clientId === myClientId) return false;
  return remote.updatedAt > (local.updatedAt ?? 0);
}
