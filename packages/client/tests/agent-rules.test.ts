import { expect, test } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { emptyReadingPlan } from '@rezics/operations/reading-choice';
import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import { AgentError, previewRule, rezicsAgent, type RezicsAgentOptions, type RuleSelection } from '@rezics/client/agent';
import { json } from './recording-client.ts';
import { agentAccount } from './agent-token.ts';

const origin = 'https://kernel.test';
const accountId = crypto.randomUUID();
const collectionId = crypto.randomUUID();
const subjectId = crypto.randomUUID();
const completed = crypto.randomUUID();
const seriesId = crypto.randomUUID();
const book = 'schema:Book';

function host(serve: (request: Request) => Response, options: RezicsAgentOptions = {}) {
  return rezicsAgent({
    origin,
    ...agentAccount(options.accountId ?? accountId),
    topics: ['rules'],
    ...options,
    fetch: (async (input, init) => serve(new Request(input, init))) as typeof fetch,
  });
}

function cursorProblem(code: 'invalid_cursor' | 'stale_cursor' | 'conflict') {
  return json(PROBLEMS[code].status, {
    ...PROBLEMS[code],
    type: PROBLEM_TYPE_BASE + code,
    code,
    effect_status: 'not_applicable',
    request_id: crypto.randomUUID(),
  });
}

function identity(id: string, title: string) {
  return json(200, {
    subject: {
      id,
      type: book,
      context: PAGE_GLOBAL_CONTEXT,
      labels: { en: title },
      statements: {},
      resolution: {},
      relationCounts: {},
    },
  });
}

function membership(position: number) {
  return {
    id: crypto.randomUUID(),
    property: { id: 'wdt:P179', data_type: 'wikibase-item' },
    rank: 'normal',
    value: { type: 'value', content: seriesId },
    qualifiers: [
      { property: { id: 'schema:position', data_type: 'string' }, value: { type: 'value', content: String(position) } },
    ],
  };
}

const rule = { version: 1, kind: 'read_next', name: 'Sequel', language: 'en', plan: emptyReadingPlan() } as const;

function reader() {
  const revision = 101;
  const state = { revision, present: false, started: false, missingProof: false };
  const posts: Request[] = [];
  const reference = membership(3);
  const assertion = membership(4);
  const link = {
    property: 'wdt:P179',
    statement: assertion.id,
    assertion,
    subject: subjectId,
    type: book,
    summary: { id: subjectId, type: book },
  };
  const serve = (request: Request) => {
    const { pathname, searchParams } = new URL(request.url);
    const exact = searchParams.get('subjectId');
    if (request.method === 'POST') {
      posts.push(request);
      state.revision++;
      state.present = true;
      return json(503, { detail: 'The append reply was lost' });
    }
    if (pathname === '/v1/collections') {
      const target = searchParams.get('readNextSubjectId');
      return json(200, {
        readNext: true,
        ownerManagement: 'owner',
        ownerAccountId: accountId,
        next: null,
        collections: !state.revision
          ? []
          : [
              {
                id: collectionId,
                curatorAccountId: accountId,
                membershipKind: 'curated',
                visibility: 'private',
                revision: state.revision,
              },
            ],
        ...(target && !state.missingProof && { readNextMembership: { subjectId: target, present: state.present } }),
      });
    }
    if (pathname.endsWith('/libraryRecords')) {
      const records = exact
        ? state.started
          ? [{ subjectId, subject: { id: subjectId }, revision: 1, state: 'paused' }]
          : []
        : [{ subjectId: completed, state: 'completed', subject: { id: completed, type: book } }];
      return json(200, { records, next: null });
    }
    if (pathname.endsWith('/progressSessionDiscovery'))
      return json(200, { viewerState: 'signed_in', progressSessions: [], next: null });
    if (pathname.endsWith('/copies')) return json(200, { copies: [], next: null });
    if (pathname.endsWith('/readingSignals')) return json(404, {});
    if (pathname.endsWith('/relations'))
      return json(200, {
        freshness: { caught_up: true },
        next: null,
        relations: [{ target: seriesId, summary: { id: seriesId, type: 'schema:BookSeries' }, statement: reference }],
      });
    if (pathname.endsWith('/links'))
      return json(200, { links: [link, link], freshness: { caught_up: true }, next: null });
    return pathname.endsWith(completed) ? identity(completed, 'Estuary') : identity(subjectId, 'Harbour');
  };
  return { serve, state, posts };
}

