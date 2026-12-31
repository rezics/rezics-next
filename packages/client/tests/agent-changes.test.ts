import { expect, test } from 'bun:test';
import { personalAgentAllows } from '@rezics/auth-contract';
import { checkChanges, rezicsAgent } from '../src/agent/index.ts';
import { agentAccount } from './agent-token.ts';

const uuid = () => crypto.randomUUID();
const options = { origin: 'https://kernel.test', ...agentAccount(), topics: ['changes'] as const };
const collection = { kind: 'collection' as const, collectionId: uuid() };
const occurrenceId = uuid();

function transport(...replies: unknown[]) {
  const sent: Request[] = [];
  const fetch = (async (input, init) => {
    sent.push(new Request(input, init));
    const reply = replies.shift();
    return reply instanceof Response ? reply : Response.json(reply);
  }) as typeof globalThis.fetch;
  const agent = () => rezicsAgent({ ...options, fetch });
  const query = (index: number) => Object.fromEntries(new URL(sent[index]!.url).searchParams);
  return { sent, fetch, agent, query };
}

function delta(changeNo: bigint, operation = 'added') {
  return {
    changeNo: String(changeNo),
    operation,
    occurrenceId,
    memberRevision: String(changeNo),
    recordedAt: '2026-01-01T00:00:00Z',
    before: { note: 'private contents' },
  };
}

function page(through: bigint, changes: ReturnType<typeof delta>[], retained: number, latest = through) {
  return {
    collectionId: collection.collectionId,
    changes,
    next: changes.length < retained ? 'short-lived' : null,
    coverage: { latestRecordedChangeNo: latest ? String(latest) : null, retainedChanges: retained },
    basis: { throughChangeNo: String(through), hadUnknownPrehistory: false },
  };
}

test('a saved position neither changes authority nor survives a change of viewer, host or scope', async () => {
  const { sent, agent, fetch } = transport(
    page(0n, [], 0),
    Response.json({ detail: 'private contents' }, { status: 403 }),
    page(1n, [delta(1n)], 1),
  );
  const scope = collection;
  for (const config of [
    { origin: options.origin, accountId: options.accountId, token: options.token },
    { origin: options.origin, topics: options.topics },
  ])
    await expect(checkChanges(rezicsAgent({ ...config, fetch }), { scope })).rejects.toThrow('disabled');
  const baseline = await checkChanges(agent(), { scope });
  expect(baseline).toMatchObject({ scope, state: 'baseline', items: [], end: true });
  const { checkpoint } = baseline;
  for (const other of [agentAccount(), { origin: 'https://other.test' }])
    await expect(checkChanges(rezicsAgent({ ...options, ...other, fetch }), { scope, checkpoint })).rejects.toThrow(
      'checkpoint',
    );
  await expect(checkChanges(agent(), { scope: { ...scope, collectionId: uuid() }, checkpoint })).rejects.toThrow(
    'checkpoint',
  );
  await expect(checkChanges(agent(), { scope, checkpoint: checkpoint.slice(1) })).rejects.toThrow('checkpoint');
  expect(sent).toHaveLength(1);
  await expect(checkChanges(agent(), { scope, checkpoint })).rejects.toThrow('403');
  const resumed = await checkChanges(agent(), { scope, checkpoint });
  expect(resumed).toMatchObject({ state: 'changed', end: true, items: [{ operation: 'added', changeNo: '1' }] });
  expect(JSON.stringify(resumed)).not.toContain('private contents');
  expect(sent).toHaveLength(3);
});

