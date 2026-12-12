import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import type { ChangeReactionInput, ReactionSnapshot } from '../src/threads/reaction-request';
import type { ThreadWatchCommand, ThreadWatchNative } from '../src/threads/thread-watch-native';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/subjects/one/reviews' });
const previous = new Map<string, PropertyDescriptor | undefined>();
for (const [key, value] of Object.entries({
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
  fetch: globalThis.fetch,
})) {
  previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => (resolve = yes));
  return { promise, resolve };
}

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { SubjectCommunityInteractions } = await import('../src/features/pages/subject-community-interactions');
const { projectCommunityActionAdvice } = await import('../src/features/pages/subject-community-actions');
const { useSubjectCommunityLifetime } = await import('../src/features/pages/subject-community-lifetime');
const { m } = await import('../src/paraglide/messages.js');
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const host = window.document.createElement('main') as unknown as HTMLElement;
window.document.body.append(host);
const root = createRoot(host);
const pending = deferred<{ ok: true }>();
const writes: ChangeReactionInput[] = [];
let reads = 0;
let requests = 0;
const preparedTransport = {
  change: ({ data }: { data: ChangeReactionInput }) => {
    writes.push(data);
    return pending.promise;
  },
  async read(): Promise<ReactionSnapshot> {
    reads++;
    return { ok: true, counts: { like: 2 }, value: 'like' };
  },
};
const reader = (subject: string) => ({ state: 'signed-in' as const, subject, csrfToken: `${subject}-csrf` });

function view(
  contextId: string,
  readerId: string,
  value: 'upvote' | 'downvote',
  transport: typeof preparedTransport = preparedTransport,
) {
  return (
    <QueryClientProvider client={client}>
      <SubjectCommunityInteractions
        children={(actions, menu) => (
          <>
            {menu}
            {actions}
          </>
        )}
        thread={{
          id: '01a17a3b-0884-721b-91ef-d7ffd7bb58e4',
          title: 'Review',
          authorId: 'author',
          boardId: 'board',
          createdAt: '2026-11-02T00:00:00.000Z',
          summary: 'Excerpt',
          licence: 'MIT',
          reactions: { upvote: 2, downvote: 3 },
          viewerReaction: value,
          actions: { reply: 'available', reaction: 'available', watch: null, overflow: false },
        }}
        subject={{ id: 'subject', label: 'Subject' }}
        locale="en"
        href="/en/threads/thread/review"
        contextId={contextId}
        reader={readerId}
        source="native-source"
        reactionsAsOf={{ epoch: 1, position: '5' }}
        preparedTransport={transport}
      />
    </QueryClientProvider>
  );
}

const threadId = '01a17a3b-0884-721b-91ef-d7ffd7bb58e4';
const postRevisionId = '01a17a3b-0884-721b-91ef-d7ffd7bb58e5';
const exactActions = [
  { action: 'post:create', operationId: 'post.create', state: 'available' },
  { action: 'reaction:set', operationId: 'thread.set_reaction', state: 'available' },
  { action: 'reaction:set', operationId: 'thread.clear_reaction', state: 'available' },
  { action: 'thread:watch', operationId: 'thread.watch', state: 'available' },
  { action: 'thread:watch', operationId: 'thread.unwatch', state: 'not_applicable' },
  { action: 'report:create', operationId: 'report.create', state: 'available' },
];
function nativeAdvice(operations = exactActions, watch: unknown = { state: 'current', watching: false }) {
  return {
    card: {
      state: 'current',
      actions: {
        state: 'current',
        retryable: false,
        references: [
          {
            type: 'content.thread',
            id: threadId,
            sourceRevisionId: postRevisionId,
            state: 'current',
            operations,
          },
        ],
      },
      reply: { state: 'available' },
      watch,
      currentness: {
        source: 'current',
        place: 'current',
        authors: 'current',
        reactions: 'current',
        actions: 'current',
        watch: 'current',
        media: 'current',
        comments: 'current',
      },
    },
  };
}

