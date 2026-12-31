import { expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { rezicsAgent, type RezicsAgentOptions } from '@rezics/client/agent';
import { json } from './recording-client.ts';
import { agentToken } from './agent-token.ts';

const accountId = Bun.randomUUIDv7();
const collectionId = Bun.randomUUIDv7();
const subjectId = Bun.randomUUIDv7();
const target = { family: 'subject', id: subjectId };
const first = { id: Bun.randomUUIDv7(), target, subjectId, note: 'First reading' };
const second = { ...first, id: Bun.randomUUIDv7(), note: 'Return to chapter 3' };
const collection = {
  id: collectionId,
  curatorAccountId: accountId,
  visibility: 'private',
  membershipKind: 'curated',
  revision: 6,
};
const current = () => json(200, { collection });
const next = 'page/2+?=%2B';
const filter = { type: { in: ['schema:Book'] } };
const reviewed = () => ({ key: crypto.randomUUID(), confirmed: true });

function host(replies: (Response | null)[], options: RezicsAgentOptions = {}) {
  const sent: Request[] = [];
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    accountId,
    token: agentToken(accountId),
    access: 'draft',
    topics: ['collections'],
    ...options,
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      const response = replies.shift();
      if (!response) throw new Error('Lost reply');
      return response;
    }) as typeof fetch,
  });
  return { call: agent.call, sent };
}

function paired(scopes: string[], fetch: typeof globalThis.fetch) {
  return rezicsAgent({
    topics: ['collections'],
    access: 'draft',
    host: { authorize: () => true },
    personalSession: {
      origin: 'https://kernel.test',
      accountId,
      clientId: PERSONAL_AGENT_CLIENT_ID,
      sessionId: crypto.randomUUID(),
      expiresAt: Date.now() + 60_000,
      scopes,
      isActive: () => true,
      allows: (operation) => personalAgentAllows(scopes, operation),
      fetch,
    },
  });
}

test('offer private reading steps only when the paired PATCH can also read the Collection', () => {
  const offline = (() => {
    throw new Error('Discovery must stay local');
  }) as typeof fetch;
  const offers = (scopes: string[]) =>
    paired(scopes, offline).tools.some(({ name }) => name === 'collection_member_reading');
  expect(offers(['agent_collections:write'])).toBe(false);
  expect(offers(['agent_collections:read'])).toBe(false);
  expect(offers(['agent_collections:read', 'agent_collections:write'])).toBe(true);
});

test('a paired private copy previews with read access and rechecks the public source on save', async () => {
  const source = { id: Bun.randomUUIDv7(), revision: 2, title: 'Guide' };
  const selection = { sourceCollectionId: source.id, sourceRevision: source.revision, memberIds: [first.id] };
  const preview = { source, members: [{ id: first.id, target, subjectId }], previewSha256: 'a'.repeat(64) };
  const sent: Request[] = [];
  const send = (async (input, init) => {
    sent.push(new Request(input, init));
    return sent.length === 1 ? json(200, preview) : json(201, { collection });
  }) as typeof fetch;
  const read = 'agent_collections:read';
  const write = 'agent_collections:write';
  const reader = paired([read], send);
  expect(await reader.call('collection_copy_preview', selection)).toEqual(preview);
  const list = { title: 'My readings', visibility: 'private' };
  const change = { ...list, copy: { ...selection, previewSha256: preview.previewSha256 } };
  const save = { ...reviewed(), change };
  await expect(reader.call('collection_create', save)).rejects.toThrow('disabled');
  const writer = paired([write], send);
  await expect(writer.call('collection_create', save)).rejects.toThrow('arguments before review');
  expect(sent).toHaveLength(1);
  expect(new URL(sent[0]!.url).pathname).toBe('/v1/collections/' + source.id + '/copy-preview');
  expect(await sent[0]!.json()).toEqual({ sourceRevision: source.revision, memberIds: [first.id] });
  await writer.call('collection_create', { ...reviewed(), change: list });
  await paired([read, write], send).call('collection_create', save);
  expect(await sent[1]!.json()).toEqual(list);
  expect(await sent[2]!.json()).toEqual(change);
});

