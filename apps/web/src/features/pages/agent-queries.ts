import { queryOptions } from '@tanstack/react-query';
import { personalRead, publicRead } from '../../kernel/query';
import { defaultReader } from '../../subject/reader';
import type { AccountView } from './account-profile-reading';
import { readAgentReader } from './agent-reader-read';
import type { AgentReaderQueryScope } from './agent-reader';
import { readAgentPage } from './agent-actions';

export type ProfileSelection<V extends AccountView = AccountView> = {
  handle: string;
  locale: string;
  search: string;
} & ({ view?: undefined; cursor?: undefined } | { view: V; cursor: string | undefined });

function publicPageQuery(
  queryKey: (string | null)[],
  queryFn: (context: { signal: AbortSignal }) => ReturnType<typeof readAgentPage>,
) {
  return queryOptions({ ...publicRead, queryKey, queryFn });
}

export const agentPageQuery = (handle: string, locale: string, search?: string) =>
  publicPageQuery(['agent-page', handle, locale, search ?? ''], ({ signal }) =>
    readAgentPage({ data: { handle, locale, search }, signal }),
  );

export const agentViewQuery = (handle: string, locale: string, view: AccountView, cursor?: string, search?: string) =>
  publicPageQuery(['agent-view', handle, locale, view, cursor ?? null, search ?? ''], ({ signal }) =>
    readAgentPage({ data: { handle, locale, view, cursor, search }, signal }),
  );

/** The loader and mounted profile must select the same entry, including an empty continuation. */
export function profileQuery({ handle, locale, search, view, cursor }: ProfileSelection) {
  return view === undefined
    ? agentPageQuery(handle, locale, search)
    : agentViewQuery(handle, locale, view, cursor, search);
}

/** Reader preferences are personal state: each admitted mounted route owns its exact private cache entry. */
export const agentReaderQuery = (handle: string, locale: string, scope: AgentReaderQueryScope) =>
  queryOptions({
    ...personalRead,
    queryKey: scope.queryKey,
    enabled: typeof window !== 'undefined' && personalRead.enabled && scope.enabled && scope.current(),
    queryFn: async (context) => {
      // Let StrictMode reattach the owned observer before consuming Query's lazy cancellation signal.
      await Promise.resolve();
      const { signal } = context;
      const expectedReader = scope.reader;
      const unavailable = {
        kind: 'default' as const,
        reason: 'retired' as const,
        accountId: null,
        reader: defaultReader,
      };
      if (!expectedReader || !scope.current() || signal.aborted) return unavailable;
      try {
        const result = await readAgentReader({ data: { handle, locale, expectedReader }, signal });
        if (signal.aborted || !scope.current()) return unavailable;
        if (result.kind !== 'ready' || result.accountId !== expectedReader) {
          scope.retire(result.kind === 'default' ? result.reason : 'rejected');
          return result.kind === 'default'
            ? result
            : {
                kind: 'default' as const,
                reason: 'rejected' as const,
                accountId: result.accountId,
                reader: defaultReader,
              };
        }
        scope.accept(result);
        return result;
      } catch (error) {
        if (signal.aborted || !scope.current()) return unavailable;
        throw error;
      }
    },
    staleTime: Infinity,
    refetchOnMount: false,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