test('community actions require exact current thread advice and matched operation states', () => {
  const input = nativeAdvice();
  expect(projectCommunityActionAdvice(input, { threadId, postRevisionId })).toEqual({
    reply: 'available',
    reaction: 'available',
    watch: { state: 'current', watching: false },
    overflow: true,
  });
  expect(
    projectCommunityActionAdvice(input, { threadId: '01a17a3b-0884-721b-91ef-d7ffd7bb58e6', postRevisionId }),
  ).toEqual({
    reply: null,
    reaction: null,
    watch: null,
    overflow: false,
  });
  expect(
    projectCommunityActionAdvice(input, { threadId, postRevisionId: '01a17a3b-0884-721b-91ef-d7ffd7bb58e7' }),
  ).toEqual({
    reply: null,
    reaction: null,
    watch: null,
    overflow: false,
  });
  const denied = exactActions.map((item) =>
    item.operationId === 'thread.clear_reaction' ? { ...item, state: 'denied' } : item,
  );
  expect(projectCommunityActionAdvice(nativeAdvice(denied), { threadId, postRevisionId })?.reaction).toBeNull();
  expect(
    projectCommunityActionAdvice(nativeAdvice(exactActions, { state: 'unavailable', retryable: false }), {
      threadId,
      postRevisionId,
    }),
  ).toBeUndefined();
});

function watchView(
  preparedWatch: ThreadWatchNative,
  watching = false,
  source = 'native-source',
  refreshAdvice?: () => Promise<void>,
) {
  const operations = exactActions.map((operation) =>
    operation.operationId === 'thread.watch'
      ? { ...operation, state: watching ? 'not_applicable' : 'available' }
      : operation.operationId === 'thread.unwatch'
        ? { ...operation, state: watching ? 'available' : 'not_applicable' }
        : operation,
  );
  const watch = projectCommunityActionAdvice(nativeAdvice(operations, { state: 'current', watching }), {
    threadId,
    postRevisionId,
  })?.watch;
  return (
    <QueryClientProvider client={client}>
      <SubjectCommunityInteractions
        children={(actions, menu) => (
          <>
            {menu}
            {actions}
          </>
        )}
        thread={{
          id: threadId,
          title: 'Review',
          authorId: 'author',
          boardId: 'board',
          createdAt: '2026-11-02T00:00:00.000Z',
          summary: 'Excerpt',
          licence: 'MIT',
          actions: { reply: null, reaction: null, watch, overflow: false },
        }}
        subject={{ id: 'subject', label: 'Subject' }}
        locale="en"
        href="/en/threads/thread/review"
        contextId="context-one"
        reader="reader-one"
        source={source}
        reactionsAsOf={null}
        preparedWatch={preparedWatch}
        {...(refreshAdvice ? { refreshAdvice } : {})}
      />
    </QueryClientProvider>
  );
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
function arrows() {
  return [...host.querySelectorAll<HTMLButtonElement>('button[data-slot="reaction-vote-button"]')];
}

beforeEach(() => {
  writes.length = 0;
  reads = 0;
  requests = 0;
  client.setQueryData(['session'], reader('reader-one'));
  globalThis.fetch = (async () => {
    requests++;
    throw new Error('Subject community interactions must not fetch on mount');
  }) as typeof fetch;
});

afterEach(async () => {
  await act(async () => root.render(null));
  client.clear();
});

afterAll(async () => {
  await window.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  mock.restore();
});

test('native watch baseline skips per-card reads and a point read cannot settle an uncertain write', async () => {
  const reads: string[] = [];
  const commands: ThreadWatchCommand[] = [];
  const native: ThreadWatchNative = {
    async read(request) {
      reads.push(`${request.threadId}/${request.viewerId}`);
      return { kind: 'confirmed', state: { watching: true } };
    },
    async set(command) {
      commands.push(command);
      return { kind: 'unknown' };
    },
  };
  await act(async () => root.render(watchView(native)));
  expect(reads).toHaveLength(0);
  const watch = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent === m.thread_watch_watch(),
  );
  expect(watch).toBeDefined();
  await act(async () => watch!.click());
  await act(async () => tick());
  expect(commands.map(({ threadId: id, viewerId, watching }) => ({ id, viewerId, watching }))).toEqual([
    { id: threadId, viewerId: 'reader-one', watching: true },
  ]);
  expect(host.textContent).toContain(m.thread_watch_outcome_unknown());
  const check = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent === m.thread_watch_check_again(),
  );
  expect(check).toBeDefined();
  await act(async () => check!.click());
  await act(async () => tick());
  expect(reads).toEqual([`${threadId}/reader-one`]);
  expect(host.textContent).toContain(m.thread_watch_outcome_unknown());
  expect(host.textContent).not.toContain(m.thread_watch_confirm_started());
  const retry = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent === m.thread_watch_retry_exact(),
  );
  expect(retry).toBeDefined();
  await act(async () => retry!.click());
  await act(async () => tick());
  expect(commands[1]).toBe(commands[0]);
  expect(
    [...host.querySelectorAll<HTMLButtonElement>('button')].some(
      (button) => button.textContent === m.thread_watch_stop(),
    ),
  ).toBe(false);
});