test('Collection resumes by exact decimal key within the old window and leaves later additions for the next run', async () => {
  const base = 9007199254740993n;
  const top = base + 21n;
  const scope = collection;
  const { agent, query } = transport(
    page(base, [delta(base)], 1000),
    page(top, Array.from({ length: 20 }, (_, i) => delta(top - BigInt(i))), 1000),
    page(top, [delta(base + 1n, 'transferred_out'), delta(base)], 1000, top + 1n),
    page(top + 1n, [delta(top + 1n)], 1000),
    page(top + 4n, [delta(top + 4n), delta(top + 2n, 'deleted')], 999),
  );
  const baseline = await checkChanges(agent(), { scope });
  const first = await checkChanges(agent(), { scope, checkpoint: baseline.checkpoint });
  expect(first.items).toHaveLength(20);
  expect(first.end).toBe(false);
  const last = await checkChanges(agent(), { scope, checkpoint: first.checkpoint });
  expect(query(2)).toEqual({ limit: '20', throughChangeNo: String(top), beforeChangeNo: String(base + 2n) });
  expect(last).toMatchObject({ end: true, items: [{ operation: 'transferred_out', occurrenceId }] });
  expect(last.items).toHaveLength(1);
  const newer = await checkChanges(agent(), { scope, checkpoint: last.checkpoint });
  expect(newer.items).toMatchObject([{ operation: 'added', changeNo: String(top + 1n) }]);
  const pruned = await checkChanges(agent(), { scope, checkpoint: newer.checkpoint });
  expect(pruned).toMatchObject({ state: 'review', coverage: 'head', reason: 'history_gap', items: [], end: true });
});

test('progress seeks past old intents, pins the head and flags a completion without a recorded intent', async () => {
  const sessionId = uuid();
  const scope = { kind: 'progress' as const, sessionId };
  const session = (revision: number) => ({
    progressSession: { id: sessionId, revision, state: revision === 2022 ? 'completed' : 'active' },
  });
  const row = (revision: number) => ({ id: sessionId + ':' + revision, revision, intent: { add: ['u'], remove: ['v'] } });
  const { agent, query } = transport(
    session(2000),
    session(2021),
    { changes: Array.from({ length: 20 }, (_, i) => row(2001 + i)), next: 'more' },
    session(2022),
    { changes: [row(2021)], next: null },
    session(2022),
    { changes: [], next: null },
    session(2022),
  );
  const start = await checkChanges(agent(), { scope });
  const first = await checkChanges(agent(), { scope, checkpoint: start.checkpoint });
  expect(query(2)).toEqual({ afterRevision: '2000', limit: '20' });
  expect(first.end).toBe(false);
  const second = await checkChanges(agent(), { scope, checkpoint: first.checkpoint });
  expect(query(4)).toEqual({ afterRevision: '2020', limit: '1' });
  expect(second).toMatchObject({ end: true, items: [{ operation: 'units', revision: 2021, added: 1, removed: 1 }] });
  const gap = await checkChanges(agent(), { scope, checkpoint: second.checkpoint });
  expect(gap).toMatchObject({
    state: 'review',
    coverage: 'head',
    reason: 'unrecorded_revision',
    progressHead: { revision: 2022, state: 'completed' },
  });
  expect((await checkChanges(agent(), { scope, checkpoint: gap.checkpoint })).state).toBe('unchanged');
});

test('Library retains known transitions across a gap and checks incarnation even at the same revision', async () => {
  const scope = { kind: 'library' as const, subjectId: uuid() };
  const entry = { incarnationId: uuid(), currentRevision: 10, coverage: 'partial', next: null, changes: [] };
  const change = { revision: 12, beforeState: 'plan', afterState: 'reading', beforeProfilePin: {}, afterProfilePin: {} };
  const { agent } = transport(
    entry,
    { ...entry, currentRevision: 12, changes: [change] },
    Response.json({}, { status: 404 }),
    { ...entry, incarnationId: uuid(), currentRevision: 12 },
  );
  const start = await checkChanges(agent(), { scope });
  const gap = await checkChanges(agent(), { scope, checkpoint: start.checkpoint });
  expect(gap).toMatchObject({ state: 'review', reason: 'unrecorded_revision', items: [{ revision: 12 }] });
  const input = { scope, checkpoint: gap.checkpoint };
  await expect(checkChanges(agent(), input)).rejects.toThrow('404');
  expect(await checkChanges(agent(), input)).toMatchObject({ state: 'review', reason: 'entry_identity', items: [] });
});