test('new finishes pin one completion across sparse series pages, approval and the next visit', async () => {
  const { serve, posts } = reader();
  const live = { ...rule, mode: 'new' } as const;
  const recorded = { kind: 'session', subjectId: completed, subjectType: book, position: '9007199254740993' };
  let replay = recorded;
  const positions: (string | null)[] = [];
  const otherReads: URL[] = [];
  const transport = (request: Request) => {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;
    if (pathname === '/v1/libraryCompletions') {
      const cursor = searchParams.get('checkpoint');
      positions.push(cursor);
      if (searchParams.get('limit') !== '1') return json(400, {});
      const quiet = { completions: [], unavailable: 0, end: true };
      if (!cursor) return json(200, { ...quiet, checkpoint: 'start', replay: 'baseline' });
      if (cursor === 'start')
        return json(200, { completions: [], unavailable: 1, end: false, checkpoint: 'visible', replay: 'hidden' });
      if (cursor === 'next') return json(200, { ...quiet, checkpoint: 'next', replay: 'idle' });
      if (cursor !== 'visible' && cursor !== 'pinned') return json(400, {});
      return json(200, {
        ...quiet,
        completions: [cursor === 'pinned' ? replay : recorded],
        checkpoint: 'next',
        replay: 'pinned',
      });
    }
    otherReads.push(url);
    if (pathname.endsWith('/links') && !searchParams.has('cursor'))
      return json(200, { links: [], freshness: { caught_up: true }, next: 'ties' });
    return serve(request);
  };
  const read = (checkpoint?: Parameters<typeof previewRule>[1]['checkpoint']) =>
    previewRule(host(transport), { rule: live, ...(checkpoint && { checkpoint }) });
  const baseline = await read();
  expect(baseline).toMatchObject({ state: 'baseline', end: true, effects: [] });
  const hidden = await read(baseline.checkpoint!);
  expect(hidden).toMatchObject({ unavailable: 1, end: false, effects: [] });
  expect(otherReads).toHaveLength(0);
  const sparse = await read(hidden.checkpoint!);
  expect(sparse).toMatchObject({
    end: false,
    effects: [],
    request: { checkpoint: { position: { replay: 'pinned' } } },
    checkpoint: { position: { replay: 'pinned' } },
  });
  const page = await read(sparse.checkpoint!);
  if (page.kind !== 'read_next') throw new Error('Missing completion');
  expect(page.end).toBe(true);
  expect(page.effects).toEqual([
    expect.objectContaining({
      completedSubjectId: completed,
      completion: { kind: 'session', position: recorded.position },
      subjectId,
    }),
  ]);
  const selection = {
    origin,
    accountId,
    request: page.request,
    key: crypto.randomUUID(),
    effect: page.effects[0]!,
    expiresAt: Date.now() + 60_000,
  };
  const writer = (ruleSelection: RuleSelection) => host(transport, { access: 'draft', ruleSelection });
  expect(() => writer({ ...selection, request: { rule: live } })).toThrow('host-selected');
  // Even the same Subject and sequel under another completion must not satisfy this approval.
  replay = { ...recorded, position: '9007199254740994' };
  await expect(writer(selection).call('rule_apply', {})).rejects.toThrow('supporting evidence');
  expect(posts).toHaveLength(0);
  replay = recorded;
  await expect(writer(selection).call('rule_apply', {})).rejects.toThrow('reconciliation');
  const reopened = await previewRule(host(transport), selection.request);
  expect(reopened).toMatchObject({ alreadyQueued: [subjectId], effects: [], checkpoint: page.checkpoint, end: true });
  expect(await read(reopened.checkpoint!)).toMatchObject({ state: 'unchanged', effects: [], end: true });
  expect(positions).toEqual([null, 'start', 'visible', 'pinned', 'pinned', 'pinned', 'pinned', 'next']);
  expect(otherReads.some((url) => url.searchParams.get('state') === 'completed')).toBe(false);
  expect(posts).toHaveLength(1);
});

