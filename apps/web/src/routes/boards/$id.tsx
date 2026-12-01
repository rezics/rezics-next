import { CommunityRouteNotFound, readCommunityRoute } from '../../community/protected-route';
import { realmReadingReturn } from '../../community/realm-reading-return';
import { cachedBrowserSession } from '../../session/browser-state';
import { useSession } from '../../session/query';
import type { ReadCredentialMode } from '../../kernel/credential';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createFileRoute, useLocation, useRouter } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { boardPageHead } from '../../threads/thread-head';
import { rememberThreadSlug, threadTitle } from '../../threads/thread-href';
import { boardPageQuery } from '../../threads/thread-queries';
import { boardSortFromSearch } from '../../threads/board-sort';
import { BoardCommunity, BoardCommunityMenu, BoardCommunityStatus } from '../../threads/board-community';
import { BoardParticipation, BoardStartThread } from '../../threads/board-community-actions';
import { BoardWatchControl } from '../../threads/board-watch/control';
import { SlowModeSetting } from '../../threads/slow-mode';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { isBoardPageCursorError } from '../../threads/board-reading';
import { boardSearch, boardRequestHref } from '../../threads/board-navigation';
import { readBoardDiscussionSearchPage } from '../../threads/board-discussion-search-read';
import { BoardDiscussionSearchForm, BoardDiscussionSearchResults } from '../../threads/board-discussion-search';
import { NotFoundPage } from '../../shell/shell';
import {
  BoardPageCallerHost,
  createBoardPageCaller,
  useBoardPageErrorLifecycle,
  type BoardPageLoadResult,
} from '../../threads/board-page-caller';

export { boardSearch } from '../../threads/board-navigation';

function boardReadMode(client: QueryClient, routeMode: ReadCredentialMode): ReadCredentialMode {
  if (typeof window === 'undefined') return routeMode;
  const session = cachedBrowserSession(client);
  return session.state === 'signed-in' && session.subject ? 'session' : routeMode;
}

export const Route = createFileRoute('/boards/$id')({
  staticData: { publicCache: true },
  validateSearch: boardSearch,
  // The router passes unvalidated keys through, so read the sort through the same check again.
  loaderDeps: ({ search }) => {
    const parsed = boardSearch(search);
    return { cursor: parsed.cursor, sort: parsed.sort, query: parsed.query, questionStatus: parsed.questionStatus };
  },
  loader: ({ params, deps, abortController, context }) => {
    if (deps.query) {
      const query = deps.query;
      return readBoardDiscussionSearchPage({
        data: {
          id: params.id,
          query,
          ...(deps.cursor === undefined ? {} : { cursor: deps.cursor }),
          ...(deps.questionStatus === undefined ? {} : { questionStatus: deps.questionStatus }),
        },
        signal: abortController.signal,
      }).then((result) => ({
        discussionSearch: result,
        search: {
          query,
          ...(deps.cursor === undefined ? {} : { cursor: deps.cursor }),
          ...(deps.questionStatus === undefined ? {} : { questionStatus: deps.questionStatus }),
        },
      }));
    }
    const mode = boardReadMode(context.queryClient, context.credentialMode);
    return readCommunityRoute(context.queryClient, mode, async (credentialMode) => {
      const caller = createBoardPageCaller(
        context.queryClient,
        {
          id: params.id,
          ...(deps.cursor === undefined ? {} : { cursor: deps.cursor }),
          ...(deps.sort === undefined ? {} : { sort: deps.sort }),
          ...(deps.questionStatus === undefined ? {} : { questionStatus: deps.questionStatus }),
          locale: getLocale(),
          credentialMode,
        },
        abortController.signal,
      );
      try {
        const read = await context.queryClient.ensureQueryData(
          caller.queryOptions(boardPageQuery(params.id, deps.cursor, deps.sort, credentialMode, deps.questionStatus)),
        );
        caller.assertLoadCurrent();
        const result = await caller.resultFor(
          read,
          credentialMode === 'anonymous' &&
            deps.cursor === undefined &&
            deps.sort === undefined &&
            deps.questionStatus === undefined &&
            [...read.page.threads.pinnedThreads, ...read.page.threads.threads].some(
              (thread) => thread.availability === 'available' && thread.firstPost.availability === 'available',
            ),
        );
        caller.assertLoadCurrent();
        if (credentialMode === 'anonymous') {
          for (const thread of [...(read.page.threads.pinnedThreads ?? []), ...read.page.threads.threads]) {
            caller.assertLoadCurrent();
            rememberThreadSlug(thread.id, threadTitle(thread));
          }
        }
        caller.assertLoadCurrent();
        return result;
      } catch (error) {
        caller.captureError(error);
        throw error;
      }
    });
  },
  head: ({ loaderData }) => {
    if (loaderData && 'discussionSearch' in loaderData)
      return { meta: [{ title: m.board_discussion_search_results() }, { name: 'robots', content: 'noindex, follow' }] };
    if (loaderData?.caller.credentialMode === 'anonymous') return boardPageHead(loaderData);
    return { meta: [{ name: 'robots', content: 'noindex, follow' }] };
  },
  pendingComponent: () => <BoardCommunityStatus state="loading" />,
  errorComponent: BoardPageError,
  notFoundComponent: BoardPageNotFound,
  component: BoardPage,
});

function BoardPage() {
  const page = Route.useLoaderData();
  const { returnTo } = boardSearch(Route.useSearch());
  if ('discussionSearch' in page)
    return (
      <BoardDiscussionSearchResults
        result={page.discussionSearch}
        search={{ ...page.search, ...(returnTo === undefined ? {} : { returnTo }) }}
      />
    );
  return <BoardReadingPage page={page} />;
}