test('native card watch can acknowledge, refresh current advice, and deliberately stop', async () => {
  const reads: string[] = [];
  const commands: ThreadWatchCommand[] = [];
  const native: ThreadWatchNative = {
    async read(request) {
      reads.push(`${request.threadId}/${request.viewerId}`);
      return { kind: 'unavailable' };
    },
    async set(command) {
      commands.push(command);
      return { kind: 'confirmed' };
    },
  };
  const refreshed = deferred<void>();
  let refreshes = 0;
  const refreshAdvice = async () => {
    refreshes++;
    await refreshed.promise;
  };
  let source = 'native-source';
  await act(async () => root.render(watchView(native, false, source, refreshAdvice)));
  const action = (label: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === label);
  const watch = action(m.thread_watch_watch());
  expect(watch).toBeDefined();
  await act(async () => {
    watch!.click();
    await tick();
  });
  expect(host.textContent).toContain(m.thread_watch_confirm_started());
  const refresh = action(m.thread_watch_refresh_advice());
  expect(refresh).toBeDefined();
  await act(async () => {
    refresh!.focus();
    refresh!.click();
    await tick();
  });
  expect(host.textContent).toContain(m.thread_watch_confirm_started());
  expect(host.textContent).toContain(m.thread_watch_refreshing());
  expect(action(m.thread_watch_watch())).toBeUndefined();
  expect(action(m.thread_watch_stop())).toBeUndefined();
  refreshed.resolve(undefined);
  await act(async () => refreshed.promise);
  source = 'native-source-refreshed';
  await act(async () => root.render(watchView(native, true, source, refreshAdvice)));
  const stop = action(m.thread_watch_stop());
  expect(stop).toBeDefined();
  expect(window.document.activeElement === stop).toBe(true);
  await act(async () => {
    stop!.click();
    await tick();
  });
  expect(host.textContent).toContain(m.thread_watch_confirm_stopped());
  expect(commands.map((command) => command.watching)).toEqual([true, false]);
  expect(reads).toEqual([]);
  expect(refreshes).toBe(1);
});

test('community reaction keeps the exact command through uncertainty and reconciles with one fresh point read', async () => {
  const writes: Array<{ data: ChangeReactionInput; headers: HeadersInit }> = [];
  const reads: ChangeReactionInput[] = [];
  const transport = {
    async change(input: { data: ChangeReactionInput; headers: HeadersInit }) {
      writes.push(input);
      return writes.length === 1 ? { ok: false as const, reason: 'unavailable' as const } : { ok: true as const };
    },
    async read(input: { data: ChangeReactionInput; headers: HeadersInit }): Promise<ReactionSnapshot> {
      reads.push(input.data);
      return {
        ok: true,
        counts: { downvote: 4 },
        value: 'downvote',
        reactionsAsOf: { epoch: 1, position: '5' },
      };
    },
  };
  await act(async () => root.render(view('context-one', 'reader-one', 'upvote', transport)));
  expect(reads).toHaveLength(0);
  const downvote = arrows()[1];
  await act(async () => downvote!.click());
  await act(async () => tick());
  const retry = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent === m.editorial_retry(),
  );
  expect(retry).toBeDefined();
  await act(async () => retry!.click());
  await act(async () => tick());
  expect(writes).toHaveLength(2);
  expect(writes.map(({ data }) => data)).toEqual([
    { target: 'thread', id: threadId, kind: 'downvote', expectedReader: 'reader-one' },
    { target: 'thread', id: threadId, kind: 'downvote', expectedReader: 'reader-one' },
  ]);
  const key = (headers: HeadersInit) => new Headers(headers).get('Idempotency-Key');
  expect(key(writes[0]!.headers)).toBeTruthy();
  expect(key(writes[1]!.headers)).toBe(key(writes[0]!.headers));
  expect(reads).toEqual([{ target: 'thread', id: threadId, kind: 'downvote', expectedReader: 'reader-one' }]);
  expect(
    arrows()
      .filter((button) => button.getAttribute('aria-pressed') === 'true')
      .map((button) => button.getAttribute('aria-label')),
  ).toEqual([`${m.reaction_downvote()} 4`]);
});

