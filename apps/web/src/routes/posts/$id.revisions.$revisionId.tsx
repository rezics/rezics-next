import { useInboxPostReturn } from '../../inbox/inbox-post-return';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useRouter, useRouterState } from '@tanstack/react-router';
import { boardFromHash } from '../../threads/subject-boards/board-source';
import { m } from '../../paraglide/messages.js';
import { historicalReaderSource } from '../../threads/historical-reader-provenance';
import { parseHistoryReturnToken, resolveHistoryReturnTarget } from '../../threads/revision-return/history-return';
import { readExactRevision } from '../../threads/exact-revision-read';
import { ExactRevisionView } from '../../threads/exact-revision-view';
import { ExactRevisionCaller, readExactRevisionVisit } from '../../threads/exact-revision-caller';
import { getLocale } from '../../paraglide/runtime.js';

export const Route = createFileRoute('/posts/$id/revisions/$revisionId')({
  staticData: { sessionReread: true },
  validateSearch: (search: Record<string, unknown>) => {
    const historyReturn = parseHistoryReturnToken(search.historyReturn);
    return historyReturn ? { historyReturn } : {};
  },
  // Immutable bytes still need fresh current disclosure on every entry and retry.
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  pendingMs: 0,
  loader: ({ params, context, abortController }) => {
    const identity = { postId: params.id, revisionId: params.revisionId };
    const locale = getLocale();
    const credentialMode = context.credentialMode;
    return readExactRevisionVisit(context.queryClient, identity, locale, credentialMode, (binding) =>
      readExactRevision({
        data: {
          ...identity,
          locale,
          credentialMode,
          binding,
        },
        signal: abortController.signal,
      }),
    );
  },
  head: () => ({ meta: [{ title: m.exact_revision_heading() }, { name: 'robots', content: 'noindex, follow' }] }),
  pendingComponent: ExactRevisionPending,
  component: ExactRevisionPage,
});

function ExactRevisionPending() {
  const params = Route.useParams();
  const { historyReturn } = Route.useSearch();
  const { credentialMode } = Route.useRouteContext();
  const locale = getLocale();
  const source = historicalReaderSource(useQueryClient());
  const returnTarget = resolveHistoryReturnTarget(
    historyReturn,
    { postId: params.id, revisionId: params.revisionId },
    locale,
    credentialMode,
    source,
  );
  return (
    <ExactRevisionView
      identity={{ postId: params.id, revisionId: params.revisionId }}
      page={{ state: 'loading' }}
      {...(historyReturn ? { historyReturn: returnTarget ?? null } : {})}
    />
  );
}

function ExactRevisionPage() {
  const params = Route.useParams();
  const visit = Route.useLoaderData();
  const { historyReturn } = Route.useSearch();
  const router = useRouter();
  const { credentialMode } = Route.useRouteContext();
  const board = boardFromHash(useRouterState({ select: (state) => state.location.hash }));
  const loading = useRouterState({ select: (state) => state.isLoading });
  const locale = getLocale();
  const inbox = useInboxPostReturn();
  return (
    <>
      {inbox}
      {inbox && <p className="text-sm text-muted-foreground">{m.exact_revision_answer_origin()}</p>}
      <ExactRevisionCaller
      visit={visit}
      identity={{ postId: params.id, revisionId: params.revisionId }}
      locale={locale}
      credentialMode={credentialMode}
      loading={loading}
      board={board}
      onRetry={() => void router.invalidate()}
      {...(historyReturn ? { historyReturnToken: historyReturn } : {})}
      />
    </>
  );
}