test('a withdrawn finish leaves an empty interval and a lost page preserves the last completed boundary', async () => {
  const live = { ...rule, mode: 'new' } as const;
  const empty = { completions: [], unavailable: 0, end: true };
  const initial = await previewRule(host(() => json(200, { ...empty, checkpoint: 'start', replay: 'initial' })), {
    rule: live,
  });
  const withdrawn = await previewRule(
    host(() => json(200, { ...empty, checkpoint: 'advanced', replay: 'withdrawn' })),
    { rule: live, checkpoint: initial.checkpoint! },
  );
  expect(withdrawn).toMatchObject({ state: 'empty', end: true, effects: [], unavailable: 0 });
  const completed = { rule: live, checkpoint: withdrawn.checkpoint! };
  const hidden = await previewRule(
    host(() => json(200, { completions: [], unavailable: 1, end: false, checkpoint: 'more', replay: 'hidden' })),
    completed,
  );
  if (hidden.kind !== 'read_next') throw new Error('Missing queue preview');
  expect(hidden).toMatchObject({ state: 'unavailable', end: false, effects: [] });
  const pending = { rule: live, checkpoint: hidden.checkpoint! };
  for (const [input, code, next] of [
    [completed, 'invalid_cursor', 'rebaseline'],
    [pending, 'stale_cursor', 'restart_selection'],
    [hidden.request, 'conflict', 'restart_selection'],
    [pending, 'conflict', 'retry_same_request'],
  ] as const) {
    const failure = await previewRule(host(() => cursorProblem(code)), input).catch((error: unknown) => error);
    if (!(failure instanceof AgentError)) throw new Error('Expected a recoverable failure');
    expect(failure.toJSON().next).toBe(next);
  }
});

test('a repeated sequel needs a current host selection and a lost append is reconciled without another placement', async () => {
  const { serve, state, posts } = reader();
  const preview = host(serve, { access: 'draft' });
  await expect(preview.call('rule_apply', { confirmed: true })).rejects.toThrow('disabled');
  await expect(preview.call('rule_preview', { rule: { ...rule, script: 'custom' } })).rejects.toThrow(
    'Invalid arguments',
  );
  const page = await previewRule(preview, { rule });
  if (page.kind !== 'read_next') throw new Error('Missing queue preview');
  expect(page.effects).toHaveLength(1);
  expect(page.effects[0]).toMatchObject({
    completedSubjectId: completed,
    subjectId,
    seriesId,
    position: 4,
    revision: 101,
  });
  const key = crypto.randomUUID();
  const selected: RuleSelection = {
    origin,
    accountId,
    request: page.request,
    key,
    effect: page.effects[0]!,
    expiresAt: Date.now() + 60_000,
  };
  const writer = () => host(serve, { access: 'draft', ruleSelection: selected });
  expect(() => host(serve, { ruleSelection: selected, accountId: crypto.randomUUID() })).toThrow('host-selected');
  expect(() => host(serve, { ruleSelection: { ...selected, sessionId: crypto.randomUUID() } })).toThrow(
    'host-selected',
  );
  await expect(writer().call('rule_apply', { subjectId })).rejects.toThrow('Invalid arguments');
  state.started = true;
  await expect(writer().call('rule_apply', {})).rejects.toThrow('supporting evidence');
  state.started = false;
  state.revision++;
  await expect(writer().call('rule_apply', {})).rejects.toThrow('supporting evidence');
  state.revision--;
  state.missingProof = true;
  await expect(writer().call('rule_apply', {})).rejects.toThrow('exact book');
  state.missingProof = false;
  expect(posts).toHaveLength(0);
  await expect(writer().call('rule_apply', {})).rejects.toThrow('reconciliation');
  expect(await writer().call('rule_apply', {})).toMatchObject({ state: 'already_present', current: { subjectId } });
  expect(await previewRule(preview, { rule })).toMatchObject({ alreadyQueued: [subjectId], effects: [] });
  expect(posts).toHaveLength(1);
  const post = posts[0]!;
  expect(new URL(post.url).pathname).toBe('/v1/collections/' + collectionId + '/members');
  expect(post.headers.get('if-match')).toBe('"101"');
  expect(post.headers.get('idempotency-key')).toBe(JSON.stringify(key));
  expect(await post.json()).toEqual({ target: { family: 'subject', id: subjectId }, expectedVisibility: 'private' });
});

