import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ruleRef } from '../src/stories/moderation/reports/rule';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { readWorkbenchPage, workbenchSearch } = await import('../src/moderation/workbench-queue/read');
const { dismissReport, reportDecisionReason, takeDownReport } = await import('../src/moderation/actions');
const { ModerationReportsView } = await import('../src/moderation/reports-page');

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;

function report(
  n: number,
  target: { kind: 'post' | 'thread'; id: string },
  outcome: 'actioned' | 'dismissed' | null = null,
) {
  return {
    id: id(n),
    target,
    revisionId: null,
    reason: `Reason ${n}`,
    evidence: null,
    createdAt: `2026-01-0${n}T12:00:00.000Z`,
    outcome,
    resolvedAt: outcome ? '2026-01-10T12:00:00.000Z' : null,
    reporterId: `private-reporter-${n}`,
  };
}

test('a publication queue reads one filtered window without exposing reporter identities or hydrating targets', async () => {
  const calls: Request[] = [];
  const reports = [
    { ...report(1, { kind: 'post', id: id(50) }), reason: 'realm_rule', ruleRef },
    { ...report(2, { kind: 'post', id: id(50) }), reason: 'realm_rule', reporterId: null },
    report(3, { kind: 'thread', id: id(51) }),
    { ...report(4, { kind: 'post', id: id(52) }), target: { kind: 'subject', id: id(53) } },
  ];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      calls.push(new Request(input, init));
      return Response.json({
        reports: reports.map((item) => ({
          ...item,
          triage: { revision: 1, urgent: true, assigneeId: id(900), offeredTo: null },
        })),
        next: 'next+page==',
      });
    },
  });
  const page = await readWorkbenchPage(
    client,
    workbenchSearch({
      place: id(1),
      cursor: 'current/page==',
      publicationKind: 'review',
      order: 'oldest',
      triage: 'urgent',
    }),
    'Bearer moderator',
    { subject: id(900), csrfFingerprint: 'original' },
  );
  expect(calls).toHaveLength(1);
  const url = new URL(calls[0]!.url);
  expect(url.pathname).toBe(`/v1/publication-places/${id(1)}/reports`);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    kind: 'review',
    cursor: 'current/page==',
    triage: 'urgent',
    order: 'oldest',
    status: 'pending',
    targetKind: 'all',
    limit: '20',
  });
  expect(page.next).toBe('next+page==');
  expect(page.cases[0]?.triage).toMatchObject({ urgent: true, assigneeId: id(900) });
  expect(page.cases[0]?.ruleRef).toEqual(ruleRef);
  expect(page.cases[1]?.ruleRef).toBeUndefined();
  expect(page.cases.map((item) => item.target.kind)).toEqual(['post', 'post', 'thread']);
  expect(JSON.stringify(page)).not.toContain('private-reporter');
  expect(JSON.stringify(page)).not.toContain(id(53));
});

test('post takedown binds the reviewed revision and validates a trimmed reason before submitting', async () => {
  const calls: { path: string; body: unknown }[] = [];
  const fetcher = async (path: string, body: unknown) => calls.push({ path, body });
  await takeDownReport(fetcher, {
    reportId: id(1),
    targetKind: 'post',
    targetId: id(2),
    expectedRevisionId: id(4),
    reason: '  Policy reason  ',
  });
  await dismissReport(fetcher, { reportId: id(3) });
  expect(calls).toEqual([
    { path: `/v1/posts/${id(2)}:takeDown`, body: { reason: 'Policy reason', expectedRevisionId: id(4) } },
    { path: `/v1/reports/${id(3)}:dismiss`, body: {} },
  ]);
  expect(() => reportDecisionReason('   ')).toThrow();
  expect(() => reportDecisionReason('R'.repeat(1025))).toThrow();
  expect(reportDecisionReason(`  ${'😀'.repeat(1024)}  `)).toBe('😀'.repeat(1024));
});

test('report dismissal distinguishes a lost response from a native refusal with no applied effect', async () => {
  const { sendModerationReportAction } = await import('../src/moderation/actions');
  const dismissal = { action: 'dismiss' as const, idempotencyKey: crypto.randomUUID(), reportId: id(1) };
  const lost = createKernelClient('https://kernel.test', {
    fetch: async () => {
      throw new TypeError('Failed to fetch');
    },
  });
  const refused = createKernelClient('https://kernel.test', {
    fetch: async () =>
      Response.json(
        { status: 503, code: 'dependency_unavailable', retryable: true, effect_status: 'not_applied' },
        { status: 503, headers: { 'content-type': 'application/problem+json', 'retry-after': '1' } },
      ),
  });
  expect(await sendModerationReportAction(lost, dismissal, 'Bearer moderator')).toEqual({
    ok: false,
    state: 'uncertain',
  });
  expect(await sendModerationReportAction(refused, dismissal, 'Bearer moderator')).toEqual({
    ok: false,
    state: 'error',
    wait: true,
  });
});