test('mounted community reactions make no initial reads and discard writes after reader and Context replacement', async () => {
  await act(async () => root.render(view('context-one', 'reader-one', 'upvote')));
  expect(host.querySelectorAll('[data-slot="feed-action-bar"] [data-slot="reactions"]')).toHaveLength(1);
  expect(host.querySelectorAll('[aria-label="Upvote 2"]')).toHaveLength(1);
  expect(requests).toBe(0);
  expect(reads).toBe(0);
  const downvote = arrows()[1];
  expect(downvote).toBeDefined();
  await act(async () => downvote!.click());
  expect(writes).toEqual([
    { target: 'thread', id: '01a17a3b-0884-721b-91ef-d7ffd7bb58e4', kind: 'downvote', expectedReader: 'reader-one' },
  ]);

  await act(async () => {
    client.setQueryData(['session'], reader('reader-two'));
    root.render(view('context-two', 'reader-two', 'downvote'));
  });
  await act(async () => {
    pending.resolve({ ok: true });
    await tick();
  });
  expect(reads).toBe(0);
  expect(requests).toBe(0);
  expect(
    arrows()
      .filter((button) => button.getAttribute('aria-pressed') === 'true')
      .map((button) => button.getAttribute('aria-label')),
  ).toEqual([`${m.reaction_downvote()} 3`]);
});

test('Subject reviews and discussions distinguish admitted zero, unknown counts and visitor advice in one bar', async () => {
  type Props = Parameters<typeof SubjectCommunityInteractions>[0];
  client.setQueryData(['session'], { state: 'signed-out' });
  const href = '/en/threads/thread/reading';
  const thread: Props['thread'] = {
    id: threadId,
    title: 'Reading',
    authorId: 'author',
    boardId: 'board',
    createdAt: '2026-11-02T00:00:00.000Z',
    summary: 'Excerpt',
    licence: 'MIT',
    reactions: {},
    actions: { reply: 'sign_in_required', reaction: 'sign_in_required', watch: null, overflow: false },
  };
  for (const review of [false, true]) {
    const show = (reactionsAsOf: Props['reactionsAsOf']) =>
      act(async () => {
        root.render(
          <QueryClientProvider client={client}>
            <SubjectCommunityInteractions
              children={(actions, menu) => (
                <>
                  {menu}
                  {actions}
                </>
              )}
              review={review}
              thread={thread}
              subject={{ id: 'subject', label: 'Subject' }}
              locale="en"
              href={href}
              contextId="context"
              reader={null}
              source="native-source"
              reactionsAsOf={reactionsAsOf}
            />
          </QueryClientProvider>,
        );
      });
    await show({ epoch: 1, position: '5' });
    expect(host.querySelectorAll('[data-slot="feed-action-bar"]')).toHaveLength(1);
    expect(host.querySelector('[data-slot="vote-control"] output')?.textContent).toBe('0');
    expect(host.textContent).not.toContain(m.subject_reactions_unavailable());
    expect(host.querySelector('[data-slot="reactions"] button')).toBeNull();
    await show(null);
    expect(host.querySelector('[data-slot="vote-control"] output')?.getAttribute('aria-label')).toBe(
      m.feed_action_votes_unavailable(),
    );
    const reactLink = host.querySelector('[data-slot="vote-control"] a');
    expect(reactLink?.getAttribute('href')).toBe(`/auth/sign-in?return_to=${encodeURIComponent(href)}`);
  }
  expect(requests).toBe(0);
  expect(writes).toHaveLength(0);
});