const descending = (top: number, length: number) => Array.from({ length }, (_, index) => top - index);
const subjectRows = (top: number, count: number, next = 'opaque') => ({
  revisions: descending(top, count).map((revision) => ({ revision, kind: 'record', source: { text: 'private input' } })),
  next,
});
const libraryRows = (numbers: number[]) =>
  numbers.map((revision) => ({ revision, beforeState: 'planned', afterState: 'reading' }));

test('a new Subject reader resumes two accepted ranges after a denial and leaves later edits for the next check', async () => {
  const scope = { kind: 'subject' as const, subjectId: uuid() };
  const floor = 1_000_000;
  const { agent, query, sent } = transport(
    subjectRows(floor, 1),
    subjectRows(floor + 43, 20, 'expired'),
    Response.json({}, { status: 403 }),
    subjectRows(floor + 23, 20, 'another-cursor'),
    subjectRows(floor + 3, 3),
    subjectRows(floor + 44, 20),
  );
  const { checkpoint, subjectHead } = await checkChanges(agent(), { scope });
  expect(subjectHead).toEqual({ through: floor, window: 'baseline' });
  const first = await checkChanges(agent(), { scope, checkpoint });
  expect(first.end).toBe(false);
  expect(first.subjectHead).toEqual({ afterRevision: floor, through: floor + 43, window: 'in_progress' });
  const resume = { scope, checkpoint: first.checkpoint };
  await expect(checkChanges(agent(), resume)).rejects.toThrow('403');
  const middle = await checkChanges(agent(), resume);
  expect(middle.end).toBe(false);
  expect(middle.subjectHead).toEqual(first.subjectHead);
  expect(query(2)).toEqual({ beforeRevision: String(floor + 24), limit: '20' });
  expect(query(3)).toEqual(query(2));
  const last = await checkChanges(agent(), { scope, checkpoint: middle.checkpoint });
  expect(query(4)).toEqual({ beforeRevision: String(floor + 4), limit: '3' });
  expect(last).toMatchObject({
    end: true,
    coverage: 'history',
    subjectHead: { afterRevision: floor, through: floor + 43, window: 'complete' },
  });
  expect([...first.items, ...middle.items, ...last.items]).toEqual(
    descending(floor + 43, 43).map((revision) => ({ kind: 'subject', operation: 'record', revision })),
  );
  const later = await checkChanges(agent(), { scope, checkpoint: last.checkpoint });
  expect(later.subjectHead).toEqual({ afterRevision: floor + 43, through: floor + 44, window: 'complete' });
  expect(later.items).toEqual([{ kind: 'subject', operation: 'record', revision: floor + 44 }]);
  expect(sent).toHaveLength(6);
});

test('a repeated Subject boundary fails closed and a missing revision requires review', async () => {
  const scope = { kind: 'subject' as const, subjectId: uuid() };
  const { agent } = transport(
    subjectRows(10, 1),
    subjectRows(31, 20),
    subjectRows(31, 20, 'another-signature'),
    subjectRows(12, 1),
    subjectRows(10, 1),
  );
  const baseline = await checkChanges(agent(), { scope });
  const from = { scope, checkpoint: baseline.checkpoint };
  const first = await checkChanges(agent(), from);
  expect((await checkChanges(agent(), from)).checkpoint).toBe(first.checkpoint);
  const input = { scope, checkpoint: first.checkpoint };
  await expect(checkChanges(agent(), input)).rejects.toThrow('verified');
  expect(await checkChanges(agent(), input)).toMatchObject({
    state: 'review',
    reason: 'history_gap',
    subjectHead: { afterRevision: 10, through: 31, window: 'gap' },
    coverage: 'head',
    end: true,
    items: [],
  });
});

