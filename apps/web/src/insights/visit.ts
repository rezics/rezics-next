import type { QueryClient } from '@tanstack/react-query';
import { preparePrivateReaderRead } from '../moderation/private-reader-lifetime';
import type { Response, Result, Scope } from './contract';

type Address = { pathname: string; searchStr: string };

/** Only the address of the private read owns its lifetime. Days filter the same observation. */
export function sameInsightsSource(from: Address | undefined, to: Address) {
  if (from?.pathname !== to.pathname) return false;
  const initial = new URLSearchParams(from.searchStr);
  const next = new URLSearchParams(to.searchStr);
  return initial.get('catalogueId') === next.get('catalogueId') && initial.get('revisionId') === next.get('revisionId');
}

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
