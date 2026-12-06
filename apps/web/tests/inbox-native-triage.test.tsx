import { expect, mock, spyOn, test } from 'bun:test';
import { createKernelClient, type NoticeInboxItem } from '@rezics/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getLocale } from '../src/paraglide/runtime.js';
import { createBrowserInboxAmbient } from '../src/inbox/adapters/ambient';
import { performanceAmbientTree } from './performance-ambient';

const inboxAmbient = createBrowserInboxAmbient();
import {
  emptyInboxPagination,
  nextInboxPage,
  receiveInboxPage,
  readableInboxPage,
  confirmInboxNoticeSeen,
} from '../src/inbox/inbox-pagination';
mock.module('cloudflare:workers', () => ({ env: {} }));
const {
  decodeInboxPage,
  inboxReadFailure,
  loadInboxPage: readInboxPageWithPort,
  markInboxNoticeSeen,
  nativeInboxEnvelope,
  resolveInboxItems: resolveInboxItemsWithPort,
} = await import('../src/inbox/inbox-read');
const { inboxContent } = await import('../src/inbox/adapters/presentation');
const { InboxRows } = await import('../src/inbox/inbox-page');
const { InboxNoticeDetailView } = await import('../src/inbox/inbox-notice-detail');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
setLocale('en', { reload: false });
type Notice = NoticeInboxItem;
const loadInboxPage = (
  client: Parameters<typeof readInboxPageWithPort>[0],
  accountId: string,
  authorization: string,
  query?: Parameters<typeof readInboxPageWithPort>[3],
  signal?: AbortSignal,
) => readInboxPageWithPort(client, accountId, authorization, query, inboxContent, signal);
const resolveInboxItems = (page: Parameters<typeof resolveInboxItemsWithPort>[0]) =>
  resolveInboxItemsWithPort(page, inboxContent.threadHref);

function notice(id: string, kind: Notice['kind']): Notice {
  const report = kind === 'moderation_decision';
  const board = kind === 'publication_activity';
  const threadId = report ? null : kind === 'thread_watch' ? 'watched-thread' : 'thread-1';
  const postId = report ? null : 'post-1';
  const reportId = report ? 'report-1' : null;
  const decisionId = report ? null : null;
  const target = report
    ? { state: 'withheld' as const, threadId: null, postId: null, boardId: null, threadTitle: null, boardTitle: null }
    : {
        state: 'available' as const,
        threadId,
        postId,
        boardId: board ? 'board-1' : null,
        threadTitle: threadId ? 'Current discussion' : null,
        boardTitle: board ? 'Current board' : null,
      };
  const actor = report
    ? { state: 'system' as const, displayName: 'Moderation team' as const, handle: null, avatarUrl: null }
    : id === 'mention-1'
      ? {
          state: 'withheld' as const,
          displayName: 'Former or unavailable account' as const,
          handle: null,
          avatarUrl: null,
        }
      : {
          state: 'available' as const,
          accountId: 'actor-1',
          displayName: 'Momo',
          handle: 'momo',
          avatarUrl: null,
          automated: false,
        };
  const open = report
    ? { kind: 'report_outcome' as const, reportId: reportId! }
    : { kind: 'thread_post' as const, threadId: threadId!, postId: postId! };
  return {
    id,
    kind,
    createdAt: '2026-11-03T10:00:00.000Z',
    unread: true,
    actorId: actor.state === 'available' ? actor.accountId : null,
    threadId,
    postId,
    decisionId,
    reportId,
    actor,
    target,
    summary: report ? 'Your report was actioned' : `Update ${id}`,
    actions: {
      open,
      markSeen: { method: 'POST', path: `/v1/accounts/alice/notifications/${id}:markSeen` },
    },
  };
}

const composed = [
  notice('reply-1', 'reply'),
  notice('mention-1', 'mention'),
  notice('thread-watch-1', 'thread_watch'),
  notice('board-activity-1', 'publication_activity'),
  notice('report-1', 'moderation_decision'),
];