test('Library resumes inside one incarnation while newer edits arrive and never adopts them as already seen', async () => {
  const scope = { kind: 'library' as const, subjectId: uuid() };
  const incarnationId = uuid();
  const entry = { incarnationId, coverage: 'partial', next: 'expires' };
  const { agent, query } = transport(
    { ...entry, currentRevision: 100, changes: libraryRows([100]) },
    { ...entry, currentRevision: 141, changes: libraryRows(descending(141, 20)) },
    { ...entry, currentRevision: 142, changes: libraryRows(descending(121, 20)) },
    { ...entry, currentRevision: 143, changes: libraryRows([101]) },
    { ...entry, currentRevision: 143, changes: libraryRows([143, 142, 141]) },
  );
  const start = await checkChanges(agent(), { scope });
  const first = await checkChanges(agent(), { scope, checkpoint: start.checkpoint });
  expect(first.end).toBe(false);
  const middle = await checkChanges(agent(), { scope, checkpoint: first.checkpoint });
  expect(query(2)).toEqual({ beforeRevision: '122', incarnationId, limit: '20' });
  expect(middle.end).toBe(false);
  const last = await checkChanges(agent(), { scope, checkpoint: middle.checkpoint });
  expect(query(3)).toEqual({ beforeRevision: '102', incarnationId, limit: '1' });
  expect(last).toMatchObject({ state: 'changed', coverage: 'history', end: true, items: [{ revision: 101 }] });
  const newer = await checkChanges(agent(), { scope, checkpoint: last.checkpoint });
  expect(newer).toMatchObject({ state: 'changed', end: true, items: [{ revision: 143 }, { revision: 142 }] });
  expect(newer.items).toHaveLength(2);
});

test('Library remembers earlier holes across a pause and never claims completion after pruning or replacement', async () => {
  const scope = { kind: 'library' as const, subjectId: uuid() };
  const entry = { incarnationId: uuid(), coverage: 'partial', next: null };
  const { agent, query } = transport(
    { ...entry, currentRevision: 10, changes: libraryRows([10]) },
    { ...entry, currentRevision: 33, changes: libraryRows([33, ...descending(31, 19)]), next: 'expires' },
    { ...entry, currentRevision: 34, changes: libraryRows([12, 11]) },
    { ...entry, currentRevision: 120, changes: [] },
    { ...entry, currentRevision: 32, changes: libraryRows([12, 11]) },
    { ...entry, currentRevision: 33, incarnationId: uuid(), changes: libraryRows([12, 11]) },
  );
  const start = await checkChanges(agent(), { scope });
  const first = await checkChanges(agent(), { scope, checkpoint: start.checkpoint });
  const input = { scope, checkpoint: first.checkpoint };
  const incomplete = { end: true, state: 'review', reason: 'unrecorded_revision', coverage: 'head' };
  expect(await checkChanges(agent(), input)).toMatchObject({
    ...incomplete,
    items: [{ revision: 12 }, { revision: 11 }],
  });
  expect(query(2)).toEqual({ beforeRevision: '13', incarnationId: entry.incarnationId, limit: '2' });
  expect(await checkChanges(agent(), input)).toMatchObject({ ...incomplete, items: [] });
  await expect(checkChanges(agent(), input)).rejects.toThrow('verified');
  expect(await checkChanges(agent(), input)).toMatchObject({ state: 'review', reason: 'entry_identity', items: [] });
});

test('account completions start at a clean boundary and distinguish replay, continuation and a fresh visit', async () => {
  const scope = { kind: 'completions' } as const;
  const empty = { completions: [], unavailable: 0, end: true, checkpoint: 'head', replay: 'initial' };
  const row = { kind: 'session', subjectId: uuid(), subjectType: 'schema:Book', position: '9007199254740993' };
  const hidden = { ...empty, unavailable: 20, end: false, checkpoint: 'more', replay: 'first' };
  const last = { ...empty, completions: [row], checkpoint: 'seen', replay: 'second' };
  const { agent, sent, query } = transport(
    { ...empty, completions: [row] },
    empty,
    hidden,
    hidden,
    last,
    { ...empty, checkpoint: 'seen', replay: 'quiet' },
  );
  await expect(checkChanges(agent(), { scope })).rejects.toThrow();
  const start = await checkChanges(agent(), { scope });
  expect(start).toMatchObject({ state: 'baseline', coverage: 'arrivals', items: [], end: true });
  expect(start.replay).toBeUndefined();
  expect(query(1)).toEqual({ limit: '20' });
  const first = await checkChanges(agent(), { scope, checkpoint: start.checkpoint });
  expect(first).toMatchObject({
    state: 'review',
    reason: 'completion_unavailable',
    unavailable: 20,
    items: [],
    end: false,
  });
  await expect(checkChanges(agent(), { scope: collection, checkpoint: first.replay! })).rejects.toThrow('checkpoint');
  expect(await checkChanges(agent(), { scope, checkpoint: first.replay! })).toEqual(first);
  const second = await checkChanges(agent(), { scope, checkpoint: first.checkpoint });
  expect(second).toMatchObject({ state: 'changed', unavailable: 0, end: true, items: [row] });
  expect(await checkChanges(agent(), { scope, checkpoint: second.checkpoint })).toMatchObject({
    state: 'unchanged',
    end: true,
    items: [],
  });
  expect(sent.every((r) => r.method === 'GET' && new URL(r.url).pathname === '/v1/libraryCompletions')).toBe(true);
  expect(sent.slice(2).map((_, i) => query(i + 2).checkpoint)).toEqual(['head', 'first', 'more', 'seen']);
});

