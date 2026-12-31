import { expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { rezicsAgent, type AgentHost, type RezicsAgentOptions } from '@rezics/client/agent';
import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import { json } from './recording-client.ts';
import { agentToken } from './agent-token.ts';

const origin = 'https://kernel.test';
const accountId = Bun.randomUUIDv7();
const sessionId = crypto.randomUUID();
const subjectId = Bun.randomUUIDv7();
const incarnationId = Bun.randomUUIDv7();
const stamp = '2026-12-18T12:00:00.000Z';
const entry = {
  subjectId,
  incarnationId,
  state: 'planned',
  revision: 5,
  audience: 'private',
  createdAt: stamp,
  updatedAt: stamp,
};
const personal = {
  subjectId,
  annotationRevision: 7,
  annotationUpdatedAt: stamp,
  note: 'Only in the chosen field',
  priority: 3,
  sourceObservations: [{ recordId: 'private source' }],
};
const target = { kind: 'entry', incarnationId, currentRevision: entry.revision };
const read = ['agent_library:read'];
const write = [...read, 'agent_library:write'];
const next = 'next/+?=&';
type Review = { command: { key: string; review: Record<string, unknown>; reviewSha256: string } };
const status = (changes = {}) => json(200, { libraryEntry: { ...entry, ...changes } });
const annotations = (changes = {}) => json(200, { personalEntry: { ...personal, ...changes } });

function paired(
  replies: (Response | null)[],
  options: {
    scopes?: string[];
    account?: string;
    access?: RezicsAgentOptions['access'];
    allowDiscard?: boolean;
    host?: AgentHost;
  } = {},
) {
  const sent: Request[] = [];
  const {
    scopes = write,
    account = accountId,
    access = 'draft',
    allowDiscard = false,
    host = { authorize: () => true },
  } = options;
  const agent = rezicsAgent({
    topics: ['library'],
    access,
    allowDiscard,
    host,
    personalSession: {
      origin,
      accountId: account,
      sessionId,
      clientId: PERSONAL_AGENT_CLIENT_ID,
      scopes,
      expiresAt: Date.now() + 60_000,
      isActive: () => true,
      allows: (operation) => personalAgentAllows(scopes, operation),
      fetch: (async (input, init) => {
        sent.push(new Request(input, init));
        const reply = replies.shift();
        if (!reply) throw new Error('Lost reply');
        return reply;
      }) as typeof fetch,
    },
  });
  return { call: agent.call, sent };
}

test('sparse entry pages keep exact custom status and cursor without widening a paired shelf query', async () => {
  const { call, sent } = paired(
    [
      json(200, { libraryEntries: [], next }),
      json(200, {
        libraryEntries: [{ ...entry, state: 'custom.queue' }],
        viewerFacts: { private: 'other votes' },
        next: null,
      }),
    ],
    { scopes: [...read, 'agent_progress:read'] },
  );
  const selection = { state: 'custom.queue', view: 'FULL', language: 'en', limit: 2 };
  await expect(call('library_entry_ordered', { orderBy: 'priority' })).rejects.toThrow('disabled');
  await expect(call('library_entry_list', { ...selection, type: 'schema:Book' })).rejects.toThrow();
  await expect(call('library_entry_put', {})).rejects.toThrow('disabled');
  expect(await call('library_entry_list', selection)).toEqual({ libraryEntries: [], next });
  expect(await call('library_entry_list', { ...selection, cursor: next })).toEqual({
    libraryEntries: [{ ...entry, state: selection.state }],
    next: null,
  });
  expect(sent).toHaveLength(2);
  expect(Object.fromEntries(new URL(sent[1]!.url).searchParams)).toEqual({
    state: selection.state,
    view: 'FULL',
    limit: '2',
    cursor: next,
  });
  expect(sent[1]!.headers.get('accept-language')).toBe('en');
});

test('summary preserves custom states and the separate Collections count while labels stay exact', async () => {
  const type = 'schema:Book';
  const labelId = Bun.randomUUIDv7();
  const assignment = { id: Bun.randomUUIDv7(), subjectId, labelId, revision: 2 };
  const empty = { total: 0, shown: 0 };
  const tabs = {
    all: { total: 17, shown: 8 },
    planned: { total: 12, shown: 5 },
    in_progress: empty,
    completed: empty,
    paused: empty,
    dropped: empty,
    collections: { total: 9, shown: 9 },
  };
  const { call, sent } = paired(
    [
      json(200, { types: [{ type, count: 8 }], next }),
      json(200, { tabs }),
      json(200, { assignments: [{ ...assignment, label: { name: 'Queue' } }], next }),
      json(200, { assignments: [assignment], next: null }),
      json(200, { assignments: [{ ...assignment, labelId: Bun.randomUUIDv7() }], next: null }),
    ],
    { scopes: read },
  );
  expect(await call('library_shelf_types', {})).toEqual({ types: [{ type, count: 8 }], next });
  expect(await call('library_shelf_summary', { type })).toEqual({ tabs });
  expect(new URL(sent[1]!.url).searchParams.get('type')).toBe(type);
  await expect(call('library_label_assignments', { subjectId, labelId })).rejects.toThrow();
  await expect(call('library_label_assignments', { labelId, view: 'FULL' })).rejects.toThrow();
  expect(await call('library_label_assignments', { subjectId, view: 'FULL' })).toEqual({
    assignments: [{ ...assignment, label: { name: 'Queue' } }],
    next,
  });
  expect(await call('library_label_assignments', { labelId })).toEqual({ assignments: [assignment], next: null });
  await expect(call('library_label_assignments', { labelId })).rejects.toThrow('selection');
  expect(sent).toHaveLength(5);
});

test('a lost priority reply reuses the reviewed guard and key and withholds private facts after replacement', async () => {
  const applied = { annotationRevision: 8, priority: 1 };
  const { call, sent } = paired([
    annotations(),
    status(),
    null,
    annotations(applied),
    annotations(applied),
    status({ incarnationId: Bun.randomUUIDv7() }),
  ]);
  const preview = (await call('library_entry_annotation_preview', {
    subjectId,
    target,
    fields: { priority: 1 },
  })) as Review;
  expect(preview.command.review).toEqual({
    subjectId,
    target,
    annotationRevision: 7,
    priority: { before: 3, after: 1 },
  });
  const input = { ...preview.command, confirmed: true };
  await expect(call('library_entry_annotation_put', input)).rejects.toThrow('original key');
  const result = await call('library_entry_annotation_put', input);
  expect(result).toEqual({
    receipt: { subjectId, annotationUpdatedAt: stamp, ...applied },
    verification: 'changed',
    current: { entryChanged: true },
  });
  expect(sent.map(({ method }) => method)).toEqual(['GET', 'GET', 'PUT', 'PUT', 'GET', 'GET']);
  for (const request of sent.slice(2, 4)) {
    expect(new URL(request.url).pathname).toBe('/v1/libraryEntries/' + subjectId + '/annotations');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(input.key));
    expect(await request.json()).toEqual({
      revision: 7,
      entryGuard: { incarnationId, currentRevision: 5 },
      note: { op: 'unchanged' },
      priority: { op: 'set', value: 1 },
    });
  }
});