test('Inbox uses one composed page for current disclosure, installed kinds and admitted localized destinations', async () => {
  const requests: Request[] = [];
  const client = createKernelClient('http://kernel.local', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return Response.json(nativeInboxEnvelope(composed, 'opaque/+continuation==', 'alice'));
    }) as typeof fetch,
  });
  const page = await loadInboxPage(client, 'alice', 'Bearer alice', 'opaque/+input==');
  expect(page.items.map(({ kind }) => kind)).toEqual([
    'reply',
    'mention',
    'thread_watch',
    'publication_activity',
    'moderation_decision',
  ]);
  expect(page.items[0]).toMatchObject({ actorName: 'Momo', context: 'Current discussion', text: 'Update reply-1' });
  expect(page.items[1]).toMatchObject({ actorId: null, actor: { state: 'withheld' }, href: expect.any(String) });
  expect(page.items[0]?.href).toBe(
    inboxContent.threadHref(getLocale(), { id: 'thread-1', title: 'Current discussion', postId: 'post-1' }),
  );
  expect(page.items[2]?.href).toBe(
    inboxContent.threadHref(getLocale(), { id: 'watched-thread', title: 'Current discussion', postId: 'post-1' }),
  );
  expect(page.items[3]?.href).toBe(
    inboxContent.threadHref(getLocale(), { id: 'thread-1', title: 'Current discussion', postId: 'post-1' }),
  );
  expect(page.items[3]?.context).toBe('Current discussion · Current board');
  expect(page.items[4]).toMatchObject({
    href: `/${getLocale()}/moderation/reports/report-1`,
    unavailable: true,
    target: { state: 'withheld', threadId: null, postId: null, boardId: null },
  });
  expect(page.next).toBe('opaque/+continuation==');
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0]!.url).searchParams.toString()).toBe(
    'limit=20&selection=all&cursor=opaque%2F%2Binput%3D%3D',
  );
  expect(requests[0]!.headers.get('authorization')).toBe('Bearer alice');
});

test('list and detail share available actor identity while withheld and system labels stay distinct', async () => {
  const resolved = await resolveInboxItems(nativeInboxEnvelope(composed, null, 'alice'));
  const list = renderToStaticMarkup(
    performanceAmbientTree(createElement(InboxRows, { content: inboxContent, page: resolved })),
  );
  const availableDetail = renderToStaticMarkup(
    performanceAmbientTree(
      createElement(InboxNoticeDetailView, { content: inboxContent, notice: composed[0]!, selection: 'all' }),
    ),
  );
  const withheldDetail = renderToStaticMarkup(
    performanceAmbientTree(
      createElement(InboxNoticeDetailView, { content: inboxContent, notice: composed[1]!, selection: 'all' }),
    ),
  );
  const systemDetail = renderToStaticMarkup(
    performanceAmbientTree(
      createElement(InboxNoticeDetailView, { content: inboxContent, notice: composed[4]!, selection: 'all' }),
    ),
  );

  expect(list).toContain('Momo');
  expect(availableDetail).toContain('Momo');
  expect(availableDetail).toContain('@momo');
  expect(list).toContain('Community member');
  expect(list).not.toContain('Former or unavailable account');
  expect(withheldDetail).toContain('Community member');
  expect(withheldDetail).toContain(m.inbox_notice_actor_unavailable());
  expect(list).toContain('Moderation team');
  expect(systemDetail).toContain('Moderation team');
  const exactTime = new Intl.DateTimeFormat('en', {
    dateStyle: 'full',
    timeStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(composed[4]!.createdAt));
  expect(list).toContain(exactTime);
  expect(systemDetail).toContain(exactTime);
  expect(list).toContain('data-icon-kind="report_outcome"');
  expect(systemDetail).toContain('data-icon-kind="report_outcome"');
  expect(list).not.toContain('src="https://');
  const { inboxNoticeActorPresentation } = await import('../src/inbox/inbox-notice-actor');
  expect(
    inboxNoticeActorPresentation(
      {
        actor: composed[0]!.actor,
        actorId: composed[0]!.actorId,
        actorName: 'Momo',
      },
      inboxContent.initials,
    ).avatarUrl,
  ).toBeNull();
});

test('sparse continuation preserves its cursor and a failed page remains unavailable', async () => {
  const cursor = 'opaque/+continuation==';
  const cursors: (string | null)[] = [];
  const client = createKernelClient('http://kernel.local', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      cursors.push(url.searchParams.get('cursor'));
      return Response.json(nativeInboxEnvelope([], url.searchParams.has('cursor') ? null : cursor, 'alice'));
    }) as typeof fetch,
  });
  const firstPage = await loadInboxPage(client, 'alice', 'Bearer alice');
  let state = receiveInboxPage(emptyInboxPagination, { signedIn: true, state: 'ready', ...firstPage });
  expect(readableInboxPage(state)).toMatchObject({ items: [], next: cursor });
  state = nextInboxPage(state);
  expect(state.cursor).toBe(cursor);
  const continued = await loadInboxPage(client, 'alice', 'Bearer alice', state.cursor);
  state = receiveInboxPage(state, { signedIn: true, state: 'ready', ...continued });
  expect(readableInboxPage(state)).toMatchObject({ items: [], next: null });
  expect(cursors).toEqual([null, cursor]);

  const unavailable = createKernelClient('http://kernel.local', {
    fetch: (async () => Response.json({ code: 'dependency_unavailable' }, { status: 503 })) as typeof fetch,
  });
  const failure = await loadInboxPage(unavailable, 'alice', 'Bearer alice').catch(inboxReadFailure);
  expect(failure).toMatchObject({ signedIn: true, state: 'unavailable', failure: { status: 503 } });
  expect(failure).not.toHaveProperty('items');
});