test('a private draft cannot silently edit a shared list, even when the caller supplies a private audience', async () => {
  const hidden = host([], { topics: ['library'], access: 'publish', allowDiscard: true });
  await expect(hidden.call('collection_list', {})).rejects.toThrow('disabled');
  const { call, sent } = host([json(200, { collection: { ...collection, visibility: 'unlisted' } })]);
  await expect(call('collection_list', { curatorAccountId: accountId })).rejects.toThrow('Invalid arguments');
  await expect(
    call('collection_create', { ...reviewed(), change: { title: 'Guide', visibility: 'public' } }),
  ).rejects.toThrow('publish');
  await expect(
    call('collection_member_update', {
      ...reviewed(),
      collectionId,
      memberId: second.id,
      expectedVisibility: 'private',
      revision: 6,
      note: 'private note',
    }),
  ).rejects.toThrow('audience changed');
  expect(sent.map((r) => r.method)).toEqual(['GET']);
});

test('clearing a chapter destination never sends the observed note', async () => {
  const { call, sent } = host([current(), json(200, { member: second }, { 'Library-Collection-Revision': '7' })]);
  const change = {
    ...reviewed(),
    collectionId,
    memberId: second.id,
    expectedVisibility: 'private',
    revision: 6,
    destination: null,
  };
  await expect(call('collection_member_update', { ...change, note: null })).rejects.toThrow('Invalid arguments');
  expect(await call('collection_member_update', change)).toMatchObject({ collectionRevision: 7 });
  expect(await sent[1]!.json()).toEqual({ destination: null });
});

test('manual order survives a pending and empty page, then a lost move of the second occurrence replays its exact first anchor', async () => {
  const { call, sent } = host([
    json(200, { members: [first], next }),
    json(202, { preparing: true }, { 'retry-after': '4' }),
    json(200, { members: [], next: 'last' }),
    json(200, { members: [second], next: null }),
    current(),
    null,
    json(200, { collection: { ...collection, revision: 9 } }),
    json(200, { member: second }, { 'Library-Collection-Revision': '9' }),
  ]);
  const page = { collectionId, limit: 1 };
  expect(await call('collection_member_list', page)).toMatchObject({ members: [first], next });
  expect(await call('collection_member_list', { ...page, cursor: next })).toMatchObject({
    preparing: true,
    retryAfterSeconds: 4,
  });
  expect(await call('collection_member_list', { ...page, cursor: next })).toMatchObject({ members: [], next: 'last' });
  expect(await call('collection_member_list', { ...page, cursor: 'last' })).toMatchObject({
    members: [second],
    next: null,
  });
  expect(new URL(sent[1]!.url).searchParams.get('cursor')).toBe(next);
  expect(sent[1]!.url).toBe(sent[2]!.url);
  expect(new URL(sent[0]!.url).searchParams.has('sort')).toBe(false);
  const move = {
    ...reviewed(),
    collectionId,
    memberId: second.id,
    expectedVisibility: 'private',
    revision: 6,
    after: null,
  };
  await expect(call('collection_member_move', move)).rejects.toThrow();
  expect(await call('collection_member_move', move)).toMatchObject({ member: second, collectionRevision: 9 });
  for (const index of [5, 7]) {
    const request = sent[index]!;
    expect(new URL(request.url).pathname).toBe('/v1/collections/' + collectionId + '/members/' + second.id + ':move');
    expect(request.headers.get('if-match')).toBe('"6"');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(move.key));
    expect(await request.json()).toEqual({ after: null });
  }
});