test('the exact note command needs its original key, account and host approval even on a subject without a status', async () => {
  const note = 'Read again after chapter 4.';
  const { call, sent } = paired([
    annotations({ note: null, priority: null, annotationRevision: 0, annotationUpdatedAt: null }),
  ]);
  const selection = { subjectId, target: { kind: 'subject' } };
  await expect(
    call('library_entry_annotation_preview', { ...selection, fields: { note: '界'.repeat(1366) } }),
  ).rejects.toThrow('UTF-8');
  const { command } = (await call('library_entry_annotation_preview', { ...selection, fields: { note } })) as Review;
  const input = { ...command, confirmed: true };
  await expect(
    call('library_entry_annotation_put', {
      review: command.review,
      reviewSha256: command.reviewSha256,
      confirmed: true,
    }),
  ).rejects.toThrow();
  await expect(call('library_entry_annotation_put', { ...input, key: crypto.randomUUID() })).rejects.toThrow('changed');
  expect(sent).toHaveLength(1);
  const other = paired([], { account: Bun.randomUUIDv7() });
  await expect(other.call('library_entry_annotation_put', input)).rejects.toThrow('account changed');
  expect(other.sent).toHaveLength(0);
  const current = { annotationRevision: 1, note, priority: null };
  const approved = paired([annotations(current), annotations(current)], {
    host: {
      policy: {
        origin,
        accountId,
        sessionId,
        expiresAt: Date.now() + 60_000,
        rules: [{ tool: 'library_entry_annotation_put', exact: input }],
      },
    },
  });
  await expect(approved.call('library_entry_annotation_put', { ...input, key: crypto.randomUUID() })).rejects.toThrow();
  const result = await approved.call('library_entry_annotation_put', input);
  expect(result).toMatchObject({ verification: 'current', current: { subjectId, note } });
  expect(JSON.stringify(result)).not.toContain('sourceObservations');
  expect(approved.sent).toHaveLength(2);
  expect(await approved.sent[0]!.json()).toEqual({
    revision: 0,
    note: { op: 'set', value: note },
    priority: { op: 'unchanged' },
  });
});