test('the reports page renders target, reason, report time and read outcomes without reporter identity', () => {
  const reports = [
    report(1, { kind: 'post', id: id(50) }, 'actioned'),
    report(2, { kind: 'thread', id: id(51) }, 'dismissed'),
  ];
  const markup = renderToStaticMarkup(
    createElement(ModerationReportsView, {
      reports,
      targets: [
        { key: `post:${id(50)}`, kind: 'post', value: { post: { body: 'Reported post content' } } },
        { key: `thread:${id(51)}`, kind: 'thread', value: { thread: { title: 'Reported thread title' } } },
      ],
      next: null,
    }),
  );

  expect(markup).toContain('Reported post content');
  expect(markup).toContain('Reported thread title');
  expect(markup).toContain('Reason 1');
  expect(markup).toContain('dateTime="2026-01-01T12:00:00.000Z"');
  expect(markup).toContain('Actioned');
  expect(markup).toContain('Dismissed');
  expect(markup).not.toContain('private-reporter');
  expect(markup).not.toContain('Dismiss</button>');
});

test('open reports require one native-sized reason for take down and offer dismissal', () => {
  const markup = renderToStaticMarkup(
    createElement(ModerationReportsView, {
      reports: [report(1, { kind: 'post', id: id(50) })],
      targets: [
        {
          key: `post:${id(50)}`,
          kind: 'post',
          value: {
            post: { id: id(50), revisionId: id(51), availability: 'available', body: 'Reported post content' },
          },
        },
      ],
      next: null,
    }),
  );
  expect(markup).toContain('Take down');
  expect(markup).toContain('Dismiss');
  expect(markup).toContain('name="reason" required');
  expect(markup).not.toContain('name="statement"');
  expect(markup.match(/<textarea/g)).toHaveLength(1);
  expect(markup).toContain('maxLength="1024"');
});

test('withheld and deleted report targets use the existing content placeholders', () => {
  const markup = renderToStaticMarkup(
    createElement(ModerationReportsView, {
      reports: [report(1, { kind: 'post', id: id(50) }), report(2, { kind: 'post', id: id(51) })],
      targets: [
        { key: `post:${id(50)}`, kind: 'post', value: { post: { availability: 'withheld' } } },
        { key: `post:${id(51)}`, kind: 'post', value: { post: { availability: 'erased' } } },
      ],
      next: null,
    }),
  );
  expect(markup).toContain('data-slot="withheld"');
  expect(markup).toContain('data-slot="tombstone"');
});

test('shared evidence discloses images and sources only within the reported thread', async () => {
  const { selected, current } =
    await import('../src/stories/community/publishing-and-revisions/exact-revision/fixture');
  const { storyPostPhotos } = await import('../src/stories/community/post-photo-fixtures');
  const { image, alt } = storyPostPhotos(selected.threadId)[0]!;
  const post: typeof selected = {
    ...selected,
    mediaIds: [image.id],
    body: {
      ...selected.body,
      doc: {
        type: 'doc',
        content: [
          ...(selected.body.doc.content ?? []),
          { type: 'image', attrs: { id: 'evidence-image', src: image.id, alt } },
        ],
      },
    },
  };
  const row = { ...report(1, { kind: 'post', id: post.id }), revisionId: post.revisionId };
  const render = (containerId: string) => {
    const value = {
      moderationEvidence: {
        id: post.id,
        kind: 'post' as const,
        state: 'available' as const,
        viewerId: id(900),
        now: selected.createdAt,
        post,
        exact: true,
        author: null,
        thread: { id: post.threadId, title: current.thread.title ?? null },
        board: null,
        documentMedia: { kind: 'ready' as const, images: new Map([[image.id, { ...image, containerId }]]) },
      },
    };
    return renderToStaticMarkup(
      createElement(ModerationReportsView, {
        reports: [row],
        targets: [],
        revisions: [{ reportId: row.id, value }],
        next: null,
      }),
    );
  };
  const admitted = render(post.threadId);
  expect(admitted).toContain(`/posts/${post.id}/revisions/${post.revisionId}`);
  expect(admitted).toContain(`/media/${image.id}`);
  expect(admitted).toContain(image.credit.rightsHolder);
  const foreign = render(id(999));
  expect(foreign).toContain('The original edition leaves room for the reader to pause.');
  expect(foreign).not.toContain(`/media/${image.id}`);
  expect(foreign).not.toContain(image.credit.rightsHolder);
});

