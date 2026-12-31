import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { fromMarkdown } from '@rezics/document';
import { sectionArticle } from '../post-section-article';
import { ThreadReading } from '../../../threads/thread-reading';
import { AuthoringDepartureProvider } from '../../../threads/authoring-departure';
import type { ThreadPost } from '../../../threads/thread-page';
import { ThreadReadingHeader, ThreadReadingPost } from '../../../threads/thread-page-view';
import { needsThreadReviewVotes, threadPageQuery, threadPersonalQuery } from '../../../threads/thread-queries';
import { useSession } from '../../../session/query';
import { AppShell } from '../../../shell/shell';
import { ErrorPage, NotFoundPage } from '../../../shell/route-state';
import { PendingPage, pendingLayout } from '../../../shell/pending';
import { threadHref, threadLocation } from '../../../threads/thread-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { discussionReaderId } from '../../../kernel/fake/thread-reading-page';
import { PatternStory } from '../../page';
import { deletedOrganizationThreadId } from '../../../kernel/fake';
import thread from '../../../kernel/recorded/thread.json';
import owned from '../../../kernel/recorded/thread-owned.json';
import history from '../../../kernel/recorded/thread-history-thread.json';
import community from '../../../kernel/recorded/board-realm-thread.json';

const threadLayout = pendingLayout([{ routeId: '/threads/$id_/$slug' }]);

const longDocument = fromMarkdown(sectionArticle, 'blocks');

export type ReadingState =
  | 'populated'
  | 'interactive'
  | 'long-document'
  | 'community'
  | 'existing-reply'
  | 'deleted-organization'
  | 'restorable'
  | 'deleted'
  | 'withheld'
  | 'own'
  | 'history'
  | 'loading'
  | 'unavailable'
  | 'denied';

function readingThread(state: ReadingState) {
  if (state === 'deleted-organization') return { id: deletedOrganizationThreadId, title: owned.thread.title };
  return (
    state === 'own' || state === 'existing-reply' || state === 'restorable'
      ? owned
      : state === 'history'
        ? history
        : state === 'community'
          ? community
          : thread
  ).thread;
}

function Connected({ state }: { state: ReadingState }) {
  const source = readingThread(state);
  const id = source.id;
  const returnTo = threadLocation(getLocale(), source);
  const queryClient = useQueryClient();
  const { state: session, subject } = useSession();
  const pageQuery = useQuery({
    ...threadPageQuery(id, undefined, session === 'signed-in' ? 'session' : 'anonymous'),
    enabled: session !== 'unknown',
  });
  const loaded = pageQuery.data && !('redirect' in pageQuery.data) ? pageQuery.data : undefined;
  const [postIds, setPostIds] = useState<string[]>([]);
  const personalQuery = useQuery({
    ...threadPersonalQuery(
      id,
      undefined,
      postIds.length ? postIds : (loaded?.posts.posts.map((post) => post.id) ?? []),
      { readReactions: !loaded?.composed, readReviewVotes: needsThreadReviewVotes(loaded) },
    ),
    enabled: session === 'signed-in' && loaded !== undefined,
  });
  // Reporting visible post IDs rerenders this preview. A new post list would trigger another report.
  const page = useMemo(() => {
    if (!loaded) return undefined;
    if (state === 'interactive') {
      const posts = loaded.posts.posts.map((post, index): ThreadPost => {
        if (index > 1 || post.availability !== 'available') return post;
        return {
          ...post,
          presentation: {
            kind: 'web',
            version: 1,
            packageVersionId: index ? '01970000-0000-7000-8000-000000000002' : '01970000-0000-7000-8000-000000000001',
            byteCount: index ? 78_295 : 1_575_000,
          },
        };
      });
      return {
        ...loaded,
        thread: { ...loaded.thread, interactivePilot: true as const, firstPost: posts[0]! },
        posts: { ...loaded.posts, posts },
      };
    }
    return state === 'deleted' || state === 'withheld' || state === 'restorable'
      ? {
          ...loaded,
          posts: {
            ...loaded.posts,
            posts: loaded.posts.posts.map((post, index): ThreadPost => {
              if (index !== 1 || post.availability !== 'available') return post;
              if (state === 'restorable')
                return {
                  id: post.id,
                  threadId: post.threadId,
                  route: post.route,
                  parentId: post.parentId,
                  availability: 'erased',
                  removed: true,
                  body: null,
                  sha256: null,
                  restorableUntil: '2026-11-23T03:04:05.000Z',
                };
              return state === 'deleted'
                ? { ...post, body: null, sha256: null, removed: true, availability: 'erased' }
                : { ...post, body: null, sha256: null, removed: true, availability: 'withheld' };
            }),
          },
        }
      : state === 'long-document'
        ? {
            ...loaded,
            posts: {
              ...loaded.posts,
              posts: loaded.posts.posts.map((post, index): ThreadPost =>
                index === 0 && post.availability === 'available' ? { ...post, body: longDocument } : post,
              ),
            },
          }
        : loaded;
  }, [loaded, state]);
  if (pageQuery.isPending) return <PendingPage layout={threadLayout} />;
  if (pageQuery.isError) return <ErrorPage />;
  if (!page) return <ErrorPage />;
  return (
    <ThreadReading
      key={`${id}-${state}`}
      page={page}
      Post={ThreadReadingPost}
      personal={personalQuery.data}
      readerSubject={subject}
      replyReadPending={personalQuery.isFetching}
      session={session}
      returnTo={returnTo}
      renderHeader={(title) => <ThreadReadingHeader page={page} title={title} />}
      onPostIdsChange={setPostIds}
      onMutation={async () => {
        await queryClient.invalidateQueries();
      }}
      onPageRefresh={async () => {
        const next = await queryClient.fetchQuery({
          ...threadPageQuery(id, undefined, session === 'signed-in' ? 'session' : 'anonymous'),
          staleTime: 0,
          retry: false,
        });
        return 'redirect' in next ? undefined : next;
      }}
    />
  );
}

/** Both story tiers render the delivered region; the page tier adds only the existing application shell. */
export function ThreadReadingPreview({
  state = 'populated',
  shell = false,
  visitor = 'Signed In',
}: {
  state?: ReadingState;
  shell?: boolean;
  visitor?: 'Signed In' | 'Signed Out';
}) {
  const content =
    state === 'loading' ? (
      <PendingPage layout={threadLayout} />
    ) : state === 'unavailable' ? (
      <ErrorPage />
    ) : state === 'denied' ? (
      <NotFoundPage />
    ) : (
      <Connected state={state} />
    );
  const member = state === 'own' || state === 'restorable' ? owned.thread.authorId : discussionReaderId;
  return (
    <PatternStory
      visitor={visitor}
      accountId={visitor === 'Signed In' ? member : undefined}
      path={threadHref(readingThread(state))}
    >
      <AuthoringDepartureProvider>
        {shell ? <AppShell>{content}</AppShell> : <div className="p-3 md:p-6">{content}</div>}
      </AuthoringDepartureProvider>
    </PatternStory>
  );
}