test('a successful continuation replaces the prior page window', async () => {
  const first = await resolveInboxItems(
    nativeInboxEnvelope(
      Array.from({ length: 20 }, (_, index) => notice(`first-${index}`, 'reply')),
      'opaque-next',
      'alice',
    ),
  );
  let state = receiveInboxPage(emptyInboxPagination, { signedIn: true, state: 'ready', ...first });
  state = nextInboxPage(state);
  const second = await resolveInboxItems(
    nativeInboxEnvelope(
      Array.from({ length: 20 }, (_, index) => notice(`second-${index}`, 'reply')),
      null,
      'alice',
    ),
  );
  state = receiveInboxPage(state, { signedIn: true, state: 'ready', ...second });
  expect(state.earlier).toBeNull();
  expect(readableInboxPage(state)?.items.map(({ id }) => id)).toEqual(
    Array.from({ length: 20 }, (_, index) => `second-${index}`),
  );
});

test('one-item acknowledgement uses only its notice identity and changes no neighboring row', async () => {
  const requests: Request[] = [];
  const client = createKernelClient('http://kernel.local', {
    fetch: (async (input, init) => {
      requests.push(new Request(input, init));
      return new Response(null, { status: 204 });
    }) as typeof fetch,
  });
  const attempt = Object.freeze({
    accountId: 'alice',
    noticeId: 'chosen',
    idempotencyKey: '01a17a3b-0884-721b-91ef-d7ffd7bb58f8',
  });
  await markInboxNoticeSeen(client, 'alice', 'Bearer alice', attempt);
  const request = requests[0]!;
  expect(request.method).toBe('POST');
  expect(new URL(request.url).pathname).toBe('/v1/accounts/alice/notifications/chosen:markSeen');
  expect(request.headers.get('authorization')).toBe('Bearer alice');
  expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(attempt.idempotencyKey));
  expect(await request.text()).toBe('');

  const resolved = await resolveInboxItems(
    nativeInboxEnvelope([notice('chosen', 'reply'), notice('neighbor', 'mention')], null, 'alice'),
  );
  const initial = receiveInboxPage(emptyInboxPagination, { signedIn: true, state: 'ready', ...resolved });
  const confirmed = confirmInboxNoticeSeen(initial, 'chosen');
  expect(confirmed.current?.items.map(({ id, unread }) => [id, unread])).toEqual([
    ['chosen', false],
    ['neighbor', true],
  ]);
  expect(confirmInboxNoticeSeen(confirmed, 'chosen')).toBe(confirmed);
});