function BoardReadingPage({ page }: { page: BoardPageLoadResult }) {
  const session = useSession();
  const location = useLocation();
  const router = useRouter();
  const id = Route.useParams().id;
  const search = boardSearch(Route.useSearch());
  const sort = boardSortFromSearch(search.sort);
  const credentialMode = page.caller.credentialMode;
  const signedIn = session.state === 'signed-in' && !!session.subject;
  const refreshForSession = credentialMode === 'anonymous' && signedIn;
  const returnTo = boardRequestHref(getLocale(), id, search);
  return (
    <BoardPageCallerHost
      result={page}
      refreshForSession={refreshForSession}
      input={{
        id,
        ...(search.cursor === undefined ? {} : { cursor: search.cursor }),
        ...(sort === undefined ? {} : { sort }),
        ...(search.questionStatus === undefined ? {} : { questionStatus: search.questionStatus }),
        locale: getLocale(),
        credentialMode,
      }}
    >
      {(currentPage, reactionOrigin, slowModeSource) => (
        <>
          {search.returnTo ? (
            <a
              href={search.returnTo}
              className="inline-flex max-w-full items-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {realmReadingReturn(search.returnTo) ? m.realm_reading_return() : m.subject_connections_return()}
            </a>
          ) : null}
          <BoardCommunity
            page={currentPage}
            sort={sort ?? 'active'}
            reactionOrigin={reactionOrigin}
            discussionSearch={
              currentPage.board.visibility === 'published' && currentPage.board.availability === 'available' ? (
                <BoardDiscussionSearchForm boardId={id} search={search} />
              ) : null
            }
            navigation={{ href: returnTo }}
            {...(search.cursor === undefined ? {} : { cursor: search.cursor })}
            {...(search.questionStatus === undefined ? {} : { questionStatus: search.questionStatus })}
            participation={(page) => <BoardParticipation community={page.community} returnTo={returnTo} />}
            watch={<BoardWatchControl boardId={id} returnTo={returnTo} session={session} authority={reactionOrigin} />}
            start={(page) => (
              <BoardStartThread
                board={page.board}
                advice={page.actions.createThread}
                viewer={page.viewer}
                returnTo={returnTo}
                {...(search.returnTo ? { preparedReturnTo: search.returnTo } : {})}
              />
            )}
            overflow={
              <BoardCommunityMenu
                boardId={currentPage.board.id}
                canReviewReports={currentPage.canReviewReports === true}
                waitingForReader={session.state === 'unknown' || refreshForSession}
                sourceIsCurrent={slowModeSource.current}
                {...(currentPage.reportVerification ? { verification: currentPage.reportVerification } : {})}
              />
            }
            postingInterval={
              session.state === 'signed-in' ? (
                <SlowModeSetting
                  boardId={id}
                  scopeKey={JSON.stringify([location.publicHref, getLocale(), credentialMode])}
                  credentialMode={credentialMode}
                  source={slowModeSource}
                  onApplied={() => void router.invalidate()}
                />
              ) : null
            }
          />
        </>
      )}
    </BoardPageCallerHost>
  );
}

function BoardPageNotFound({ data }: { data?: unknown }) {
  const { id } = Route.useParams();
  const { query, questionStatus, returnTo } = boardSearch(Route.useSearch());
  if (!query && !questionStatus) return <CommunityRouteNotFound data={data} />;
  return (
    <>
      <NotFoundPage />
      <a
        href={boardRequestHref(getLocale(), id, returnTo ? { returnTo } : {})}
        className="font-medium text-primary underline underline-offset-4"
      >
        {m.board_reading_return()}
      </a>
    </>
  );
}

function BoardPageError({ error }: { error: unknown }) {
  const search = boardSearch(Route.useSearch());
  const router = useRouter();
  if (search.query)
    return isPlatformClosedError(error) ? (
      <BoardCommunityStatus state="closed" />
    ) : (
      <BoardCommunityStatus state="error" onRetry={() => void router.invalidate()} />
    );
  return <BoardReadingError error={error} />;
}

function BoardReadingError({ error }: { error: unknown }) {
  const router = useRouter();
  const client = useQueryClient();
  const id = Route.useParams().id;
  const search = boardSearch(Route.useSearch());
  const sort = boardSortFromSearch(search.sort);
  const lifecycle = useBoardPageErrorLifecycle(error, {
    id,
    ...(search.cursor === undefined ? {} : { cursor: search.cursor }),
    ...(sort === undefined ? {} : { sort }),
    ...(search.questionStatus === undefined ? {} : { questionStatus: search.questionStatus }),
    locale: getLocale(),
    credentialMode: boardReadMode(client, router.options.context.credentialMode),
  });
  const canRetry = lifecycle.caller && lifecycle.current;
  const restart = isBoardPageCursorError(error);
  return (
    <BoardCommunityStatus
      state={
        lifecycle.caller && !lifecycle.current
          ? 'loading'
          : restart
            ? 'restart'
            : isPlatformClosedError(error)
              ? 'closed'
              : 'error'
      }
      {...(restart
        ? {
            restart: {
              boardId: id,
              sort: sort ?? 'active',
              returnTo: search.returnTo,
              questionStatus: search.questionStatus,
            },
          }
        : {})}
      {...(canRetry && !restart ? { onRetry: () => void lifecycle.retry(() => void router.invalidate()) } : {})}
    />
  );
}