test('an unchanged field needs no command and an explicit clear needs discard permission', async () => {
  const { call, sent } = paired([annotations(), annotations(), annotations()]);
  expect(await call('library_entry_personal', { subjectId, field: 'priority' })).toEqual({
    personalEntry: { subjectId, annotationRevision: 7, annotationUpdatedAt: stamp, priority: 3 },
  });
  const selection = { subjectId, target: { kind: 'subject' } };
  expect(await call('library_entry_annotation_preview', { ...selection, fields: { priority: 3 } })).toMatchObject({
    command: null,
  });
  const clear = (await call('library_entry_annotation_preview', {
    ...selection,
    fields: { priority: null },
  })) as Review;
  expect(clear).toMatchObject({ requiresDiscard: true, command: { review: { priority: { before: 3, after: null } } } });
  const input = { ...clear.command, confirmed: true };
  await expect(call('library_entry_annotation_put', input)).rejects.toThrow('discard');
  expect(sent).toHaveLength(3);
  const granted = paired([annotations({ annotationRevision: 8, priority: null }), null], { allowDiscard: true });
  expect(await granted.call('library_entry_annotation_put', input)).toMatchObject({
    receipt: { priority: null },
    verification: 'unavailable',
    recovery: { effect_status: 'applied' },
  });
  expect(await granted.sent[0]!.json()).toEqual({ revision: 7, note: { op: 'unchanged' }, priority: { op: 'clear' } });
});

test('a public status stays public on a state edit and requires both publish and public confirmation', async () => {
  const visible = { audience: 'public' };
  const change = { kind: 'edit', incarnationId, revision: entry.revision, state: 'in_progress' };
  const draft = paired([status(visible)]);
  const preview = (await draft.call('library_entry_preview', { subjectId, change })) as Review;
  expect(preview).toMatchObject({
    requiresPublish: true,
    mayFollow: true,
    command: {
      review: { after: { state: 'in_progress', audience: 'public' } },
    },
  });
  const input = { ...preview.command, confirmed: true };
  await expect(draft.call('library_entry_put', { ...input, publicChangeConfirmed: true })).rejects.toThrow('publish');
  expect(draft.sent).toHaveLength(1);
  const updated = { state: 'in_progress', revision: 6, audience: 'public' };
  const publish = paired([status(updated), status(updated)], { access: 'publish' });
  await expect(publish.call('library_entry_put', input)).rejects.toThrow('public');
  expect(await publish.call('library_entry_put', { ...input, publicChangeConfirmed: true })).toMatchObject({
    verification: 'current',
    receipt: { ...updated, incarnationId },
  });
  expect(await publish.sent[0]!.json()).toEqual({
    ...updated,
    revision: 5,
    incarnationId,
    exactSubject: true,
  });
});

test('an exact private edit never retargets a replacement or treats a changed audience as a fresh private command', async () => {
  const change = { kind: 'edit', incarnationId, revision: 5, state: 'completed' };
  const replacement = { incarnationId: Bun.randomUUIDv7(), audience: 'public' };
  const { call, sent } = paired([
    status({ subjectId: Bun.randomUUIDv7() }),
    status(replacement),
    annotations(),
    status(replacement),
    status(),
    status({ audience: 'public' }),
    status(replacement),
    json(409, {
      ...PROBLEMS.conflict,
      type: PROBLEM_TYPE_BASE + 'conflict',
      code: 'conflict',
      request_id: 'fixture',
      effect_status: 'not_applied',
    }),
  ]);
  await expect(call('library_entry_get', { subjectId })).rejects.toThrow('changed');
  await expect(call('library_entry_preview', { subjectId, change })).rejects.toThrow('changed');
  await expect(
    call('library_entry_annotation_preview', { subjectId, target, fields: { note: 'replace' } }),
  ).rejects.toThrow('changed');
  const preview = (await call('library_entry_preview', { subjectId, change })) as Review;
  const input = { ...preview.command, confirmed: true };
  await expect(call('library_entry_put', input)).rejects.toThrow('changed');
  expect(sent.filter((request) => request.method === 'PUT')).toHaveLength(0);
  await expect(call('library_entry_put', input)).rejects.toThrow('conflict');
  expect(await sent.at(-1)!.json()).toEqual({
    exactSubject: true,
    state: 'completed',
    audience: 'private',
    revision: 5,
    incarnationId,
  });
});

