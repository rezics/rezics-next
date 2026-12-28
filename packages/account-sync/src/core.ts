import { isSyncId, syncDocumentBytes, syncLimits, type SyncPage } from '@rezics/operations/account-sync';
import { SyncCapacityError, SyncAccessError, SyncRace } from './types';

export * from './types';
export { journal, scope } from './journal';
export { clearRemote, reconcile } from './reconcile';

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