test('fixed 20-row visits do not fan out or retain unrelated notices across 1, 10 and 100 visits', async () => {
  const pageRows = Array.from({ length: 20 }, (_, index) => notice(`page-${index}`, 'reply'));
  const materializedSizes: number[] = [];
  for (const unrelated of [0, 10, 100]) {
    const serverRows = [
      ...pageRows,
      ...Array.from({ length: unrelated }, (_, index) => notice(`unrelated-${index}`, 'reply')),
    ];
    const pageWire = JSON.stringify(nativeInboxEnvelope(serverRows.slice(0, 20), null, 'alice'));
    for (const visits of [1, 10, 100]) {
      let requests = 0;
      let wireBytes = 0;
      let retainedRows = 0;
      let materializedBytes = 0;
      const client = createKernelClient('http://kernel.local', {
        fetch: (async () => {
          requests++;
          wireBytes += new TextEncoder().encode(pageWire).byteLength;
          return new Response(pageWire, { headers: { 'content-type': 'application/json' } });
        }) as typeof fetch,
      });
      for (let visit = 0; visit < visits; visit++) {
        const page = await loadInboxPage(client, 'alice', 'Bearer alice');
        retainedRows = page.items.length;
        materializedBytes = new TextEncoder().encode(JSON.stringify(page)).byteLength;
      }
      expect(requests).toBe(visits);
      expect(retainedRows).toBe(20);
      expect(materializedBytes).toBeLessThan(20_000);
      expect(wireBytes).toBe(new TextEncoder().encode(pageWire).byteLength * visits);
      materializedSizes.push(materializedBytes);
    }
  }
  expect(new Set(materializedSizes).size).toBe(1);
});

test('unknown native rows fail closed instead of becoming replies', () => {
  const valid = notice('valid', 'reply');
  for (const invalid of [
    { ...valid, kind: 'unknown' },
    { ...valid, actions: { ...valid.actions!, open: { kind: 'url', href: 'https://outside.test' } } },
    { ...valid, extra: true },
  ])
    expect(() => decodeInboxPage(nativeInboxEnvelope([valid, invalid], null, 'alice'), 'alice')).toThrow();

  const genericOutcome = {
    ...notice('generic-outcome', 'moderation_decision'),
    reportId: null,
    summary: 'A moderation outcome was recorded',
    actions: {
      open: null,
      markSeen: { method: 'POST' as const, path: '/v1/accounts/alice/notifications/generic-outcome:markSeen' },
    },
  };
  expect(
    decodeInboxPage(nativeInboxEnvelope([genericOutcome], null, 'alice'), 'alice').items[0]?.actions?.open,
  ).toBeNull();
});

test('a consumed acknowledgement does not offer command retry, and a native send rejection keeps the original', async () => {
  const resolved = await resolveInboxItems(
    nativeInboxEnvelope([notice('chosen', 'reply'), notice('neighbor', 'mention')], null, 'alice'),
  );
  const confirmed = renderToStaticMarkup(
    performanceAmbientTree(
      createElement(InboxRows, {
        content: inboxContent,
        page: resolved,
        onMarkSeen: () => {},
        onRetrySeen: () => {},
        confirmedNoticeId: 'chosen',
      }),
    ),
  );
  expect(confirmed).toContain(m.inbox_notice_marked_seen());
  expect(confirmed).not.toContain(m.inbox_notice_seen_retry());
  expect(confirmed).not.toContain(m.inbox_seen_unavailable());

  const { InboxSeenError } = await import('../src/inbox/inbox-read');
  const { inboxViewerStore } = await import('../src/inbox/inbox-viewer');
  const { markInboxViewerNoticeSeen } = await import('../src/inbox/inbox-query');
  const { QueryClient } = await import('@tanstack/react-query');
  const client = new QueryClient();
  const store = inboxViewerStore(client);
  const unsubscribe = store.subscribe(() => {});
  const sends: unknown[] = [];
  try {
    client.setQueryData(['session'], { state: 'signed-in', subject: 'alice', csrfToken: 'alice-token' });
    const viewer = store.snapshot()!;
    let invalidations = 0;
    client.invalidateQueries = (async () => {
      invalidations += 1;
      throw new Error('current page refresh failed');
    }) as typeof client.invalidateQueries;
    const attempt = Object.freeze({
      accountId: 'alice',
      noticeId: 'chosen',
      idempotencyKey: crypto.randomUUID(),
    });
    await expect(
      markInboxViewerNoticeSeen(client, viewer, attempt, 'alice-token', inboxAmbient.now, async ({ data }) => {
        sends.push(data);
        return { signedIn: true };
      }),
    ).resolves.toMatchObject({ page: true, count: true });
    expect(invalidations).toBe(2);
    await expect(
      markInboxViewerNoticeSeen(client, viewer, attempt, 'alice-token', inboxAmbient.now, async ({ data }) => {
        sends.push(data);
        return { signedIn: true, failure: { status: 503, retryable: true, code: 'deadline_exceeded' } };
      }),
    ).rejects.toBeInstanceOf(InboxSeenError);
    expect(sends).toEqual([attempt, attempt]);
    expect(invalidations).toBe(2);
  } finally {
    unsubscribe();
    client.clear();
  }
});

