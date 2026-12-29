import { queryOptions } from '@tanstack/react-query';
import { personalRead, publicRead } from '../../kernel/query';
import { defaultReader } from '../../subject/reader';
import type { AccountView } from './account-profile-reading';
import { readAgentReader } from './agent-reader-read';
import type { AgentReaderQueryScope } from './agent-reader';
import { readAgentPage } from './agent-actions';

/** The public profile and overview document, shared by the server loader and hydrated page. */
export const agentPageQuery = (handle: string, locale: string, search?: string) =>
  queryOptions({
    ...publicRead,
    queryKey: ['agent-page', handle, locale, search ?? ''],
    queryFn: () => readAgentPage({ data: { handle, locale, search } }),
  });

/** One public named view and its overview, with an optional bounded continuation. */
export const agentViewQuery = (handle: string, locale: string, view: AccountView, cursor?: string, search?: string) =>
  queryOptions({
    ...publicRead,
    queryKey: ['agent-view', handle, locale, view, cursor ?? null, search ?? ''],
    queryFn: () => readAgentPage({ data: { handle, locale, view, cursor, search } }),
  });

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