function bookFixture() {
  const routed = () => {
    const id = Bun.randomUUIDv7();
    return id.slice(0, 24) + 'b00c' + id.slice(28);
  };
  const catalogueId = routed();
  const occurrenceId = routed();
  const scope = { kind: 'publication', catalogueId, chapter: { occurrenceId, bodyLanguage: 'fr' } } as const;
  const release = () => ({
    catalogueId,
    kind: 'publication',
    revisionId: routed(),
    sourceRevisionId: routed(),
    title: 'Public opening',
  });
  const target = { catalogueId, documentId: routed(), revisionId: routed(), sha256: 'a'.repeat(64) };
  function point(head: ReturnType<typeof release>, selected = target, selectedLanguage = 'fr') {
    const { title, ...revision } = head;
    return {
      ...revision,
      occurrence: {
        occurrenceId,
        parentId: null,
        position: 2,
        kind: 'chapter',
        availability: 'available',
        title: 'Placement title',
        target: selected,
        selectedLanguage,
      },
    };
  }
  return { scope, routed, release, target, point };
}

test('a spent single request can disclose its published head but cannot authorize another read or survive revocation', async () => {
  const { scope, release } = bookFixture();
  const current = release();
  const scopes = ['agent_progress:read'];
  const sent: Request[] = [];
  function once(revoke = false) {
    let spent = false;
    return rezicsAgent({
      topics: options.topics,
      personalSession: {
        origin: options.origin,
        accountId: options.accountId,
        sessionId: uuid(),
        clientId: 'test',
        scopes,
        expiresAt: Date.now() + 60_000,
        isActive: () => !spent || !revoke,
        allows: (id) => !spent && personalAgentAllows(scopes, id),
        fetch: (async (input, init) => {
          if (spent) throw new Error('The single request was sent.');
          spent = true;
          sent.push(new Request(input, init));
          return Response.json(current);
        }) as typeof fetch,
      },
    });
  }
  const selected = { kind: scope.kind, catalogueId: scope.catalogueId } as const;
  const host = once();
  const baseline = await checkChanges(host, { scope: selected });
  expect(baseline.publicationHead).toEqual({ publicationRevisionId: current.revisionId });
  await expect(checkChanges(host, { scope: selected, checkpoint: baseline.checkpoint })).rejects.toThrow();
  await expect(checkChanges(once(true), { scope: selected })).rejects.toThrow();
  await expect(checkChanges(once(), { scope })).rejects.toThrow();
  expect(sent).toHaveLength(3);
  for (const request of sent) {
    const url = new URL(request.url);
    expect(url.pathname).toBe('/v1/hostedCatalogues/' + scope.catalogueId);
    expect(Object.fromEntries(url.searchParams)).toEqual({ kind: 'publication', includeTitle: '1' });
  }
});

