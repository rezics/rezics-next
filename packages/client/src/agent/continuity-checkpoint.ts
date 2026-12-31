import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { AgentError, closed, id } from './runtime.ts';

/** One host-selected task. Commit the next version and optional page atomically.
 * Compare the version under lock and call isCurrent synchronously just before commit.
 * Return false without changes on a conflict or expired approval.
 * purge removes one bounded batch at the given revoked version and returns true when empty. */
export interface ContinuityStore {
  load(): { version: number; value: unknown };
  commit(version: number, value: unknown, isCurrent: () => boolean, page?: { page: number; outcomes: unknown }): boolean;
  page(page: number): unknown;
  purge(version: number): boolean;
}

export interface ContinuitySelection {
  store: ContinuityStore;
  taskId: string;
  /** A different UUID per assignment. Never give an old host its successor's ID. */
  assistantId: string;
}

export const count = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
export const version = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
export const position = t.Integer({ minimum: 1, maximum: 20 });
export const picks = t.Array(position, { maxItems: 20, uniqueItems: true });
export const reasons = t.Array(t.Object({ position, text: t.String({ maxLength: 160, pattern: '\\S' }) }, closed), {
  maxItems: 20,
});
export const scope = t.Union([
  t.Object({ kind: t.Literal('shelf'), memoId: t.Optional(id) }, closed),
  t.Object({ kind: t.Literal('collection'), collectionId: id }, closed),
]);
export type ContinuityScope = Static<typeof scope>;

export const shelfItem = t.Object(
  {
    kind: t.Literal('shelf'),
    subjectId: id,
    revision: version,
    incarnationId: t.Union([id, t.Null()]),
    available: t.Boolean(),
  },
  closed,
);
const decimal = t.String({ pattern: '^[0-9]{1,20}$' });
export const change = t.Object(
  {
    kind: t.Literal('collection'),
    changeNo: decimal,
    occurrenceId: id,
    memberRevision: decimal,
    operation: t.Union([
      t.Literal('added'),
      t.Literal('note_changed'),
      t.Literal('moved'),
      t.Literal('deleted'),
      t.Literal('restored'),
      t.Literal('transferred_in'),
      t.Literal('transferred_out'),
    ]),
  },
  closed,
);
export const changeCheckpoint = t.String({ pattern: '^[A-Za-z0-9_-]{1,8192}$' });
const bookmark = t.Union([changeCheckpoint, t.Null()]);
const items = t.Array(t.Union([shelfItem, change]), { maxItems: 20 });
const preview = t.Object(
  {
    previewId: id,
    items,
    bookmark,
    end: t.Boolean(),
    gap: t.Boolean(),
    proposed: t.Union([picks, t.Null()]),
    reasons: t.Optional(reasons),
  },
  closed,
);
export type Preview = Static<typeof preview>;
export type Target = Preview['items'][number];

const pendingLink = t.Object(
  {
    position,
    key: id,
    expectedVersionId: id,
    effect: t.Union([t.Literal('unknown'), t.Literal('not_applied'), t.Literal('applied')]),
    retryAt: count,
  },
  closed,
);
export type PendingLink = Static<typeof pendingLink>;
export const state = t.Union([t.Literal('running'), t.Literal('paused'), t.Literal('completed'), t.Literal('cancelled')]);
const task = t.Object(
  {
    taskId: id,
    origin: t.String({ minLength: 1, maxLength: 1024 }),
    accountId: id,
    assistantId: t.Union([id, t.Null()]),
    scope,
    expiresAt: version,
    state,
    processed: count,
    selected: count,
    unavailable: count,
    uncertainLinks: count,
    pages: count,
    gaps: count,
    bookmark,
    preview: t.Union([preview, t.Null()]),
    pending: t.Union([pendingLink, t.Null()]),
  },
  closed,
);
export type Task = Static<typeof task>;

export const receipt = t.Object(
  {
    taskId: id,
    page: version,
    previewId: id,
    items,
    selected: picks,
    gap: t.Boolean(),
    shelfChange: t.Optional(t.Union([t.Literal('items'), t.Literal('end')])),
    link: t.Optional(
      t.Object(
        {
          position,
          effect: t.Union([t.Literal('applied'), t.Literal('not_applied'), t.Literal('unknown')]),
          versionId: t.Optional(id),
        },
        closed,
      ),
    ),
  },
  closed,
);
export type Receipt = Static<typeof receipt>;