test('community visits retire on replacement and unmount without reviving a previous matching URL', async () => {
  type Input = Parameters<typeof useSubjectCommunityLifetime>[0];
  let current!: ReturnType<typeof useSubjectCommunityLifetime>;
  function Probe({ input }: { input: Input }) {
    current = useSubjectCommunityLifetime(input);
    return null;
  }
  const input: Input = {
    subjectId: 'subject',
    contextId: 'context',
    reader: 'reader',
    route: '/reviews?cursor=one',
    source: 'observation',
    targetId: 'thread',
    ready: true,
    locale: 'en',
    credentialEpoch: 'csrf-one',
    exposure: 'public',
  };
  const show = async (value: Input) => act(async () => root.render(<Probe input={value} />));
  for (const replacement of [
    { subjectId: 'other' },
    { contextId: 'realm' },
    { reader: 'another' },
    { route: '/discussion?cursor=two' },
    { source: 'new observation' },
    { targetId: 'other-thread' },
    { ready: false },
    { locale: 'fr' },
    { credentialEpoch: 'csrf-two' },
    { exposure: 'private' },
  ]) {
    await show(input);
    const retired = current;
    expect(retired.isCurrent()).toBe(true);
    await show({ ...input, ...replacement });
    expect(retired.isCurrent()).toBe(false);
    await show(input);
    expect(current.isCurrent()).toBe(true);
    expect(retired.isCurrent()).toBe(false);
  }
  const unmounted = current;
  await act(async () => root.render(null));
  expect(unmounted.isCurrent()).toBe(false);
  await show(input);
  expect(current.isCurrent()).toBe(true);
  expect(unmounted.isCurrent()).toBe(false);
});

test('community body survives initial session preparation while private advice waits for its matching observation', async () => {
  const { SubjectCommunityContext, SubjectCommunityRegion } =
    await import('../src/features/pages/subject-community-view');
  const id = '01a17a3b-0884-721b-91ef-d7ffd7bb58e4';
  const region = {
    state: 'ready' as const,
    threads: [
      {
        id,
        title: 'Public review',
        authorId: 'author',
        boardId: 'board',
        createdAt: '2026-11-02T00:00:00.000Z',
        summary: 'Visible public body',
        licence: 'MIT',
        reactions: { like: 2 },
        viewerReaction: 'like' as const,
        actions: { reply: 'available' as const, reaction: 'available' as const, watch: null, overflow: false },
      },
    ],
    next: null,
    context: { subjectId: 'subject', subjectLabel: 'Subject', place: { kind: 'global' as const, id: 'global' } },
    reactionsAsOf: { epoch: 1, position: '5' },
  };
  const community = {
    regions: { review: region },
    authors: {},
    now: '2026-11-02T00:00:00.000Z',
    reader: 'reader-one',
    contextId: 'context-one',
    sourceKey: 'native-source',
  };
  client.removeQueries({ queryKey: ['session'], exact: true });
  const view = (value = community) => (
    <QueryClientProvider client={client}>
      <SubjectCommunityContext.Provider value={value}>
        <SubjectCommunityRegion
          id="reviews"
          kind="review"
          region={region}
          authors={{}}
          now={community.now}
          subject={{ id: 'subject', label: 'Subject' }}
          locale="en"
          href="/en/subjects/subject/reviews"
        />
      </SubjectCommunityContext.Provider>
    </QueryClientProvider>
  );
  await act(async () => root.render(view()));
  expect(host.textContent).toContain('Visible public body');
  expect(host.querySelector('[data-slot="community-actions"]')).toBeNull();

  await act(async () => {
    client.setQueryData(['session'], reader('reader-one'));
    await tick();
  });
  expect(host.querySelector('[data-slot="community-actions"]')).not.toBeNull();

  await act(async () => {
    client.setQueryData(['session'], reader('reader-two'));
    await tick();
  });
  expect(host.textContent).not.toContain('Visible public body');
  expect(host.querySelector('[data-slot="community-actions"]')).toBeNull();
  await act(async () => {
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
    await tick();
    root.render(view({ ...community, sourceKey: 'replacement-after-sign-out' }));
    await tick();
  });
  expect(host.textContent).not.toContain('Visible public body');
  expect(host.querySelector('[data-slot="community-actions"]')).toBeNull();
});