test('a Library-owned Subject keeps its locator and a transfer keeps source order and a different list’s exact anchor', async () => {
  const listTarget = { ...target, subjectOwner: 'library' };
  const added = { ...first, target: listTarget, subjectId: null };
  const destination = { ...collection, id: Bun.randomUUIDv7(), revision: 12 };
  const anchor = Bun.randomUUIDv7();
  const { call, sent } = host([
    json(201, { member: added }),
    current(),
    json(200, { collection: destination }),
    json(200, {
      source: { ...collection, revision: 7 },
      destination: { ...destination, revision: 13 },
      members: [added, second],
    }),
  ]);
  await call('collection_member_create', {
    ...reviewed(),
    collectionId,
    target: listTarget,
    expectedVisibility: 'private',
  });
  expect(await sent[0]!.json()).toEqual({ target: listTarget, expectedVisibility: 'private' });
  const transfer = {
    revision: 6,
    destinationRevision: 12,
    destinationCollectionId: destination.id,
    after: anchor,
    memberIds: [second.id, added.id],
  };
  expect(
    await call('collection_member_transfer', {
      ...reviewed(),
      collectionId,
      expectedVisibility: 'private',
      destinationVisibility: 'private',
      ...transfer,
    }),
  ).toMatchObject({ members: [added, second] });
  expect(await sent[3]!.json()).toEqual(transfer);
});

test('native removal and restore use one occurrence’s deletion revision instead of the last read revision', async () => {
  const deletionId = Bun.randomUUIDv7();
  const { call, sent } = host(
    [
      current(),
      new Response(null, {
        status: 204,
        headers: {
          'Library-Collection-Member-Deletion-Id': deletionId,
          'Library-Collection-Member-Deletion-Revision': '8',
        },
      }),
      json(200, { collection: { ...collection, revision: 12 } }),
      json(200, { member: second }),
    ],
    { allowDiscard: true },
  );
  const selection = { collectionId, memberId: second.id, expectedVisibility: 'private' };
  const removed = await call('collection_member_delete', { ...reviewed(), ...selection, revision: 6 });
  expect(removed).toEqual({ collectionId, memberId: second.id, revision: 8, deletionId });
  await call('collection_member_restore', { ...reviewed(), expectedVisibility: 'private', ...(removed as object) });
  expect(new URL(sent[3]!.url).pathname).toBe('/v1/collections/' + collectionId + '/members/' + second.id + ':restore');
  expect(await sent[3]!.json()).toEqual({ revision: 8, deletionId });
});

test('saved-rule replacement uses the parent CAS and keeps the explicit catalogue source, including on retry', async () => {
  const rule = { source: { kind: 'catalogue' }, sort: 'id', filter };
  const saved = { ...collection, membershipKind: 'dynamic' };
  const { call, sent } = host([
    json(200, {
      rule: { ...rule, revision: 2, collectionRevision: 6, sourceGeneration: '13', releaseDigest: 'release' },
    }),
    json(200, { collection: saved }),
    null,
    json(200, { collection: { ...saved, revision: 7 } }),
    json(200, { collection: { ...saved, revision: 7 } }),
  ]);
  const read = (await call('collection_rule_get', { collectionId })) as { rule: { collectionRevision: number } };
  const input = {
    ...reviewed(),
    collectionId,
    collectionRevision: read.rule.collectionRevision,
    expectedVisibility: 'private',
  };
  await expect(call('collection_rule_update', { ...input, rule: { ...rule, filter: { wrong: {} } } })).rejects.toThrow(
    'filter',
  );
  await expect(call('collection_rule_update', { ...input, rule })).rejects.toThrow();
  await call('collection_rule_update', { ...input, rule });
  for (const index of [2, 4]) {
    const request = sent[index]!;
    expect(request.method).toBe('PUT');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(input.key));
    expect(await request.json()).toEqual({ revision: 6, ...rule });
  }
});