test('community queue navigation admits only matching current resource advice', async () => {
  const { readReportQueueTargets } = await import('../src/moderation/community/admission');
  const board = { kind: 'board', id: id(1) } as const;
  const realm = { kind: 'realm', id: id(2) } as const;
  const boardAdvice = { type: 'content.board', id: board.id };
  const realmAdvice = {
    type: 'community.realm',
    id: realm.id,
    viewerActions: [{ action: 'moderation:read_reports', operations: ['realm.reports'] }],
  };
  const responses = [
    [
      realmAdvice,
      { ...boardAdvice, viewerActions: [{ action: 'moderation:read_reports', operations: 'board.reports' }] },
    ],
    [realmAdvice, realmAdvice],
  ];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      expect(request.headers.get('authorization')).toBe('Bearer current-viewer');
      expect(await request.json()).toEqual({ resources: [boardAdvice, { type: 'community.realm', id: realm.id }] });
      return Response.json({ resources: responses.shift() });
    }) as typeof fetch,
  });
  expect(await readReportQueueTargets(client, 'Bearer current-viewer', [board, realm])).toEqual([realm]);
  expect(await readReportQueueTargets(client, 'Bearer current-viewer', [board, realm])).toEqual([]);
});

test('the report page retains publication context and native continuation when its authorized page has no rows', () => {
  const markup = renderToStaticMarkup(
    createElement(ModerationReportsView, {
      boardId: id(1),
      threadId: id(2),
      postId: id(3),
      reports: [],
      targets: [],
      revisions: [],
      next: 'sealed+native/cursor==',
    }),
  );
  expect(markup).toContain('Back to community');
  expect(markup).toContain(`/realms/${id(1)}`);
  expect(markup).toContain('Reports for this post');
  expect(markup).toContain(`&amp;place=${id(1)}&amp;thread=${id(2)}&amp;post=${id(3)}&amp;tab=appeals`);
  expect(markup).toContain('There may be more reports on the next page.');
  expect(markup).toContain('aria-label="Next · Page 2 · Reports"');
  expect(markup).not.toContain('sealed+native/cursor==');
  expect(markup).not.toContain('<textarea');
});

test('simultaneous default report readers keep private viewers, credentials and continuations isolated', async () => {
  const received: Request[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const transport = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      received.push(request);
      if (!new URL(request.url).pathname.endsWith('/reports')) throw new Error('Unexpected evidence read');
      if (request.headers.get('authorization') === 'Bearer first') {
        await gate;
        if (new URL(request.url).searchParams.get('cursor') === 'first-private-continuation')
          return Response.json({ reports: [report(1, { kind: 'post', id: id(50) })], next: 'after-first-row' });
        return Response.json({ reports: [], next: 'first-private-continuation' });
      }
      return Response.json({ code: 'not_found' }, { status: 404 });
    },
    { preconnect() {} },
  );
  const input = workbenchSearch({ place: id(1), targetKind: 'post', order: 'oldest' });
  const firstRead = readWorkbenchPage(
    createKernelClient('https://kernel.test', { fetch: transport }),
    input,
    'Bearer first',
    { subject: id(900), csrfFingerprint: 'first' },
  );
  const second = await readWorkbenchPage(
    createKernelClient('https://kernel.test', { fetch: transport }),
    input,
    'Bearer second',
    { subject: id(901), csrfFingerprint: 'second' },
  );
  expect(second.state).toBe('denied');
  expect(second.readerOrigin?.subject).toBe(id(901));
  expect(second.next).toBeNull();
  release();
  const first = await firstRead;
  expect(first.state).toBe('ready');
  expect(first.readerOrigin?.subject).toBe(id(900));
  expect(first.next).toBe('after-first-row');
  expect(first.cases.map((item) => item.id)).toEqual([id(1)]);
  expect(first.search).toEqual(input);
  expect(second.next).toBeNull();
  expect(received.map((request) => request.headers.get('authorization'))).toEqual([
    'Bearer first',
    'Bearer second',
    'Bearer first',
  ]);
  expect(received.every((request) => request.cache === 'no-store')).toBe(true);
});