export function unavailable(): never {
  throw new AgentError('Check the approved task, assignment, account and expiry in the private host.', {
    code: 'continuity_unavailable',
    next: 'check_host',
  });
}

export function changed(): never {
  throw new AgentError('The task or its approval changed. Inspect the checkpoint. A sent command can still apply.', {
    code: 'continuity_changed',
    next: 'read_state',
  });
}

export function checkPicks(targets: Target[], selected: number[]) {
  if (
    !Value.Check(picks, selected) ||
    selected.some((n) => {
      const row = targets[n - 1];
      return !row || (row.kind === 'shelf' && !row.available);
    })
  )
    throw new AgentError('Select distinct available positions in this preview.');
}

/** Only the open proposal holds private explanations. Never attach them to a receipt or pending command. */
export function checkReasons(selected: number[], notes: Static<typeof reasons>) {
  if (
    !Value.Check(reasons, notes) ||
    new Set(notes.map(({ position }) => position)).size !== notes.length ||
    notes.some(
      ({ position, text }) =>
        !selected.includes(position) || !text.isWellFormed() || /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(text),
    )
  )
    throw new AgentError('Give at most one short, single-line reason for each suggested position.');
}

export function checkTask(value: unknown): asserts value is Task {
  if (!Value.Check(task, value)) unavailable();
  const { scope, bookmark, preview, pending } = value;
  if (
    value.selected + value.unavailable > value.processed ||
    value.uncertainLinks > value.selected ||
    value.gaps > value.pages ||
    (scope.kind === 'collection' && !bookmark) ||
    (scope.kind === 'shelf' && bookmark !== null && !Value.Check(id, bookmark)) ||
    (value.state === 'completed' && preview) ||
    (pending && (!preview?.proposed?.includes(pending.position) || scope.kind !== 'shelf' || !scope.memoId))
  )
    unavailable();
  if (!preview) return;
  if (preview.proposed) checkPicks(preview.items, preview.proposed);
  if (preview.reasons)
    checkReasons(pending || value.state === 'cancelled' ? [] : (preview.proposed ?? []), preview.reasons);
  if (preview.items.some((item) => item.kind !== scope.kind)) unavailable();
  if (scope.kind === 'shelf') {
    let previous = bookmark;
    for (const item of preview.items) {
      if (item.kind !== 'shelf' || (previous && item.subjectId <= previous)) unavailable();
      previous = item.subjectId;
    }
    if (
      preview.items.length > 6 ||
      preview.gap ||
      (!preview.items.length && !preview.end) ||
      preview.bookmark !== previous
    )
      unavailable();
  } else if (
    !preview.bookmark ||
    (!preview.end && preview.bookmark === bookmark) ||
    (preview.gap && (!preview.end || preview.items.length))
  )
    unavailable();
}

const revoked = t.Object({ revoked: t.Literal(true), outstanding: t.Boolean() }, closed);

/** Offline, host only. Fence all readers before erasing any outcome pages. Keep no task identifiers. */
export function revokeContinuity(store: ContinuityStore, expectedVersion: number) {
  const { value, version } = store.load();
  if (version !== expectedVersion || !Number.isSafeInteger(version) || version < 1) changed();
  let tombstone;
  if (Value.Check(revoked, value)) tombstone = value;
  else {
    checkTask(value);
    tombstone = { revoked: true, outstanding: value.pending !== null || value.uncertainLinks > 0 };
    // Offline revocation needs only the version fence, even after access expires.
    if (!store.commit(version, tombstone, () => true)) changed();
  }
  return tombstone;
}

export function purgeContinuity(store: ContinuityStore) {
  const { value, version } = store.load();
  if (!Value.Check(revoked, value)) {
    checkTask(value);
    if (Date.now() < value.expiresAt) unavailable();
    revokeContinuity(store, version);
  }
  const current = store.load();
  if (!Value.Check(revoked, current.value)) unavailable();
  return { state: 'revoked', outstanding: current.value.outstanding, done: store.purge(current.version) } as const;
}