const operationId = Bun.randomUUIDv7();
const sourceId = Bun.randomUUIDv7();
const sourceDigest = 'a'.repeat(64);
const memberIds = Array.from({ length: 21 }, () => Bun.randomUUIDv7());
const removal = { action: 'remove_from_collection', collectionId, selection: { kind: 'query', sourceId, filter } };
const counts = {
  scannedCandidates: 1,
  selectedSubjects: 1,
  capturedOccurrences: 21,
  scannedOccurrences: 21,
  targets: 21,
  pending: 21,
  applied: 0,
  no_effect: 0,
  conflict: 0,
  denied: 0,
  failed: 0,
  cancelled: 0,
  reconciling: 0,
};
const operation = {
  id: operationId,
  action: removal.action,
  collectionId,
  destinationVisibility: 'private',
  selectionKind: 'query',
  state: null,
  selectionSource: {
    id: sourceId,
    revision: 1,
    sourceDigest,
    sort: 'id',
    filter: JSON.stringify(filter),
    exposure: 'private',
    membershipKind: 'curated',
    scannedCandidates: 1,
    selectedSubjects: 1,
  },
  phase: 'preview',
  selectionComplete: true,
  occurrencesComplete: true,
  cancelRequested: false,
  counts,
  summary: null,
};
const review = {
  operationId,
  action: removal.action,
  selectionKind: 'query',
  state: null,
  targets: 21,
  sourceDigest,
  destination: { collectionId, revision: 6, visibility: 'private' },
};
const outcomes = memberIds.map((memberId, i) => ({
  ordinal: String(i),
  target,
  memberId,
  subjectId,
  state: 'pending',
  reason: null,
  resultingMemberId: null,
  deletion: null,
  memberDeletion: null,
}));
const op = () => json(200, { operation });

test('preparation retries the exact query, then an exclusion keeps later occurrences of the same Subject across pages', async () => {
  const revised = {
    ...operation,
    id: Bun.randomUUIDv7(),
    selectionKind: 'occurrences',
    selectionSource: null,
    counts: {
      ...counts,
      scannedCandidates: 0,
      selectedSubjects: 0,
      targets: 20,
      pending: 20,
      capturedOccurrences: 20,
      scannedOccurrences: 20,
    },
  };
  const { call, sent } = host([
    current(),
    json(202, { preparing: true }),
    current(),
    json(201, { operation }),
    op(),
    json(200, { outcomes: outcomes.slice(0, 20), next }),
    json(200, { outcomes: outcomes.slice(20), next: null }),
    op(),
    current(),
    json(201, { operation: revised }),
  ]);
  const preview = { key: crypto.randomUUID(), change: removal };
  expect(await call('library_operation_preview', preview)).toMatchObject({ preparing: true });
  expect(await call('library_operation_preview', preview)).toMatchObject({ review });
  for (const index of [1, 3]) {
    const request = sent[index]!;
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(preview.key));
    expect(await request.json()).toEqual({
      ...removal,
      selection: { kind: 'query', sourceId, sort: 'id', filter: JSON.stringify(filter) },
    });
  }
  const replacement = await call('library_operation_repreview', {
    key: crypto.randomUUID(),
    operationId,
    selection: { excludeMemberIds: [memberIds[0]] },
  });
  expect(replacement).toMatchObject({
    previousOperationId: operationId,
    review: {
      operationId: revised.id,
      targets: 20,
      selectionKind: 'occurrences',
      sourceDigest: null,
    },
  });
  expect(new URL(sent[6]!.url).searchParams.get('cursor')).toBe(next);
  expect(await sent[9]!.json()).toEqual({
    ...removal,
    selection: { kind: 'occurrences', memberIds: memberIds.slice(1) },
  });
  expect(sent.every((r) => !r.url.endsWith(':confirm'))).toBe(true);
});

test('a broken continuation or unsupported filter cannot create a partial or unfiltered replacement', async () => {
  const { call, sent } = host([op(), json(200, { outcomes: outcomes.slice(0, 20), next: null })]);
  const key = crypto.randomUUID();
  await expect(
    call('library_operation_preview', { key, change: { ...removal, selection: { kind: 'query', sourceId } } }),
  ).rejects.toThrow();
  await expect(
    call('library_operation_preview', {
      key,
      change: {
        ...removal,
        selection: { kind: 'query', sourceId, filter: { unsupported: true } },
      },
    }),
  ).rejects.toThrow('filter');
  await expect(
    call('library_operation_repreview', {
      operationId,
      key,
      selection: { excludeMemberIds: [memberIds[0]] },
    }),
  ).rejects.toThrow('Incomplete operation');
  expect(sent.map((r) => r.method)).toEqual(['GET', 'GET']);
});