test('an interrupted first append replays creation at the original key before using revision one', async () => {
  const { serve, state } = reader();
  state.revision = 0;
  const requests: Request[] = [];
  const transport = (request: Request) => {
    if (request.method !== 'POST') return serve(request);
    requests.push(request);
    if (new URL(request.url).pathname === '/v1/collections') {
      state.revision = 1;
      if (requests.length === 1) return json(503, {});
      return json(201, {
        collection: {
          id: collectionId,
          curatorAccountId: accountId,
          visibility: 'private',
          membershipKind: 'curated',
          revision: 1,
        },
      });
    }
    state.revision = 2;
    state.present = true;
    return json(201, { member: { id: crypto.randomUUID(), subjectId } }, { 'Library-Collection-Revision': '2' });
  };
  const page = await previewRule(host(transport), { rule });
  if (page.kind !== 'read_next') throw new Error('Missing initial preview');
  expect(page.effects[0]).toMatchObject({ revision: 0, collectionId: null });
  const key = crypto.randomUUID();
  const selection = {
    origin,
    accountId,
    request: page.request,
    key,
    effect: page.effects[0]!,
    expiresAt: Date.now() + 60_000,
  };
  const apply = () => host(transport, { access: 'draft', ruleSelection: selection }).call('rule_apply', {});
  await expect(apply()).rejects.toThrow('reconciliation');
  expect(await apply()).toMatchObject({ state: 'confirmed', receipt: { collectionId, revision: 2 } });
  expect(requests.map((req) => new URL(req.url).pathname)).toEqual([
    '/v1/collections',
    '/v1/collections',
    '/v1/collections/' + collectionId + '/members',
  ]);
  expect(requests.every((req) => req.headers.get('idempotency-key') === JSON.stringify(key))).toBe(true);
  expect(requests[2]!.headers.get('if-match')).toBe('"1"');
});

