import type { QueryClient } from '@tanstack/react-query';
import { preparePrivateReaderRead } from '../moderation/private-reader-lifetime';
import type { Response, Result, Scope } from './contract';

/** Admit a response only for the original session, selected scope and exact version. */
export async function observeInsights(
  client: QueryClient,
  scope: Scope,
  read: () => Promise<Response>,
  signal: AbortSignal,
): Promise<Result> {
  const { readerBinding, readerOrigin, result } = await preparePrivateReaderRead(
    client,
    JSON.stringify(scope),
    read,
    signal,
  );
  if (readerBinding.retired || !readerOrigin) return { kind: 'denied' };
  if (result.kind === 'denied' || result.kind === 'unavailable' || result.kind === 'stale') return result;
  if (scope.kind !== result.kind) return { kind: 'unavailable' };
  if (result.kind === 'inventory')
    return result.binding.viewer.accountId === readerOrigin.subject ? result : { kind: 'denied' };
  if (scope.kind === 'inventory' || result.id !== scope.id) return { kind: 'unavailable' };
  if (result.kind === 'version' && (scope.kind !== 'version' || scope.revisionId !== result.revisionId))
    return { kind: 'unavailable' };
  return result;
}