test('only a native missing entry allows a create preview and creation can never overwrite another status', async () => {
  const selection = { subjectId, change: { kind: 'create', state: 'planned' } };
  const { call, sent } = paired([
    status(),
    json(404, {}),
    json(404, {
      ...PROBLEMS.not_found,
      type: PROBLEM_TYPE_BASE + 'not_found',
      code: 'not_found',
      request_id: 'fixture',
      effect_status: 'not_applicable',
    }),
    json(201, { libraryEntry: { ...entry, revision: 1 } }),
    status({ revision: 2, state: 'completed' }),
  ]);
  await expect(call('library_entry_preview', selection)).rejects.toThrow('already exists');
  await expect(call('library_entry_preview', selection)).rejects.toThrow();
  const preview = (await call('library_entry_preview', selection)) as Review;
  expect(preview).toMatchObject({
    createOnly: true,
    command: { review: { before: null, after: { state: 'planned', audience: 'private' } } },
  });
  expect(await call('library_entry_put', { ...preview.command, confirmed: true })).toMatchObject({
    receipt: { revision: 1, state: 'planned' },
    verification: 'changed',
    current: { revision: 2, state: 'completed' },
  });
  expect(await sent[3]!.json()).toEqual({ exactSubject: true, state: 'planned', audience: 'private' });
});

const profile = {
  provenance: 'profile',
  releaseDigest: 'sha256:' + 'a'.repeat(64),
  acceptingType: 'schema:Book',
  profileId: 'book',
};
const transition = {
  revision: 4,
  priorRevision: 3,
  beforeState: 'in_progress',
  beforeProfilePin: profile,
  afterState: 'planned',
  afterProfilePin: profile,
  commandId: Bun.randomUUIDv7(),
  commandKind: 'library.entry.put',
  changedAt: stamp,
};
const restoreTarget = { subjectId, incarnationId, changeRevision: 4, commandId: transition.commandId, currentRevision: 5 };
const history = (changes = {}) =>
  json(200, {
    current: { incarnationId, revision: entry.revision, state: entry.state },
    change: transition,
    availability: 'available',
    ...changes,
  });

test('history retains gaps and refuses a reused change revision under another incarnation or command', async () => {
  const change = { ...transition, beforeState: 'retired' };
  const page = { incarnationId, currentRevision: 6, changes: [change], coverage: 'partial', next };
  const current = { incarnationId, revision: 6, state: 'planned' };
  const review = { change, current, availability: 'state_unavailable' };
  const { call, sent } = paired(
    [
      json(200, page),
      json(200, review),
      json(200, { ...review, current: { ...current, incarnationId: Bun.randomUUIDv7() } }),
      json(200, { ...review, change: { ...change, commandId: Bun.randomUUIDv7() } }),
    ],
    { scopes: read },
  );
  expect(await call('library_entry_history', { subjectId, limit: 1 })).toEqual({ subjectId, ...page });
  const query = { subjectId, incarnationId, changeRevision: 4, commandId: change.commandId };
  expect(await call('library_entry_history_review', query)).toEqual({ subjectId, ...review });
  expect(new URL(sent[1]!.url).pathname).toBe('/v1/libraryEntries/' + subjectId + '/state-history/4');
  await expect(call('library_entry_history_review', query)).rejects.toThrow('changed');
  await expect(call('library_entry_history_review', query)).rejects.toThrow('changed');
  expect(sent.map(({ method }) => method)).toEqual(['GET', 'GET', 'GET', 'GET']);
});