test('a private shelf revisits an empty page, withholds uncertain matches and fences the reviewed destination', async () => {
  const request = {
    rule: {
      version: 1,
      name: 'Only unread',
      kind: 'curate',
      source: { kind: 'shelf' },
      language: 'en',
      collectionId,
      plan: { ...emptyReadingPlan(), unread: 'require' },
    },
  } as const;
  let revision = 3;
  const uncertain = crypto.randomUUID();
  const sent: Request[] = [];
  const serve = (input: Request) => {
    sent.push(input);
    const { pathname, searchParams } = new URL(input.url);
    if (pathname.endsWith(collectionId))
      return json(200, {
        collection: {
          id: collectionId,
          curatorAccountId: accountId,
          title: 'My list',
          revision,
          membershipKind: 'curated',
          visibility: 'private',
        },
      });
    if (pathname.endsWith('/libraryRecords')) {
      if (searchParams.get('cursor') !== 'page/+2') return json(200, { records: [], next: 'page/+2' });
      const records = [uncertain, subjectId].map((id) => ({ subjectId: id, subject: { id, type: book }, state: null }));
      return json(200, { records, next: null });
    }
    if (pathname.endsWith('/progressSessionDiscovery'))
      return searchParams.get('subjectId') === uncertain
        ? json(403, {})
        : json(200, { viewerState: 'signed_in', progressSessions: [], next: null });
    if (pathname.endsWith('/copies')) return json(200, { copies: [], next: null });
    if (pathname.endsWith('/readingSignals')) return json(404, {});
    return identity(pathname.split('/').at(-1)!, 'Same title');
  };
  const first = await previewRule(host(serve), request);
  expect(first).toMatchObject({ end: false, proposal: null });
  const resumed = { ...request, checkpoint: first.checkpoint! };
  await expect(previewRule(host(serve, { accountId: crypto.randomUUID() }), resumed)).rejects.toThrow('edited rule');
  await expect(
    previewRule(host(serve), { ...resumed, rule: { ...request.rule, plan: emptyReadingPlan() } }),
  ).rejects.toThrow('edited rule');
  expect(sent).toHaveLength(2);
  expect(await previewRule(host(serve), resumed)).toMatchObject({
    end: true,
    uncertain: [{ book: { subjectId: uncertain } }],
    proposal: { action: 'add_to_collection', collectionId, selection: { kind: 'explicit', targets: [{ subjectId }] } },
  });
  revision++;
  await expect(previewRule(host(serve), resumed)).rejects.toThrow('destination');
  expect(sent.every((request) => request.method === 'GET')).toBe(true);
});

function following() {
  const input = {
    rule: { version: 1, name: 'Tides', kind: 'following', language: 'en', filters: { anyOf: ['tide'] } },
  } satisfies Parameters<typeof previewRule>[1];
  const occurredAt = '2026-12-01T00:00:00Z';
  const activity = (id: string, title: string) => ({
    id,
    occurredAt,
    source: 'following',
    key: { kind: 'thread', id },
    summary: { id, title },
    destination: { kind: 'thread', id, title },
  });
  const old = activity('previous', 'Unrelated');
  const newer = activity('newest', 'Unrelated');
  const allowed = activity('second', 'Tide table');
  const feed = (items: unknown[], next: string | null = null, following = 'ready') =>
    json(200, {
      feedItems: items,
      next,
      asOf: occurredAt,
      sources: { discovery: 'not_requested', following, continue: 'not_requested' },
    });
  return { input, feed, old, newer, allowed };
}

test('Following replays a failed pass from the previous visit, including an empty or unfinished baseline', async () => {
  const { input, feed, old, newer, allowed } = following();
  for (const prior of [[old], [], undefined]) {
    const saved = prior ? (await previewRule(host(() => feed(prior)), input)).checkpoint : null;
    const page = await previewRule(host(() => feed(prior ? [newer] : [], 'lost')), {
      ...input,
      ...(saved && { checkpoint: saved }),
    });
    const resumed = { ...input, checkpoint: page.checkpoint! };
    const reason = prior?.length ? 'stale_cursor' : 'invalid_cursor';
    const restart = await previewRule(
      host((request) => {
        expect(new URL(request.url).searchParams.get('cursor')).toBe('lost');
        return cursorProblem(reason);
      }),
      resumed,
    );
    expect(restart).toMatchObject({ state: 'restart', reason, items: [], end: false });
    if (saved) expect(restart.checkpoint).toEqual(saved);
    const replay = await previewRule(
      host((request) => {
        expect(new URL(request.url).searchParams.has('cursor')).toBe(false);
        return feed([newer, allowed, ...(prior ?? [])]);
      }),
      { ...input, checkpoint: restart.checkpoint! },
    );
    expect(replay).toMatchObject({
      end: true,
      state: prior ? 'activity' : 'baseline',
      items: prior ? [{ id: allowed.id }] : [],
    });
  }
});