test('a bulk removal needs discard, exact count, unchanged audience and separate approval even with publish access', async () => {
  const input = { ...reviewed(), review, removalConfirmed: true };
  const publisher = host([op()], { access: 'publish' });
  await expect(publisher.call('library_operation_confirm', input)).rejects.toThrow('discard');
  const { call, sent } = host(
    [op(), op(), op(), json(200, { collection: { ...collection, visibility: 'public', revision: 7 } })],
    { access: 'publish', allowDiscard: true },
  );
  await expect(call('library_operation_confirm', { ...reviewed(), review })).rejects.toThrow('separately');
  await expect(call('library_operation_confirm', { ...input, review: { ...review, targets: 20 } })).rejects.toThrow(
    'approved review',
  );
  await expect(call('library_operation_confirm', input)).rejects.toThrow('destination changed');
  expect([...publisher.sent, ...sent].every((r) => r.method === 'GET')).toBe(true);
});

test('a lost confirmation reads back the same operation and cancellation preserves applied work', async () => {
  const applying = { ...operation, phase: 'applying', counts: { ...counts, applied: 1, pending: 20 } };
  const cancelled = { ...applying, phase: 'cancelled', cancelRequested: true };
  const { call, sent } = host(
    [op(), current(), null, json(200, { operation: applying }), json(200, { operation: cancelled })],
    { allowDiscard: true },
  );
  const input = { ...reviewed(), review, removalConfirmed: true };
  await expect(call('library_operation_confirm', input)).rejects.toThrow();
  expect(await call('library_operation_confirm', input)).toEqual({ operation: applying, dispatched: false });
  expect(await call('library_operation_cancel', { ...reviewed(), operationId })).toEqual({ operation: cancelled });
  const writes = sent.filter((r) => r.method === 'POST');
  expect(writes.map((r) => new URL(r.url).pathname)).toEqual([
    '/v1/libraryOperations/' + operationId + ':confirm',
    '/v1/libraryOperations/' + operationId + ':cancel',
  ]);
  expect(writes[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(input.key));
  for (const request of writes) expect(await request.json()).toEqual({});
});

test('only failed personal targets are previewed again and an applied restore consumes the original ticket', async () => {
  const other = Bun.randomUUIDv7();
  const deletion = { deletionId: Bun.randomUUIDv7(), revision: 11, restoreUntil: '2030-01-02T00:00:00Z' };
  const finished = {
    ...operation,
    phase: 'completed_with_errors',
    selectionKind: 'explicit',
    selectionSource: null,
    action: 'remove_from_library',
    collectionId: null,
    destinationVisibility: undefined,
    counts: {
      ...counts,
      targets: 2,
      pending: 0,
      applied: 1,
      conflict: 1,
      capturedOccurrences: 0,
      scannedOccurrences: 0,
      selectedSubjects: 2,
      scannedCandidates: 2,
    },
    summary: { changed: 1, unchanged: 0, failed: 1 },
  };
  const applied = { ...outcomes[0], memberId: null, state: 'applied', deletion };
  const conflict = {
    ...outcomes[1],
    memberId: null,
    subjectId: other,
    target: { ...target, id: other },
    state: 'conflict',
    reason: 'revision_mismatch',
  };
  const retry = {
    ...finished,
    id: Bun.randomUUIDv7(),
    phase: 'preview',
    summary: null,
    counts: {
      ...finished.counts,
      targets: 1,
      pending: 1,
      applied: 0,
      conflict: 0,
      selectedSubjects: 1,
      scannedCandidates: 1,
    },
  };
  const status = () => json(200, { operation: finished });
  const { call, sent } = host(
    [
      status(),
      json(200, { outcomes: [applied], next: null }),
      status(),
      json(200, { outcomes: [applied, conflict], next: null }),
      status(),
      json(201, { operation: retry }),
      json(200, { libraryEntry: { subjectId, audience: 'public', revision: 12 } }),
    ],
    { access: 'publish' },
  );
  expect(await call('library_operation_outcomes', { operationId, state: 'applied' })).toMatchObject({
    outcomes: [applied],
  });
  expect(new URL(sent[1]!.url).searchParams.get('state')).toBe('applied');
  await call('library_operation_repreview', {
    operationId,
    key: crypto.randomUUID(),
    selection: { retryStates: ['conflict'] },
  });
  expect(new URL(sent[3]!.url).searchParams.has('state')).toBe(false);
  expect(await sent[5]!.json()).toEqual({
    action: 'remove_from_library',
    selection: { kind: 'explicit', targets: [{ subjectId: other }] },
  });
  const ticket = { revision: deletion.revision, deletionId: deletion.deletionId };
  await call('library_operation_restore_entry', { ...reviewed(), subjectId, ...ticket });
  expect(new URL(sent[6]!.url).pathname).toBe('/v1/libraryEntries/' + subjectId + ':restore');
  expect(await sent[6]!.json()).toEqual(ticket);
});

test('a bulk status change retains the existing audience and needs publish even when its source is private', async () => {
  const status = {
    ...operation,
    action: 'set_status',
    collectionId: null,
    destinationVisibility: undefined,
    state: 'reading',
    counts: {
      ...counts,
      capturedOccurrences: 0,
      scannedOccurrences: 0,
      targets: 1,
      pending: 1,
    },
  };
  const currentStatus = () => json(200, { operation: status });
  const { call, sent } = host([currentStatus(), currentStatus(), currentStatus()]);
  const { review } = (await call('library_operation_get', { operationId, forReview: true })) as {
    review: Record<string, unknown>;
  };
  expect(review).toMatchObject({ mayAffectPublicEntries: true, destination: null, state: 'reading', targets: 1 });
  await expect(call('library_operation_confirm', { ...reviewed(), review })).rejects.toThrow('publish');
  const { mayAffectPublicEntries: _, ...incomplete } = review;
  await expect(call('library_operation_confirm', { ...reviewed(), review: incomplete })).rejects.toThrow(
    'approved review',
  );
  expect(sent.every((r) => r.method === 'GET')).toBe(true);
});

test('draft access can confirm a private add by exact Subject after canonical deduplication', async () => {
  const add = {
    ...operation,
    action: 'add_to_collection',
    selectionKind: 'explicit',
    selectionSource: null,
    counts: {
      ...counts,
      capturedOccurrences: 0,
      scannedOccurrences: 0,
      targets: 1,
      pending: 1,
    },
  };
  const { call, sent } = host([
    current(),
    json(201, { operation: add }),
    json(200, { operation: add }),
    json(200, { collection: { ...collection, revision: 8 } }),
    json(200, { operation: { ...add, phase: 'applying' } }),
  ]);
  const change = {
    action: add.action,
    collectionId,
    selection: { kind: 'explicit', targets: [{ subjectId }, { subjectId }] },
  };
  const { review } = (await call('library_operation_preview', { change, key: crypto.randomUUID() })) as {
    review: object;
  };
  expect(await sent[1]!.json()).toEqual(change);
  expect(review).toMatchObject({ targets: 1, destination: { collectionId, visibility: 'private', revision: 6 } });
  expect(await call('library_operation_confirm', { ...reviewed(), review })).toMatchObject({ dispatched: true });
  expect(new URL(sent[4]!.url).pathname).toBe('/v1/libraryOperations/' + operationId + ':confirm');
});

test('a status choice on a later Type page keeps the release and refuses a continuation under a new release', async () => {
  const digest = 'sha256:' + '1'.repeat(64);
  const profile = {
    id: 'books',
    entryStateSet: { id: 'reading', states: [{ id: 'reading_now', role: 'active', labels: { en: 'Reading' } }] },
  };
  const types = {
    ...Object.fromEntries(Array.from({ length: 20 }, (_, n) => ['example:Type' + n, {}])),
    'schema:Book': { library: { profileId: profile.id } },
  };
  const active = () => json(200, { digest, head: 2 });
  const release = () => json(200, { digest, release: { types, libraryProfiles: { [profile.id]: profile } } });
  const { call, sent } = host(
    [active(), release(), active(), release(), json(200, { digest: 'sha256:' + '2'.repeat(64), head: 3 })],
    { access: 'read' },
  );
  expect(await call('library_operation_states', {})).toEqual({ releaseDigest: digest, items: [], nextOffset: 20 });
  const continuation = { releaseDigest: digest, offset: 20 };
  expect(await call('library_operation_states', continuation)).toEqual({
    releaseDigest: digest,
    items: [{ typeId: 'schema:Book', profileId: 'books', entryStateSet: profile.entryStateSet }],
    nextOffset: null,
  });
  await expect(call('library_operation_states', continuation)).rejects.toThrow('active definitions changed');
  expect(sent).toHaveLength(5);
});

test('a resumed preview never rebinds its audience and an exact repreview retains every repeated placement', async () => {
  const shared = { ...collection, revision: 9, visibility: 'unlisted' };
  const revised = {
    ...operation,
    id: Bun.randomUUIDv7(),
    destinationVisibility: 'unlisted',
    selectionKind: 'occurrences',
    selectionSource: null,
    counts: { ...counts, scannedCandidates: 0, selectedSubjects: 0 },
  };
  const { call, sent } = host(
    [
      op(),
      json(200, { collection: shared }),
      op(),
      json(200, { outcomes: outcomes.slice(0, 20), next }),
      json(200, { outcomes: outcomes.slice(20), next: null }),
      op(),
      json(200, { collection: shared }),
      json(201, { operation: revised }),
      json(200, { operation: revised }),
    ],
    { allowDiscard: true },
  );
  expect(await call('library_operation_get', { operationId, forReview: true })).toMatchObject({
    operation: { id: operationId, destinationVisibility: 'private' },
    observedDestination: { collectionId, visibility: 'unlisted', revision: 9 },
    review: null,
    destinationChanged: true,
  });
  const replacement = (await call('library_operation_repreview', {
    operationId,
    selection: { keepTargets: true },
    key: crypto.randomUUID(),
  })) as { review: object };
  expect(replacement.review).toMatchObject({
    operationId: revised.id,
    targets: 21,
    destination: { collectionId, visibility: 'unlisted', revision: 9 },
  });
  expect(await sent[7]!.json()).toEqual({
    action: 'remove_from_collection',
    collectionId,
    selection: { kind: 'occurrences', memberIds },
  });
  await expect(
    call('library_operation_confirm', { ...reviewed(), review: replacement.review, removalConfirmed: true }),
  ).rejects.toThrow('publish');
  expect(sent.filter(({ method }) => method === 'POST')).toHaveLength(1);
});

test('a private approval cannot confirm a missing, substituted or newly public native audience', async () => {
  const changed = { ...operation, destinationVisibility: 'public' };
  const { call, sent } = host(
    [
      current(),
      json(201, { operation: changed }),
      json(200, { operation: { ...operation, destinationVisibility: undefined } }),
      json(200, { operation: { ...operation, destinationVisibility: 'unknown' } }),
      json(200, { operation: changed }),
      op(),
      current(),
      json(200, { operation: { ...changed, phase: 'applying' } }),
    ],
    { access: 'publish', allowDiscard: true },
  );
  expect(await call('library_operation_preview', { key: crypto.randomUUID(), change: removal })).toMatchObject({
    operation: { id: operationId, destinationVisibility: 'public' },
    observedDestination: { collectionId, visibility: 'private' },
    review: null,
    destinationChanged: true,
  });
  const input = { ...reviewed(), review, removalConfirmed: true };
  await expect(call('library_operation_confirm', input)).rejects.toThrow('Invalid operation');
  await expect(call('library_operation_confirm', input)).rejects.toThrow('Invalid operation');
  await expect(call('library_operation_confirm', input)).rejects.toThrow('approved review');
  expect(sent.filter((r) => r.url.endsWith(':confirm'))).toHaveLength(0);
  await expect(call('library_operation_confirm', input)).rejects.toThrow('receipt');
  expect(sent.filter((r) => r.url.endsWith(':confirm'))).toHaveLength(1);
});
