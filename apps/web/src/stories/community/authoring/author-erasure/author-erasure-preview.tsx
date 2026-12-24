import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { AuthoringDepartureProvider } from '../../../../threads/authoring-departure';
import { AuthorErasureOperationPage } from '../../../../threads/author-erasure-operation';
import { ThreadReading, type ThreadReadingPage } from '../../../../threads/thread-reading';
import { ThreadReadingHeader, ThreadReadingPost } from '../../../../threads/thread-page-view';
import { threadHref } from '../../../../threads/thread-href';
import type { ErasureIntent, ErasureOperation, ErasureRead } from '../../../../threads/author-erasure';
import { sessionQuery } from '../../../../session/query';
import { AppShell } from '../../../../shell/shell';
import { PatternStory } from '../../../page';
import owned from '../../../../kernel/recorded/thread-owned.json';
import posts from '../../../../kernel/recorded/thread-owned-posts.json';
import accounts from '../../../../kernel/recorded/accounts.json';

const viewerId = owned.thread.authorId;
const source: ThreadReadingPage = {
  viewerId,
  thread: { ...owned.thread, placeId: PAGE_GLOBAL_CONTEXT } as ThreadReadingPage['thread'],
  posts: posts as ThreadReadingPage['posts'],
  authors: { [viewerId]: { ...accounts.accounts[0]!, id: viewerId, kind: 'actor', state: 'active' } },
  mentions: {},
  subjects: [],
  provenanceSubjects: [],
  verification: { sitekey: '', scriptUrl: '' },
  now: '2026-10-27T12:00:00.000Z',
};

const erasedPosts = source.posts.posts.map(({ id, threadId, route, parentId }) => ({
  id,
  threadId,
  route,
  parentId,
  availability: 'erased' as const,
  removed: true as const,
  body: null,
  sha256: null,
}));
const erased: ThreadReadingPage = {
  ...source,
  authors: null,
  thread: { ...source.thread, title: null, firstPost: erasedPosts[0]! } as ThreadReadingPage['thread'],
  posts: { posts: erasedPosts, next: null, reactionsAsOf: null },
};

export type ErasureStoryState =
  | 'unavailable-entry'
  | 'available-entry'
  | 'denied-entry'
  | 'lost-response'
  | 'unavailable-read'
  | 'queued'
  | 'running'
  | 'permission-denied'
  | 'completed';
const operationId = '01a17a7a-1071-720f-8100-2345e36e8473';

/** Illustrative wire DTOs only. They do not establish native permission, counters or completion. */
export function erasureStoryOperation(state: ErasureStoryState): ErasureOperation {
  const base = {
    name: `operations/${operationId}` as const,
    metadata: {
      type: 'content.author_erasure' as const,
      threadId: owned.thread.id,
      authorId: owned.thread.authorId,
      processedPosts: state === 'queued' ? 0 : 2,
      erasedRevisions: state === 'queued' ? 0 : 19,
      steps: state === 'queued' ? 0 : 2,
    },
  };
  if (state === 'permission-denied') return { ...base, done: true, error: { code: 7, message: 'Permission denied' } };
  if (state === 'completed') return { ...base, done: true, response: { processedPosts: 2, erasedRevisions: 19 } };
  return { ...base, done: false };
}

function EntryThread({
  page,
  state,
  onAccepted,
}: {
  page: ThreadReadingPage;
  state: ErasureStoryState;
  onAccepted: () => void;
}) {
  const original = useRef<ErasureIntent | null>(null);
  return (
    <ThreadReading
      page={page}
      personal={{ viewerId, idempotencyKey: operationId, reactions: {}, reviewVotes: {} }}
      session="signed-in"
      Post={ThreadReadingPost}
      signedOut={null}
      returnTo={threadHref(page.thread)}
      renderHeader={(title) => <ThreadReadingHeader page={page} title={title} />}
      onMutation={async () => {}}
      onPageRefresh={async () => page}
      authorErasure={{
        readAdmission: async () =>
          state === 'unavailable-entry'
            ? { kind: 'unavailable' }
            : { kind: 'current', authorId: viewerId, mayErase: page === source && state !== 'denied-entry' },
        onAccepted,
        send: async (intent: ErasureIntent) => {
          if (state === 'lost-response') {
            if (!original.current) {
              original.current = intent;
              return { kind: 'uncertain' };
            }
            if (
              intent.threadId !== original.current.threadId ||
              intent.idempotencyKey !== original.current.idempotencyKey
            )
              throw new Error('Uncertain retries must retain the original intent');
          }
          return { kind: 'accepted', operationId };
        },
      }}
    />
  );
}

export function AuthorErasurePreview({ state = 'running' }: { state?: ErasureStoryState }) {
  const [client] = useState(() => {
    const fixture = new QueryClient();
    fixture.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: viewerId,
      csrfToken: 'prepared-author-session',
    });
    return fixture;
  });
  const [returned, setReturned] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const entry = (state === 'lost-response' || state.endsWith('-entry')) && !accepted;
  const current = useMemo<ErasureRead>(
    () =>
      state === 'unavailable-read'
        ? { kind: 'unavailable' }
        : { kind: 'available', operation: erasureStoryOperation(accepted ? 'queued' : state) },
    [accepted, state],
  );
  const checks = useRef(0);
  const read = useCallback(async (): Promise<ErasureRead> => {
    if (accepted)
      return { kind: 'available', operation: erasureStoryOperation(++checks.current === 1 ? 'running' : 'completed') };
    if (state === 'unavailable-read') return { kind: 'forbidden' };
    return current;
  }, [current, accepted, state]);
  return (
    <PatternStory
      key={returned ? 'returned' : entry ? 'entry' : 'receipt'}
      visitor="Signed In"
      path={returned ? threadHref(erased.thread) : entry ? threadHref(owned.thread) : `/operations/${operationId}`}
    >
      <QueryClientProvider client={client}>
        <AppShell>
          <AuthoringDepartureProvider>
            {entry || returned ? (
              <EntryThread page={returned ? erased : source} state={state} onAccepted={() => setAccepted(true)} />
            ) : (
              <div
                onClick={(event) => {
                  // The iframe cannot serve app routes. Only replay a known completed return.
                  if (state !== 'completed' && checks.current < 2) return;
                  const anchor = event.target instanceof Element ? event.target.closest('a') : null;
                  if (!anchor?.pathname.endsWith('/threads/' + source.thread.id)) return;
                  event.preventDefault();
                  setReturned(true);
                }}
              >
                <AuthorErasureOperationPage initial={current} operationId={operationId} read={read} />
              </div>
            )}
          </AuthoringDepartureProvider>
        </AppShell>
      </QueryClientProvider>
    </PatternStory>
  );
}
