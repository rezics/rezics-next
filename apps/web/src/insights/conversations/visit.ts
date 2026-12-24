import type { QueryClient } from '@tanstack/react-query';
import { preparePrivateReaderRead } from '../../moderation/private-reader-lifetime';
import type { ConversationRead, Result, Selection } from './contract';

export async function observeConversations(
  client: QueryClient,
  selection: Selection,
  read: () => Promise<ConversationRead>,
  signal: AbortSignal,
): Promise<Result> {
  const { readerBinding, readerOrigin, result } = await preparePrivateReaderRead(
    client,
    JSON.stringify(['creator-conversations', selection]),
    read,
    signal,
  );
  if (readerBinding.retired || !readerOrigin) return { kind: 'denied' };
  if (
    result.kind === 'ready' &&
    (selection.kind !== result.selection.kind ||
      selection.order !== result.selection.order ||
      selection.cursor !== result.selection.cursor ||
      selection.locale !== result.selection.locale)
  )
    return { kind: 'unavailable' };
  return result;
}