test('composed Inbox work keeps one 20-row body, eight prior addresses and zero hydration', async () => {
  const { inboxPaginationWork } = await import('../src/inbox/inbox-pagination');
  const { composeInboxWork, INBOX_CONTENT_DISCLOSURE_EVIDENCE, MAX_INBOX_CURSOR_LENGTH } =
    await import('../src/inbox/inbox-work');
  const rows = Array.from({ length: 20 }, (_, index) => notice(`page-${index}`, 'reply'));
  let state = receiveInboxPage(emptyInboxPagination, {
    signedIn: true,
    state: 'ready',
    ...(await resolveInboxItems(nativeInboxEnvelope(rows, 'cursor-1', 'alice'))),
  });
  for (let index = 1; index <= 10; index += 1) {
    state = nextInboxPage(state);
    state = receiveInboxPage(state, {
      signedIn: true,
      state: 'ready',
      ...(await resolveInboxItems(nativeInboxEnvelope(rows, index === 10 ? null : `cursor-${index + 1}`, 'alice'))),
    });
  }
  const work = inboxPaginationWork(state, {
    listRequests: 11,
    countRequests: 1,
    commandRequests: 0,
    visits: 3,
    returnCursor: 'return-range',
  });
  expect(work).toMatchObject({
    retainedRows: 20,
    priorAddresses: 8,
    returnReceipts: 1,
    hydrationRequests: 0,
    countRequests: 1,
    content: INBOX_CONTENT_DISCLOSURE_EVIDENCE,
  });
  expect(work.cursorPayloadBytes).toBeLessThanOrEqual(80 * 1024);
  expect(
    composeInboxWork({
      listRequests: 1,
      countRequests: 1,
      retainedRows: 20,
      priorAddresses: 8,
      cursors: Array.from({ length: 9 }, () => 'c'.repeat(MAX_INBOX_CURSOR_LENGTH)),
      visits: 2,
    }).content.growth,
  ).toContain('services/kernel/test/content/growth-notice-inbox.test.ts');
});

test('concurrent unread-count consumers for one viewer episode share one native observation', async () => {
  const { QueryClient } = await import('@tanstack/react-query');
  const { inboxViewerStore } = await import('../src/inbox/inbox-viewer');
  const { fetchInboxUnreadCount } = await import('../src/inbox/inbox-query');
  const { sessionQuery } = await import('../src/session/query');
  const reads = await import('../src/inbox/inbox-read');
  let loads = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const spy = spyOn(reads, 'readUnreadCount').mockImplementation(async () => {
    loads += 1;
    await gate;
    return {
      signedIn: true,
      state: 'ready',
      count: 4,
      capped: false,
      basis: 'current-visible-unread',
      witness: { kind: 'current-disclosure', at: '2026-11-04T00:00:00.000Z' },
    };
  });
  const client = new QueryClient();
  const store = inboxViewerStore(client);
  const unsubscribe = store.subscribe(() => {});
  try {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'alice', csrfToken: 'alice-token' });
    const viewer = store.snapshot()!;
    const pending = Promise.all([
      fetchInboxUnreadCount(viewer, inboxAmbient.now),
      fetchInboxUnreadCount(viewer, inboxAmbient.now),
    ]);
    expect(loads).toBe(1);
    release();
    const [first, second] = await pending;
    expect(first).toBe(second);
    expect(first).toMatchObject({ count: 4, state: 'ready' });
    expect(loads).toBe(1);
  } finally {
    spy.mockRestore();
    unsubscribe();
    client.clear();
  }
});