test('restoring an old status retries only its native command even after replacement hides the change', async () => {
  const restored = { state: 'in_progress', revision: 6 };
  const replacement = { incarnationId: Bun.randomUUIDv7(), audience: 'public' };
  const { call, sent } = paired([
    status(),
    history(),
    status(),
    history(),
    null,
    status(replacement),
    status(restored),
    status(replacement),
  ]);
  const preview = (await call('library_entry_restore_preview', restoreTarget)) as Review;
  expect(preview).toMatchObject({
    requiresPublish: false,
    mayFollow: false,
    command: {
      review: {
        ...restoreTarget,
        before: { state: 'planned', audience: 'private' },
        after: { state: 'in_progress', audience: 'private' },
      },
    },
  });
  const input = { ...preview.command, confirmed: true };
  await expect(call('library_entry_restore', input)).rejects.toThrow('original key');
  expect(await call('library_entry_restore', input)).toMatchObject({
    receipt: { ...restored, incarnationId, audience: 'private' },
    verification: 'changed',
    current: replacement,
  });
  expect(sent.map(({ method }) => method)).toEqual(['GET', 'GET', 'GET', 'GET', 'POST', 'GET', 'POST', 'GET']);
  for (const request of [sent[4]!, sent[6]!]) {
    expect(new URL(request.url).pathname).toBe('/v1/libraryEntries/' + subjectId + '/state-history/4:restore');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(input.key));
    expect(await request.json()).toEqual({ incarnationId, currentRevision: 5 });
  }
});

test('public status restore requires the original account, publish permission and exact public approval', async () => {
  const visible = { audience: 'public' };
  const draft = paired([status(visible), history()]);
  const preview = (await draft.call('library_entry_restore_preview', restoreTarget)) as Review;
  expect(preview).toMatchObject({ requiresPublish: true });
  const input = { ...preview.command, confirmed: true, publicChangeConfirmed: true };
  await expect(draft.call('library_entry_restore', input)).rejects.toThrow('publish');
  const other = paired([], { account: Bun.randomUUIDv7(), access: 'publish' });
  await expect(other.call('library_entry_restore', input)).rejects.toThrow('account changed');
  expect(other.sent).toHaveLength(0);
  const restored = { ...visible, state: 'in_progress', revision: 6 };
  const owner = paired([status(visible), history(), status(restored), null], { access: 'publish' });
  await expect(owner.call('library_entry_restore', { ...preview.command, confirmed: true })).rejects.toThrow('public');
  expect(await owner.call('library_entry_restore', input)).toMatchObject({
    receipt: restored,
    verification: 'unavailable',
    recovery: { effect_status: 'applied', next: 'read_state' },
  });
  expect(owner.sent.map(({ method }) => method)).toEqual(['GET', 'GET', 'POST', 'GET']);
});

test('restore refuses stale evidence, unchanged states and a withdrawn profile without issuing a write', async () => {
  const revoked = () => history({ availability: 'state_unavailable' });
  const { call, sent } = paired([
    status({ revision: 6 }),
    status(),
    history({ change: { ...transition, beforeState: 'planned', afterState: 'paused' } }),
    status(),
    revoked(),
    status(),
    history(),
    status({ audience: 'public' }),
    status(),
    revoked(),
  ]);
  await expect(call('library_entry_restore_preview', restoreTarget)).rejects.toThrow('changed');
  for (const reason of ['unchanged', 'state_unavailable'])
    expect(await call('library_entry_restore_preview', restoreTarget)).toMatchObject({ reason, command: null });
  const preview = (await call('library_entry_restore_preview', restoreTarget)) as Review;
  const input = { ...preview.command, confirmed: true };
  await expect(paired([], { scopes: read }).call('library_entry_restore', input)).rejects.toThrow('disabled');
  const writeOnly = paired([], { scopes: ['agent_library:write'] });
  await expect(writeOnly.call('library_entry_restore', input)).rejects.toThrow('disabled');
  await expect(call('library_entry_restore', input)).rejects.toThrow('changed');
  await expect(call('library_entry_restore', input)).rejects.toThrow('changed');
  expect(sent.every(({ method }) => method === 'GET')).toBe(true);
});

