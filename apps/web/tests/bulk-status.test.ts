import { expect, test } from 'bun:test';
import { matchesHandoff } from '@rezics/operations/agent-handoff';
import {
  matchesStatusPreview,
  matchesStatusTargets,
  matchStatusFile,
  openStatusFile,
  readStatusInput,
  statusContext,
  statusTarget,
  type StatusEntry,
  type StatusSource,
} from '../src/library/shelf/status-proposal';
import type { ShelfSelectionCandidate } from '../src/library/shelf/shelf-selection';
import {
  bulkStatusReviewMatches,
  bulkStatusSelectionSignature,
  captureBulkStatusPreview,
  createBulkStatusManifest,
  groupBulkStatusOutcomes,
  type BulkStatusConfirmCall,
  type BulkStatusOperation,
  type BulkStatusSender,
  type BulkStatusTargetOutcome,
} from '../src/library/bulk-status';

const id = (value: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(value).padStart(12, '0')}`;
const completed = { id: 'completed', label: { text: 'Completed', lang: 'en' } };
const entry = (value: number, stateOptions = [completed]): ShelfSelectionCandidate & { state: string } => ({
  subjectId: id(value),
  subject: { id: id(value) },
  stateOptions,
  state: 'reading',
});

test('previews the selected loaded canonical subjects in order without changing their status', () => {
  const loaded = [entry(1), entry(2), entry(3)];
  const captured = captureBulkStatusPreview([loaded[1]!, loaded[0]!, loaded[1]!], 'completed');

  expect(captured).toMatchObject({
    ok: true,
    request: {
      action: 'set_status',
      state: 'completed',
      selection: {
        kind: 'explicit',
        targets: [{ subjectId: id(2) }, { subjectId: id(1) }],
      },
    },
  });
  expect(loaded.map(({ state }) => state)).toEqual(['reading', 'reading', 'reading']);
});

test('refuses an unsupported selected target or an oversized target set instead of omitting either', () => {
  expect(captureBulkStatusPreview([entry(1), entry(2, [])], 'completed')).toMatchObject({
    ok: false,
    reason: 'unsupported_selection',
  });
  expect(
    captureBulkStatusPreview(
      Array.from({ length: 1001 }, (_, index) => entry(index + 1)),
      'completed',
    ),
  ).toMatchObject({
    ok: false,
    reason: 'too_many_targets',
  });
});

test('a selection, loaded status, requested status, or locale change retires a review', () => {
  const snapshot = [{ subjectId: id(1), state: 'reading', revision: 2, changeKey: 'change-1' }];
  const signature = bulkStatusSelectionSignature(snapshot, 'completed');

  expect(bulkStatusReviewMatches(signature, snapshot, 'completed', 'en', 'en', true)).toBe(true);
  expect(bulkStatusReviewMatches(signature, snapshot, 'reading', 'en', 'en', true)).toBe(false);
  expect(
    bulkStatusReviewMatches(signature, [{ ...snapshot[0]!, subjectId: id(2) }], 'completed', 'en', 'en', true),
  ).toBe(false);
  expect(
    bulkStatusReviewMatches(signature, [{ ...snapshot[0]!, state: 'completed' }], 'completed', 'en', 'en', true),
  ).toBe(false);
  expect(bulkStatusReviewMatches(signature, snapshot, 'completed', 'en', 'fr', true)).toBe(false);
  expect(bulkStatusReviewMatches(signature, snapshot, 'completed', 'en', 'en', false)).toBe(false);
});

test('an uncertain confirmation reuses the retained sender, headers, body, and idempotency key', async () => {
  const captured = captureBulkStatusPreview([entry(1)], 'completed');
  if (!captured.ok) throw new Error('Expected a preview manifest');
  const nativeOperation = (phase: string) => ({ id: 'operation-1', phase }) as unknown as BulkStatusOperation;
  const calls: BulkStatusConfirmCall[] = [];
  let attempt = 0;
  const sender: BulkStatusSender = {
    preview: async () => nativeOperation('preview'),
    confirm: async (call) => {
      calls.push(call);
      if (++attempt === 1) throw new Error('response lost');
      return nativeOperation('queued');
    },
    read: async () => ({ operation: nativeOperation('queued'), outcomes: [] }),
  };
  const manifest = createBulkStatusManifest(
    captured,
    { authorization: 'Bearer owner', cookie: 'session=owner', 'x-csrf-token': 'csrf-owner' },
    'owner',
    sender,
  );
  const confirm = () => manifest.sender.confirm({ ...manifest.confirm, operationId: 'operation-1' });

  await expect(confirm()).rejects.toThrow('response lost');
  await confirm();

  expect(manifest.sender).toBe(sender);
  expect(calls).toHaveLength(2);
  expect(calls[0]!.headers).toBe(manifest.confirm.headers);
  expect(calls[1]!.headers).toBe(manifest.confirm.headers);
  expect(calls.map(({ body }) => body)).toEqual([manifest.confirm.body, manifest.confirm.body]);
  expect(calls.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
    manifest.confirm.idempotencyKey,
    manifest.confirm.idempotencyKey,
  ]);
  expect(calls[0]!.headers).toEqual({
    authorization: 'Bearer owner',
    cookie: 'session=owner',
    'x-csrf-token': 'csrf-owner',
  });
});

test('authoritative conflicts and skips stay separate from applied targets', () => {
  const outcome = (ordinal: number, subjectId: string, state: BulkStatusTargetOutcome['state']) => ({
    ordinal: String(ordinal),
    target: { family: 'subject' as const, id: subjectId },
    subjectId,
    memberId: null,
    state,
    reason: null,
    resultingMemberId: null,
  });
  const groups = groupBulkStatusOutcomes([
    outcome(0, id(1), 'applied'),
    outcome(1, id(2), 'conflict'),
    outcome(2, id(3), 'denied'),
    outcome(3, id(4), 'no_effect'),
  ]);

  expect(groups.applied.map(({ subjectId }) => subjectId)).toEqual([id(1)]);
  expect(groups.conflicts.map(({ subjectId }) => subjectId)).toEqual([id(2)]);
  expect(groups.skipped.map(({ subjectId }) => subjectId)).toEqual([id(3)]);
  expect(groups.noChange.map(({ subjectId }) => subjectId)).toEqual([id(4)]);
});

const selected: StatusSource = {
  viewer: id(100),
  current: () => true,
  choices: [completed],
  entries: [1, 2].map((n) => ({
    subjectId: id(n),
    incarnationId: id(10 + n),
    revision: 3,
    state: 'reading',
    audience: n === 1 ? 'private' : 'public',
    createdAt: '',
    updatedAt: '',
    changeKey: 'private-key',
    removeKey: 'private-key',
    subject: null,
  })),
};

test('status handoffs keep private identities local and reject unknown, repeated or unoffered choices', () => {
  const context = statusContext(selected, 'Untitled');
  const proposal = { kind: 'shelfStatus', state: completed.id, numbers: [2] };
  expect(matchesHandoff(context, proposal)).toBe(true);
  expect(JSON.stringify(context)).not.toContain(id(1));
  expect(JSON.stringify(context)).not.toContain('private');
  for (const input of [
    { ...proposal, numbers: [1, 1] },
    { ...proposal, numbers: [1, 3] },
    { ...proposal, state: 'in_progress' },
    { ...proposal, operationId: id(99) },
  ])
    expect(matchesHandoff(context, input)).toBe(false);

  const target = { subjectId: id(2), revision: 3, incarnationId: id(12) };
  const file = { format: 'rezics.shelf-status/1', targets: [target], state: completed.id, accountId: selected.viewer };
  expect(matchStatusFile(selected, file)).toEqual(proposal);
  for (const input of [
    { ...file, accountId: id(101) },
    { ...file, targets: [target, target] },
    { ...file, targets: [target, { ...target, subjectId: id(3) }] },
    { ...file, targets: [{ ...target, incarnationId: id(13) }] },
    { ...file, targets: [{ ...target, revision: 4 }] },
    { ...file, confirmed: true },
  ])
    expect(matchStatusFile(selected, input)).toBeNull();
});

const pointEntries = selected.entries
  .map((entry) => ({
    ...entry,
    subject: { id: entry.subjectId, label: 'Winter Light', type: 'schema:Book', types: ['schema:Book'], cover: null },
    stateOptions: [completed],
  }))
  .reverse();
const proposal = {
  format: 'rezics.shelf-status/1',
  accountId: selected.viewer,
  state: completed.id,
  targets: pointEntries.map(({ subjectId, revision, incarnationId }) => ({ subjectId, revision, incarnationId })),
};

test('a private file resolves only its validated identities, in file order, independently of page selection', async () => {
  const reads: string[][] = [];
  const visit = {
    viewer: selected.viewer,
    current: () => true,
    read: async (ids: string[]) => {
      reads.push(ids);
      return pointEntries;
    },
  };
  const { signal } = new AbortController();
  const first = proposal.targets[0]!;
  const oversized = new File([' '.repeat(8192), JSON.stringify(proposal)], 'large.json');
  for (const input of [
    await readStatusInput(oversized),
    { ...proposal, accountId: id(101) },
    { ...proposal, targets: [first, { ...first, revision: first.revision + 1 }] },
    { ...proposal, targets: Array.from({ length: 17 }, (_, i) => ({ ...first, subjectId: id(200 + i) })) },
    { ...proposal, confirmed: true },
  ])
    expect(await openStatusFile(input, visit, signal)).toBeNull();
  expect(reads).toEqual([]);
  const file = new File([JSON.stringify(proposal)], 'private.json');
  const draft = await openStatusFile(await readStatusInput(file), visit, signal);
  expect(reads).toEqual([[id(2), id(1)]]);
  expect(draft?.suggestion).toEqual({ kind: 'shelfStatus', state: 'completed', numbers: [1, 2] });
  expect(draft?.source.entries.map(({ audience }) => audience)).toEqual(['public', 'private']);
});

test('a missing, redirected, replaced or no longer readable file entry rejects the entire draft', async () => {
  const [first, other] = [pointEntries[0]!, pointEntries[1]!];
  const { audience: _, ...unknown } = other;
  const { signal } = new AbortController();
  let live = true;
  const load = (entries: StatusEntry[] | null) =>
    openStatusFile(proposal, { viewer: selected.viewer, current: () => live, read: async () => entries }, signal);
  for (const rows of [
    null,
    [first],
    [other, first],
    [first, unknown],
    [first, { ...other, revision: 4 }],
    [first, { ...other, incarnationId: id(42) }],
    [first, { ...other, subject: first.subject }],
    [first, { ...other, stateOptions: [] }],
  ])
    expect(await load(rows)).toBeNull();
  const pending = load(pointEntries);
  live = false;
  expect(await pending).toBeNull();
});

test('a subset needs its exact pending native preview and the same current audience, incarnation and revision', () => {
  const target = statusTarget(selected.entries[1]!);
  const selection = { state: completed.id, targets: [target] };
  expect(matchesStatusTargets(selection.targets, selected.entries)).toBe(false);
  const operation = {
    id: id(50),
    phase: 'preview',
    action: 'set_status',
    selectionKind: 'explicit',
    selectionComplete: true,
    cancelRequested: false,
    state: completed.id,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    counts: { targets: 1, pending: 1 },
  } as BulkStatusOperation;
  const row: BulkStatusTargetOutcome = {
    ordinal: '0',
    target: { family: 'subject', id: target.subjectId },
    subjectId: target.subjectId,
    memberId: null,
    state: 'pending',
    reason: null,
    resultingMemberId: null,
    deletion: null,
    memberDeletion: null,
  };
  const fresh = {
    ...target,
    inventory: {
      title: 'Winter Light',
      subjectId: target.subjectId,
      type: 'schema:Book',
      edition: '',
      status: target.state,
      added: '',
      finished: '',
      lastActivity: '',
    },
  };
  const result = { operation, outcomes: [row] };
  expect(matchesStatusPreview(selection, operation.id, result, [fresh])).toBe(true);
  expect(
    matchesStatusPreview(selection, operation.id, result, [
      { ...fresh, inventory: { ...fresh.inventory, status: 'changed' } },
    ]),
  ).toBe(false);
  expect(matchesStatusPreview(selection, operation.id, { operation, outcomes: [row, row] }, [fresh])).toBe(false);
  const exact = pointEntries[0]!;
  const fromFile = { ...selection, file: { ...selected, entries: pointEntries, read: async () => [exact] } };
  expect(matchesStatusPreview(fromFile, operation.id, result, [exact])).toBe(true);
  expect(matchesStatusPreview(fromFile, operation.id, result, pointEntries)).toBe(false);
  for (const change of [{ audience: 'private' as const }, { incarnationId: id(42) }, { revision: 4 }]) {
    expect(matchesStatusPreview(selection, operation.id, result, [{ ...fresh, ...change }])).toBe(false);
    expect(matchesStatusPreview(fromFile, operation.id, result, [{ ...exact, ...change }])).toBe(false);
  }
  for (const change of [{ state: 'completed' }, { stateOptions: [] }, { subject: pointEntries[1]!.subject }])
    expect(matchesStatusPreview(fromFile, operation.id, result, [{ ...exact, ...change }])).toBe(false);
  const expired = { ...result, operation: { ...operation, expiresAt: new Date(0).toISOString() } };
  expect(matchesStatusPreview(fromFile, operation.id, expired, [exact])).toBe(false);
});