test('the public Atlas Reviews window and continuation survive a signed-in exposure refetch', async () => {
  const { createKernelClient } = await import('@rezics/client');
  const { book } = await import('../src/kernel/fixtures/book-showcase');
  const { createStoryRecordedKernelFetch } = await import('../src/kernel/fake');
  const { loadViewPages } = await import('../src/features/pages/subject-frame-model');
  const { withComposedCommunity } = await import('../src/features/pages/subject-community');
  const { subjectViewPagesQuery } = await import('../src/features/pages/subject-queries');
  const { SubjectCommunityContext, SubjectCommunityRegion } =
    await import('../src/features/pages/subject-community-view');
  const { browserObservation } = await import('../src/session');
  const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const kernel = createKernelClient('https://kernel.invalid', { fetch: createStoryRecordedKernelFetch() });
  const loaded = await loadViewPages(kernel, book.id, 'reviews');
  if (loaded.kind !== 'page') throw new Error('Expected the public Reviews page');
  const page = await withComposedCommunity(kernel, { kind: 'page', page: loaded.page });
  const community = page.kind === 'page' ? page.page.community : undefined;
  const region = community?.nodes?.reviews;
  if (!community || region?.state !== 'ready' || !region.next) throw new Error('Expected a continued Reviews window');
  const { queryKey } = subjectViewPagesQuery(book.id, 'en', 'reviews');
  client.setQueryData(queryKey, page);
  const stop = browserObservation(client).subscribe(() => {});
  try {
    const session = browserObservation(client).getSnapshot();
    if (session.state !== 'signed-in') throw new Error('Expected a signed-in browser');
    const exposureKey = viewerExposureQuery(session.observation).queryKey;
    const exposure = { subject: session.observation.subject, admitted: [] };
    client.setQueryData(exposureKey, exposure);
    const href = `/en/subjects/${book.id}/the-atlas-of-borrowed-days/reviews`;
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <SubjectCommunityContext.Provider value={{ ...community, queryKey }}>
            <SubjectCommunityRegion
              id="reviews"
              node="reviews"
              kind="review"
              region={region}
              authors={community.authors}
              now={community.now}
              subject={book}
              locale="en"
              href={href}
              paged
            />
          </SubjectCommunityContext.Provider>
        </QueryClientProvider>,
      ),
    );
    const next = () => host.querySelector('[data-slot="community-next"]')?.getAttribute('href');
    const continuation = next();
    expect(continuation).toContain(`cursor=${region.next}`);
    const pending = deferred<typeof exposure>();
    await act(async () => {
      void client.fetchQuery({ queryKey: exposureKey, queryFn: () => pending.promise });
    });
    const whileFetching = next();
    await act(async () => {
      pending.resolve(exposure);
      await pending.promise;
    });
    expect(whileFetching).toBe(continuation);
    expect(next()).toBe(continuation);
    expect(host.querySelector('section')?.dataset.state).toBe('populated');

    await act(async () => {
      await client.invalidateQueries({ queryKey, exact: true });
    });
    expect(next()).toBeUndefined();
    expect(host.querySelector('section')?.dataset.state).toBe('unavailable');
  } finally {
    stop();
  }
});

test('a failed or sparse region preserves its original frontier and expiry offers only deliberate restart', async () => {
  const { composedCommunityRegion } = await import('../src/features/pages/subject-community');
  const { communityRegionLinks } = await import('../src/features/pages/subject-community-navigation');
  const { SubjectCommunityRegion } = await import('../src/features/pages/subject-community-view');
  const { GLOBAL } = await import('../src/features/pages/subject-ratings');
  const request = {
    kind: 'subjectThreads' as const,
    id: threadId,
    place: GLOBAL,
    threadKind: 'discussion' as const,
    limit: 20,
    cursor: 'original:/+?=&版%',
  };
  const failed = composedCommunityRegion({ status: 503, body: {} }, request);
  const href = `/en/subjects/${threadId}/work/discussion?realm=exact-realm&returnTo=%2Fen%2Flibrary`;
  const links = communityRegionLinks({ href, paged: true, node: 'exact region', region: failed });
  const retry = new URL(links.retry, window.location.origin);
  expect(retry.searchParams.get('cursor')).toBe(request.cursor);
  expect(retry.searchParams.get('node')).toBe('exact region');
  expect(retry.searchParams.get('realm')).toBe('exact-realm');
  expect(retry.searchParams.get('returnTo')).toBe('/en/library');
  const expired = composedCommunityRegion({ status: 409, body: { code: 'stale_cursor' } }, request);
  expect(expired.state).toBe('expired');
  await act(async () =>
    root.render(
      <SubjectCommunityRegion
        id="recovery"
        node="exact region"
        kind="discussion"
        region={expired}
        authors={{}}
        now="2026-11-02T00:00:00Z"
        subject={{ id: threadId, label: 'Subject' }}
        locale="en"
        href={href}
        paged
      />,
    ),
  );
  expect(host.querySelector('[data-slot="retry"]')).toBeNull();
  const restart = new URL(host.querySelector<HTMLAnchorElement>('[data-slot="community-restart"]')!.href);
  expect(restart.searchParams.has('cursor')).toBe(false);
  expect(restart.searchParams.has('node')).toBe(false);
  expect(restart.searchParams.get('realm')).toBe('exact-realm');
  expect(restart.hash).toBe('#exact%20region');
});