test('the same occurrence can retain, revise or replace its source across publications without proving a new chapter', async () => {
  const { scope, routed, release, target, point } = bookFixture();
  const first = release();
  const before = point(first);
  const start = transport(first, before, first);
  const { checkpoint, publicationHead } = await checkChanges(start.agent(), { scope });
  const { occurrenceId, bodyLanguage } = scope.chapter;
  expect(publicationHead?.source).toEqual({
    catalogueId: scope.catalogueId,
    publicationRevisionId: first.revisionId,
    occurrenceId,
    bodyLanguage,
    targetDocumentId: target.documentId,
    targetRevisionId: target.revisionId,
    targetSha256: target.sha256,
  });
  expect(start.query(1)).toEqual({ kind: 'publication', revisionId: first.revisionId, language: 'fr' });
  for (const [change, next] of [
    ['same_target', target],
    ['revision_changed', { ...target, revisionId: routed() }],
    ['body_changed', { ...target, revisionId: routed(), sha256: 'b'.repeat(64) }],
    ['source_changed', { ...target, documentId: routed(), revisionId: routed() }],
  ] as const) {
    const latest = release();
    const { agent, query, sent } = transport(latest, before, point(latest, next), latest);
    const result = await checkChanges(agent(), {
      checkpoint,
      scope: { ...scope, chapter: { bodyLanguage, occurrenceId } },
    });
    expect(result).toMatchObject({
      state: 'review',
      reason: 'head_changed',
      coverage: 'head',
      end: true,
      items: [
        {
          kind: 'publication',
          operation: 'release_changed',
          priorPublicationRevisionId: first.revisionId,
          publicationRevisionId: latest.revisionId,
          chapter: { change, earlier: publicationHead?.source, current: { targetRevisionId: next.revisionId } },
        },
      ],
    });
    const path = '/v1/hostedCatalogues/' + scope.catalogueId;
    const metadata = path + '/occurrences/' + occurrenceId + '/metadata';
    expect(sent.map((request) => new URL(request.url).pathname)).toEqual([path, metadata, metadata, path]);
    expect(query(1)).toEqual({
      ...start.query(1),
      targetDocumentId: target.documentId,
      targetRevisionId: target.revisionId,
      targetSha256: target.sha256,
    });
    expect(query(2)).toEqual({ kind: 'publication', revisionId: latest.revisionId, language: 'fr' });
    expect(query(3)).toEqual({ kind: 'publication', includeTitle: '1' });
    expect(JSON.stringify(result)).not.toMatch(/"title"|"sourceRevisionId"|"firstPublished"/);
  }
});

test('an unpinned language follows the canonical chapter without promoting the old default to a preference', async () => {
  const { scope, release, point, routed } = bookFixture();
  const first = release();
  const latest = release();
  const selected = { ...scope, chapter: { occurrenceId: scope.chapter.occurrenceId } };
  const earlier = point(first);
  const post = { threadId: routed(), postId: routed(), revisionId: routed(), sha256: 'a'.repeat(64) };
  const before = { ...earlier, occurrence: { ...earlier.occurrence, target: post } };
  const current = point(latest);
  const after = { ...current, occurrence: { ...current.occurrence, target: post, selectedLanguage: 'en' } };
  const { agent, query } = transport(first, before, first, latest, before, after, latest);
  const { checkpoint } = await checkChanges(agent(), { scope: selected });
  const changed = await checkChanges(agent(), { scope: selected, checkpoint });
  expect(query(4)).toEqual({
    kind: 'publication',
    revisionId: first.revisionId,
    targetPostId: post.postId,
    targetRevisionId: post.revisionId,
    targetSha256: post.sha256,
  });
  expect(query(5)).toEqual({ kind: 'publication', revisionId: latest.revisionId });
  expect(changed.items).toMatchObject([{ chapter: { change: 'language_changed', current: { bodyLanguage: 'en' } } }]);
});