test('a mismatched restore receipt stays uncertain until the same key recovers the exact effect', async () => {
  const restored = { state: 'in_progress', revision: 6 };
  const { call, sent } = paired([
    status(),
    history(),
    status(),
    history(),
    status({ ...restored, audience: 'public' }),
    status(restored),
    status(restored),
    status(restored),
  ]);
  const preview = (await call('library_entry_restore_preview', restoreTarget)) as Review;
  const input = { ...preview.command, confirmed: true };
  await expect(call('library_entry_restore', input)).rejects.toThrow('Unconfirmed Library receipt');
  expect(await call('library_entry_restore', input)).toMatchObject({ verification: 'current', receipt: restored });
  expect(sent.map(({ method }) => method)).toEqual(['GET', 'GET', 'GET', 'GET', 'POST', 'GET', 'POST', 'GET']);
});

test('a full label page separates assignment and status revisions without inferring audience, rank or progress', async () => {
  const label = { id: Bun.randomUUIDv7(), name: 'Pending', revision: 4 };
  const assignment = { id: Bun.randomUUIDv7(), labelId: label.id, subjectId, revision: 2 };
  const tile = { subjectId, incarnationId, revision: 5, state: 'planned' };
  const activity = { lastActivityAt: stamp, finishedAt: null };
  const live = { ...activity, activeProgressSession: { locator: 'private progress' } };
  const replies = [
    json(200, {
      label,
      assignments: [
        { ...assignment, subject: null, libraryEntry: { ...tile, ...live, createdAt: stamp, updatedAt: stamp } },
      ],
      next,
    }),
    json(200, { libraryEntries: [{ ...entry, ...live }], next }),
  ];
  const sent: Request[] = [];
  const { call } = rezicsAgent({
    topics: ['library'],
    origin,
    accountId,
    token: agentToken(accountId),
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      return replies.shift()!;
    }) as typeof fetch,
  });
  expect(await call('library_label_assignments', { labelId: label.id, view: 'FULL' })).toEqual({
    label,
    assignments: [{ ...assignment, subject: null, libraryEntry: tile }],
    next,
  });
  const order = { orderBy: 'priority', type: 'schema:Book', direction: 'asc', limit: 1 };
  await expect(call('library_entry_ordered', { ...order, titlePrefix: 'book' })).rejects.toThrow('title');
  expect(await call('library_entry_ordered', order)).toEqual({ libraryEntries: [{ ...entry, ...activity }], next });
  expect(sent).toHaveLength(2);
  expect(Object.fromEntries(new URL(sent[1]!.url).searchParams)).toEqual({ ...order, limit: '1', view: 'BASIC' });
});

test('withdrawing a legacy public status preserves its state and receives the newly stamped identity', async () => {
  const before = { state: 'custom.on_hold', incarnationId: null, audience: 'public' };
  const after = { state: before.state, revision: 6 };
  const { call, sent } = paired([status(before), status(after), status(after)], { access: 'publish' });
  const preview = (await call('library_entry_preview', {
    subjectId,
    change: {
      kind: 'edit',
      incarnationId: null,
      revision: 5,
      audience: 'private',
    },
  })) as Review;
  expect(preview).toMatchObject({
    requiresPublish: true,
    mayFollow: false,
    command: {
      review: { before, after: { state: before.state, audience: 'private' } },
    },
  });
  expect(
    await call('library_entry_put', { ...preview.command, confirmed: true, publicChangeConfirmed: true }),
  ).toMatchObject({
    verification: 'current',
    current: { ...after, incarnationId, audience: 'private' },
  });
  expect(await sent[1]!.json()).toEqual({ exactSubject: true, state: before.state, audience: 'private', revision: 5 });
});

test('a paired read-only status proposal hands off just current identities and never creates a bulk operation', async () => {
  const { call, sent } = paired([status(), status({ subjectId: Bun.randomUUIDv7() })], {
    scopes: read,
    access: 'read',
  });
  const proposal = { subjectIds: [subjectId], state: 'custom.queue' };
  await expect(call('library_status_proposal', { ...proposal, confirmed: true })).rejects.toThrow();
  await expect(call('library_status_proposal', { ...proposal, subjectIds: [subjectId, subjectId] })).rejects.toThrow();
  const result = (await call('library_status_proposal', proposal)) as { file: unknown };
  expect(result.file).toEqual({
    format: 'rezics.shelf-status/1',
    accountId,
    state: proposal.state,
    targets: [{ subjectId, incarnationId, revision: entry.revision }],
  });
  await expect(call('library_status_proposal', proposal)).rejects.toThrow();
  expect(sent.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
    ['GET', '/v1/libraryEntries/' + subjectId],
    ['GET', '/v1/libraryEntries/' + subjectId],
  ]);
});