test('shared readers keep preparation callbacks, then retire in-stack on account, credential, exposure and descriptor replacement', async () => {
  const { useSubjectCommunityReading } = await import('../src/features/pages/subject-community-lifetime');
  const { browserObservation } = await import('../src/session');
  type Input = Parameters<typeof useSubjectCommunityReading>[0];
  let current!: ReturnType<typeof useSubjectCommunityReading>;
  function Probe({ input }: { input: Input }) {
    current = useSubjectCommunityReading(input);
    return <p>{current.available ? 'Admitted facts' : 'Retired facts'}</p>;
  }
  const show = (input: Input) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Probe input={input} />
        </QueryClientProvider>,
      ),
    );
  const session = (subject = 'reader-one', csrfToken = 'initial') =>
    client.setQueryData(['session'], { state: 'signed-in', subject, csrfToken });
  const exposureKey = () => {
    const value = browserObservation(client).getSnapshot();
    if (value.state !== 'signed-in') throw new Error('Expected prepared reader');
    return ['exposure', 'viewer', value.observation.subject, value.observation.id];
  };
  const replacements: Array<() => unknown> = [
    () => session(), // Equal successful credentials are a new incarnation.
    () => session('reader-one', 'renewed'),
    () => {
      session('reader-two');
      session();
    }, // A/B/A in one React batch.
    () => client.setQueryData(['session'], { state: 'signed-out' }),
    () => client.removeQueries({ queryKey: ['session'], exact: true }),
    () => client.setQueryData(exposureKey(), { subject: 'reader-one', admitted: [] }),
    () => client.invalidateQueries({ queryKey: exposureKey(), exact: true }),
    () => client.removeQueries({ queryKey: exposureKey(), exact: true }),
  ];
  try {
    for (const replace of replacements) {
      await act(async () => client.clear());
      const input: Input = { source: {}, descriptor: 'subject/en/context/realm/type', reader: 'reader-one' };
      await show(input);
      const prepared = current;
      expect(prepared.isCurrent()).toBe(true);
      expect(prepared.privateActionsCurrent()).toBe(false);
      await act(async () => {
        session();
      });
      await show({ ...input, spoiler: 0 });
      await act(async () => {
        client.setQueryData(exposureKey(), { subject: 'reader-one', admitted: ['personal_library'] });
      });
      expect(current.key).toBe(prepared.key);
      expect(prepared.isCurrent()).toBe(true);
      expect(current.privateActionsCurrent()).toBe(true);
      await act(async () => {
        replace();
        expect(prepared.isCurrent()).toBe(false);
      });
      expect(host.textContent).toBe('Retired facts');
      await act(async () => {
        session();
      });
      await show(input);
      expect(current.available).toBe(false);
      await show({ ...input, source: {} });
      expect(host.textContent).toBe('Admitted facts');
      expect(prepared.isCurrent()).toBe(false);
    }
    for (const descriptor of ['route', 'locale', 'Context', 'Realm', 'Type']) {
      const input: Input = { source: {}, descriptor: 'original', reader: 'reader-one' };
      await show(input);
      const old = current;
      await show({ ...input, descriptor });
      await show(input);
      expect(current.available).toBe(false);
      expect(old.isCurrent()).toBe(false);
    }
    await act(async () => {
      session('reader-two');
    });
    const mismatched: Input = { source: {}, descriptor: 'original', reader: 'reader-one' };
    await show(mismatched);
    expect(current.available).toBe(false);
    await act(async () => {
      session();
    });
    await show(mismatched);
    expect(current.available).toBe(false);
  } finally {
    await act(async () => root.render(null));
  }
});