test('a private opening, language fallback, withheld pin or changed publication never replaces an accepted chapter', async () => {
  const { scope, release, point, target } = bookFixture();
  const original = release();
  const earlier = point(original);
  const latest = release();
  const current = point(latest);
  const start = transport(original, earlier, original);
  const { checkpoint } = await checkChanges(start.agent(), { scope });
  await expect(
    checkChanges(start.agent(), {
      scope: { ...scope, chapter: { ...scope.chapter, bodyLanguage: 'de' } },
      checkpoint,
    }),
  ).rejects.toThrow('checkpoint');
  expect(start.sent).toHaveLength(3);
  for (const replies of [
    [{ ...latest, title: undefined }],
    [{ ...latest, kind: 'structure' }],
    [original, { ...earlier, occurrence: { ...earlier.occurrence, availability: 'unavailable' } }],
    [latest, Response.json({}, { status: 403 })],
    [latest, earlier, point(latest, target, 'en')],
    [latest, earlier, { ...current, sourceRevisionId: original.sourceRevisionId }],
    [latest, earlier, current, Response.json({}, { status: 404 })],
    [latest, earlier, current, release()],
    [latest, earlier, point(latest, { ...target, sha256: 'b'.repeat(64) }), latest],
  ]) {
    const { agent, sent } = transport(...replies);
    await expect(checkChanges(agent(), { scope, checkpoint })).rejects.toThrow();
    expect(sent).toHaveLength(replies.length);
  }
});

test('Studio uses the authorized current head even when the first revision row is withheld', async () => {
  const scope = { kind: 'manuscript' as const, catalogueId: uuid(), documentId: uuid() };
  const old = { headRevisionId: uuid(), items: [], nextCursor: 'more' };
  const headRevisionId = uuid();
  const { agent, sent } = transport(old, old, { ...old, headRevisionId });
  const baseline = await checkChanges(agent(), { scope });
  const input = { scope, checkpoint: baseline.checkpoint };
  expect(await checkChanges(agent(), input)).toMatchObject({ state: 'unchanged', coverage: 'head' });
  expect(await checkChanges(agent(), input)).toMatchObject({
    state: 'review',
    coverage: 'head',
    items: [{ priorRevisionId: old.headRevisionId, revisionId: headRevisionId }],
  });
  expect(sent.every(({ url }) => new URL(url).pathname.endsWith('/revisions'))).toBe(true);
});

test('Knowledge compares exactly two saved heads and retains local reference changes without copying source data', async () => {
  const documentId = uuid();
  const scope = { kind: 'knowledge' as const, documentId, notebookId: uuid() };
  const head = (headRevisionId: string) => ({ documentId, headRevisionId, revisions: [], next: null });
  const ref = (id: string) => ({ id, role: 'cites', target: { kind: 'subject', subjectId: uuid() } });
  const left = { documentId, revisionId: uuid(), references: [ref('a'), ref('b')], title: 'private title' };
  const right = { documentId, revisionId: uuid(), references: [ref('b'), ref('c')] };
  const { agent, query } = transport(head(left.revisionId), head(right.revisionId), { documentId, left, right });
  const baseline = await checkChanges(agent(), { scope });
  const change = await checkChanges(agent(), { scope, checkpoint: baseline.checkpoint });
  expect(query(2)).toEqual({ leftRevisionId: left.revisionId, rightRevisionId: right.revisionId });
  expect(change).toMatchObject({ state: 'review', items: [{ removed: ['a'], changed: ['b'], added: ['c'] }] });
  expect(JSON.stringify(change)).not.toContain('private title');
});

test('a directed memo link can change at a fixed target version and a withheld target is never a removal', async () => {
  const pair = { sourceMemoId: uuid(), targetMemoId: uuid() };
  const scope = { ...pair, kind: 'memo_reference' as const };
  const targetVersionId = uuid();
  const point = (relationId: string | null) => ({
    reference: { ...pair, sourceVersionId: uuid(), targetVersionId, relationId },
  });
  const { agent, sent } = transport(
    point(null),
    point(uuid()),
    point(uuid()),
    Response.json({}, { status: 404 }),
    point(null),
  );
  let { checkpoint } = await checkChanges(agent(), { scope });
  for (const operation of ['added', 'replaced', 'removed']) {
    if (operation === 'removed') await expect(checkChanges(agent(), { scope, checkpoint })).rejects.toThrow('404');
    const page = await checkChanges(agent(), { scope, checkpoint });
    expect(page).toMatchObject({
      state: 'review',
      coverage: 'head',
      items: [{ operation, sourceChanged: true, targetChanged: false }],
    });
    checkpoint = page.checkpoint;
  }
  for (const request of sent) expect(await request.json()).toEqual({ reference: pair });
});