test('Following keeps the unfiltered head across sparse pages, equal timestamps, lost access and a missing boundary', async () => {
  const { input, feed, old, newer, allowed } = following();
  const first = await previewRule(
    host(() => feed([old])),
    input,
  );
  expect(first).toMatchObject({ state: 'baseline', items: [], end: true });
  const visit = { ...input, checkpoint: first.checkpoint! };
  const page = await previewRule(
    host(() => feed([newer], 'more')),
    visit,
  );
  expect(page).toMatchObject({ items: [], end: false });
  const next = { ...input, checkpoint: page.checkpoint! };
  await expect(
    previewRule(
      host(() => feed([], null, 'unavailable')),
      next,
    ),
  ).rejects.toThrow('Following is unavailable');
  const last = await previewRule(
    host((request) => (new URL(request.url).searchParams.get('cursor') === 'more' ? feed([allowed, old]) : feed([]))),
    next,
  );
  expect(last).toMatchObject({ items: [{ id: 'second' }], end: true });
  const again = { ...input, checkpoint: last.checkpoint! };
  expect(
    await previewRule(
      host(() => feed([newer, allowed])),
      again,
    ),
  ).toMatchObject({ items: [], end: true });
  expect(
    await previewRule(
      host(() => feed([allowed])),
      again,
    ),
  ).toMatchObject({ state: 'review', checkpoint: null });
});

test('list monitors advance through moves and retain both a restoration and transfer without returning private notes', async () => {
  const input = {
    rule: { version: 1, name: 'New entries', kind: 'collection_additions', collectionId, currentTitles: 'private' },
  } as const;
  const occurrenceId = crypto.randomUUID();
  const transferred = crypto.randomUUID();
  const target = Bun.randomUUIDv7();
  const history = (operations: string[]) => {
    const throughChangeNo = String(operations.length);
    const changes = operations
      .map((operation, index) => ({
        operation,
        changeNo: String(index + 1),
        memberRevision: String(index + 1),
        occurrenceId: operation === 'transferred_in' ? transferred : occurrenceId,
        recordedAt: '2026-12-02T00:00:00.000Z',
        after: { note: 'A private note' },
      }))
      .reverse();
    return json(200, {
      collectionId,
      changes,
      next: null,
      basis: { throughChangeNo, hadUnknownPrehistory: false, hadPrunedGaps: false },
      coverage: {
        retainedChanges: changes.length,
        latestRecordedChangeNo: throughChangeNo,
        firstRetainedChangeNo: '1',
        hasPrunedGaps: false,
        historyBeforeTracking: 'collection_created_after_installation',
      },
    });
  };
  const baseline = await previewRule(
    host(() => history(['added'])),
    input,
  );
  expect(baseline).toMatchObject({ state: 'baseline', end: true, items: [] });
  const moved = await previewRule(
    host(() => history(['added', 'moved'])),
    { ...input, checkpoint: baseline.checkpoint! },
  );
  expect(moved).toMatchObject({ end: true, items: [], filtered: 1 });
  const page = await previewRule(
    host((request) => {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname.endsWith('/structure-history'))
        return history(['added', 'moved', 'deleted', 'restored', 'transferred_in']);
      if (!pathname.endsWith(occurrenceId) || searchParams.get('ownerManagement') !== 'true') return json(404, {});
      return json(200, {
        collection: { id: collectionId },
        member: {
          id: occurrenceId,
          target: { family: 'subject', id: target },
          subjectId: target,
          subject: { id: target, label: { value: 'Estuary', language: 'en' } },
          note: 'A private note',
        },
      });
    }),
    {
      ...input,
      checkpoint: moved.checkpoint!,
    },
  );
  if (page.kind !== 'collection_additions') throw new Error('Missing list results');
  expect(page.filtered).toBe(1);
  expect(page.items.map((item) => item.changeNo).sort()).toEqual(['4', '5']);
  expect(page.items.find((item) => item.occurrenceId === occurrenceId)?.current?.title).toBe('Estuary');
  expect(page.items.find((item) => item.occurrenceId === transferred)?.current).toBeNull();
  expect(JSON.stringify(page)).not.toContain('A private note');
});
