import {
  isSyncId,
  syncDocumentBytes,
  syncLimits,
  type SyncPage,
  type SyncMutation,
} from '@rezics/operations/account-sync';
import { SyncCapacityError, SyncAccessError, SyncRace } from './types';

export * from './types';
export { deliveryHints, journal, scope, setSyncEnabled, syncAllowed } from './journal';
export { clearRemote, reconcile } from './reconcile';

// The reply covers only the snapshot submitted. Wait for a quiet read before reporting delivery.
export function deliveryStatus(result: { wrote: boolean; conflicts: readonly unknown[] }, queued: boolean) {
  if (result.conflicts.length) return 'conflict';
  return queued || result.wrote ? 'working' : 'current';
}

export const revision = (input: number) => Number.isSafeInteger(input) && input >= 0 && input <= syncLimits.revision;
export const validCursor = (value: unknown): value is string =>
  typeof value === 'string' && !!value && value.length <= 4096;
export function checkSyncResponse(status: number) {
  if (status === 401 || status === 403) throw new SyncAccessError();
  if (status === 409) throw new SyncRace();
  if (status === 413) throw new SyncCapacityError();
  if (status !== 200) throw new Error('Account storage unavailable');
}

export function checkedPage(response: { status: number; page?: SyncPage | undefined }, cursor?: string) {
  if (cursor && (response.status === 400 || response.status === 409)) return null;
  checkSyncResponse(response.status);
  const remote = response.page;
  if (
    !remote ||
    !revision(remote.generation) ||
    !validCursor(remote.cursor) ||
    typeof remote.hasMore !== 'boolean' ||
    !Array.isArray(remote.items) ||
    remote.items.length > 32 ||
    remote.items.some(
      (item) =>
        !isSyncId(item.id) ||
        !revision(item.revision) ||
        !item.revision ||
        (item.value !== null && !syncDocumentBytes(item.value)),
    )
  )
    throw new Error('Invalid account data');
  if (remote.writable !== true) throw new SyncAccessError();
  return remote;
}

export function validMutation(key: unknown, body: SyncMutation): boolean {
  if (typeof key !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key) || !body) return false;
  if (body.operation === 'clear') return validCursor(body.cursor);
  if (
    body.operation !== 'save' ||
    !revision(body.generation) ||
    !Array.isArray(body.changes) ||
    !body.changes.length ||
    body.changes.length > syncLimits.batch
  )
    return false;
  let bytes = 0;
  for (const change of body.changes) {
    if (!change || !isSyncId(change.id) || !revision(change.expectedRevision)) return false;
    if (change.value !== null) {
      const size = syncDocumentBytes(change.value);
      bytes += size;
      if (!size || bytes > syncLimits.bytes) return false;
    }
  }
  return true;
}
