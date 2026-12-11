import type { QueryClient } from '@tanstack/react-query';
import { preparePrivateReaderRead } from '../../moderation/private-reader-lifetime';
import type { ParticipationRead, Result, Selection } from './contract';

export async function observeParticipation(
  client: QueryClient,
  selection: Selection,
  read: () => Promise<ParticipationRead>,
  signal: AbortSignal,
): Promise<Result> {
  const { readerBinding, readerOrigin, result } = await preparePrivateReaderRead(
    client,
    JSON.stringify(selection),
    read,
    signal,
  );
  if (readerBinding.retired || !readerOrigin) return { kind: 'denied' };
  if (
    result.kind === 'ready' &&
    (result.selection.realmId !== selection.realmId ||
      result.selection.cursor !== selection.cursor ||
      result.selection.locale !== selection.locale)
  )
    return { kind: 'unavailable' };
  return result;
}
