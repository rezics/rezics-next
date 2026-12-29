import { notFound } from '@tanstack/react-router';
import { accountPattern } from './record-entries-server';
import { recordKinds, type RecordSelection } from './record-links';
import { libraryEntryStateWrite } from './shelf/shelf-params';

export function validateRecordSelection(search: Record<string, unknown>): RecordSelection {
  const kind = recordKinds.find((value) => value === (search.kind ?? 'tracked'));
  const { accountId, state, profileId } = search;
  const audience = search.audience ?? (accountId === undefined ? 'all' : 'public');
  if (
    !kind ||
    (audience !== 'public' && audience !== 'private' && audience !== 'all') ||
    (accountId !== undefined &&
      (typeof accountId !== 'string' || !accountPattern.test(accountId) || audience !== 'public')) ||
    (state !== undefined && (kind !== 'tracked' || typeof state !== 'string' || !libraryEntryStateWrite(state))) ||
    (profileId !== undefined && (!state || typeof profileId !== 'string' || !profileId || profileId.length > 256))
  )
    throw notFound();
  return {
    kind,
    audience,
    ...(accountId ? { accountId } : {}),
    ...(state ? { state } : {}),
    ...(profileId ? { profileId } : {}),
  };
}