test('takedown pins the current opening revision and preserves the native conflict', async () => {
  const { sendModerationReportAction } = await import('../src/moderation/actions');
  const { reviewedModerationRevision } = await import('../src/moderation/target-content');
  const threadId = id(60);
  const current = {
    key: `thread:${threadId}`,
    kind: 'thread' as const,
    value: {
      id: threadId,
      availability: 'available',
      firstPost: { id: id(61), threadId, revisionId: id(62), availability: 'available', body: 'The current opening' },
    },
  };
  const expectedRevisionId = reviewedModerationRevision(current);
  expect(expectedRevisionId).toBe(id(62));
  expect(
    reviewedModerationRevision({
      ...current,
      value: { ...current.value, firstPost: { ...current.value.firstPost, threadId: id(65) } },
    }),
  ).toBeNull();

  const client = createKernelClient('https://kernel.test', {
    fetch: Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        expect(new URL(request.url).pathname).toBe(`/v1/threads/${threadId}:takeDown`);
        expect(await request.json()).toEqual({ reason: 'Policy reason', expectedRevisionId });
        return Response.json({ code: 'precondition_failed' }, { status: 412 });
      },
      { preconnect() {} },
    ),
  });
  expect(
    await sendModerationReportAction(
      client,
      {
        action: 'take-down',
        reportId: id(63),
        targetKind: 'thread',
        targetId: threadId,
        reason: 'Policy reason',
        expectedRevisionId: expectedRevisionId!,
        idempotencyKey: crypto.randomUUID(),
      },
      'Bearer moderator',
    ),
  ).toEqual({ ok: false, state: 'conflict' });
});

test('Bulk dismissal retries uncertain items within the original viewer and page', async () => {
  const { createWorkbenchSelection } = await import('../src/moderation/workbench-selection');
  const { sendModerationReportAction } = await import('../src/moderation/actions');
  const reports = [1, 2, 3, 4, 5].map((n) => report(n, { kind: 'post', id: id(50) }, n === 5 ? 'dismissed' : null));
  const commands: { path: string; body: string; key: string | null; authorization: string | null }[] = [];
  let refuse = false;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      if (request.method === 'GET' && path === `/v1/publication-places/${id(1)}/reports`)
        return Response.json({ reports, next: 'bounded-next' });
      commands.push({
        path,
        body: await request.text(),
        key: request.headers.get('idempotency-key'),
        authorization: request.headers.get('authorization'),
      });
      if (refuse) return Response.json({ code: 'forbidden' }, { status: 403 });
      if (commands.length === 2) throw new TypeError('Failed to fetch');
      return Response.json({});
    },
  });
  const search = workbenchSearch({ place: id(1) });
  const load = async () => {
    const page = await readWorkbenchPage(client, search, 'Bearer moderator', {
      subject: id(900),
      csrfFingerprint: 'original',
    });
    expect(page.state).toBe('ready');
    return createWorkbenchSelection(page.reports, search, () => true);
  };
  const send = (input: Parameters<typeof sendModerationReportAction>[1]) =>
    sendModerationReportAction(client, input, 'Bearer moderator');
  const refresh = mock(async () => {
    throw new Error('Refresh failed');
  });
  const selection = await load();
  for (const n of [4, 1, 3, 5]) selection.toggle(id(n));
  selection.review();
  await selection.confirm(send, refresh);
  expect(commands.map(({ path }) => path)).toEqual([`/v1/reports/${id(1)}:dismiss`, `/v1/reports/${id(3)}:dismiss`]);
  expect(selection.getSnapshot().items.map((item) => item.state)).toEqual(['dismissed', 'uncertain', 'unattempted']);
  expect(refresh).not.toHaveBeenCalled();
  expect(commands[0]!.key).not.toBe(commands[1]!.key);
  const replacement = mock(async () => ({ ok: true as const }));
  await selection.retry(id(3), replacement, refresh);
  expect(replacement).not.toHaveBeenCalled();
  expect(commands).toHaveLength(3);
  expect(commands[2]).toEqual(commands[1]);
  expect(commands[2]).toMatchObject({ body: '{}', authorization: 'Bearer moderator' });
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(selection.getSnapshot()).toMatchObject({ hideCards: true, stale: true });
  expect(selection.getSnapshot().items.map((item) => item.state)).toEqual(['dismissed', 'dismissed', 'unattempted']);

  refuse = true;
  const denied = await load();
  denied.selectLoaded();
  denied.review();
  await denied.confirm(send);
  expect(denied.getSnapshot().items[0]?.state).toBe('forbidden');
  await denied.retry(id(1), send);
  expect(commands).toHaveLength(4);
  refuse = false;
  const fresh = await load();
  fresh.toggle(id(1));
  fresh.review();
  await fresh.confirm(send);
  expect(commands).toHaveLength(5);
  expect(commands[4]!.key).not.toBe(commands[3]!.key);
});
