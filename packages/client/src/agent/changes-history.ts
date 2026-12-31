import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { revisionNumber, subjectRevisionSummary } from '../subject-revisions.ts';
import { closed, id, result } from './runtime.ts';
import {
  history,
  invalidCheckpoint,
  invalidPage,
  pageLimit,
  previous,
  quiet,
  review,
  validateWindow,
} from './changes-checkpoint.ts';

const sequence = t.String({ pattern: '^(0|[1-9][0-9]{0,18})$' });
const collectionPosition = t.Object(
  {
    through: sequence,
    retained: t.Integer({ minimum: 0, maximum: 1000 }),
    unknown: t.Boolean(),
    pending: t.Optional(t.Object({ before: sequence, floor: sequence }, closed)),
  },
  closed,
);
const operations = ['added', 'deleted', 'restored', 'note_changed', 'moved', 'transferred_in', 'transferred_out'];

/** The curator history is newest first. A purge can punch a hole between two retained numbers. */
export async function collectionChanges(client: KernelClient, collectionId: string, saved: unknown) {
  const mark = previous(collectionPosition, saved);
  const pending = mark?.pending;
  const limit = mark ? pageLimit : 1;
  const page = result(
    await client.collections({ collectionId })['structure-history'].get({
      query: {
        limit,
        ...(pending && { throughChangeNo: mark!.through, beforeChangeNo: pending.before }),
      },
    }),
  );
  validateWindow(page.changes, page.next, limit);
  const through = page.basis.throughChangeNo;
  const latest = page.coverage.latestRecordedChangeNo === null ? '0' : page.coverage.latestRecordedChangeNo;
  const current = {
    through,
    retained: page.coverage.retainedChanges,
    unknown: page.basis.hadUnknownPrehistory,
  };
  if (
    page.collectionId !== collectionId ||
    !Value.Check(collectionPosition, current) ||
    !Value.Check(sequence, latest) ||
    (pending ? through !== mark!.through || BigInt(through) > BigInt(latest) : through !== latest)
  )
    invalidPage();
  if (!mark) return quiet(current, true);
  const floor = BigInt(pending?.floor ?? mark.through);
  const top = BigInt(through);
  const gap = () => review(current, 'history_gap', []);
  if (top < floor || mark.unknown !== current.unknown || (latest === mark.through && current.retained < mark.retained))
    return gap();
  if (top === floor) return quiet(current, false);
  let expected = pending ? BigInt(pending.before) - 1n : top;
  if (expected <= floor || expected > top) invalidCheckpoint();
  if (expected - floor > BigInt(current.retained)) return gap();

  const items = [];
  for (const { changeNo, operation, occurrenceId, memberRevision, recordedAt } of page.changes) {
    if (
      !Value.Check(sequence, changeNo) ||
      !Value.Check(id, occurrenceId) ||
      !Value.Check(sequence, memberRevision) ||
      !operations.includes(operation) ||
      typeof recordedAt !== 'string' ||
      !Number.isFinite(Date.parse(recordedAt))
    )
      invalidPage();
    if (BigInt(changeNo) !== expected) return gap();
    items.push({ kind: 'collection' as const, changeNo, operation, occurrenceId, memberRevision, recordedAt });
    if (--expected === floor) return history(current, true, items);
  }
  if (!page.next || !items.length) return gap();
  return history(
    { ...current, pending: { floor: floor.toString(), before: items.at(-1)!.changeNo } },
    false,
    items,
  );
}

const reverseWindow = t.Object({ before: revisionNumber, floor: revisionNumber, gap: t.Boolean() }, closed);
const subjectPosition = t.Object({ through: revisionNumber, pending: t.Optional(reverseWindow) }, closed);
const libraryPosition = t.Object({ ...subjectPosition.properties, incarnationId: t.Union([id, t.Null()]) }, closed);
type ReversePosition = Static<typeof subjectPosition>;

// The last delivered revision is exclusive. Only (floor, before) remains within the original run.
// Each call reauthorizes the selected range. No expiring cursor belongs in a durable position.
function reverseLimit(mark: ReversePosition | undefined) {
  if (!mark) return 1;
  if (!mark.pending) return pageLimit;
  const { before, floor } = mark.pending;
  if (before > mark.through || before <= floor + 1) invalidCheckpoint();
  return Math.min(pageLimit, before - floor - 1);
}

// Preserve a hole across pages and report it together with the last disclosed evidence.
// The numeric key must advance even if earlier transitions have since been pruned.
function reverseHistory<Row extends { revision: number }, Item>(
  mark: ReversePosition,
  current: { through: number; incarnationId?: string },
  rows: readonly Row[],
  next: string | null,
  gapReason: 'history_gap' | 'unrecorded_revision',
  project: (row: Row) => Item,
) {
  const { through } = current;
  const floor = mark.pending?.floor ?? mark.through;
  if (!rows.length && next) invalidPage();
  if (through === floor) return quiet(current, false);
  if (through < floor) return review(current, 'history_gap', []);
  let before = mark.pending?.before ?? through + 1;
  let gap = mark.pending?.gap ?? false;
  const items: Item[] = [];
  for (const row of rows) {
    if (!Value.Check(revisionNumber, row.revision) || row.revision >= before) invalidPage();
    if (row.revision <= floor) break;
    gap ||= row.revision !== before - 1;
    items.push(project(row));
    before = row.revision;
  }
  if (before > floor + 1 && items.length === rows.length && next)
    return history({ ...current, pending: { before, floor, gap } }, false, items);
  if (gap || before !== floor + 1) return review(current, gapReason, items);
  return history(current, true, items);
}

/** Window coverage describes this read. Only the host can accept its checkpoint. */
export type SubjectHead =
  | { through: number; window: 'baseline'; afterRevision?: never }
  | { through: number; afterRevision: number; window: 'in_progress' | 'complete' | 'gap' };

export async function subjectChanges(client: KernelClient, subjectId: string, saved: unknown) {
  const mark = previous(subjectPosition, saved);
  const pending = mark?.pending;
  const limit = reverseLimit(mark);
  const page = result(
    await client.subjects({ id: subjectId }).revisions.get({
      query: { limit, ...(pending && { beforeRevision: pending.before }) },
    }),
  );
  validateWindow(page.revisions, page.next, limit);
  const through = mark?.pending ? mark.through : page.revisions[0]?.revision;
  if (!Value.Check(revisionNumber, through)) invalidPage();
  if (!mark) return { ...quiet({ through }, true), subjectHead: { through, window: 'baseline' } as const };
  const observed = reverseHistory(mark, { through }, page.revisions, page.next, 'history_gap', (row) => {
    if (typeof row.kind !== 'string' || !row.kind) invalidPage();
    const { kind: operation, ...summary } = subjectRevisionSummary(row);
    return { kind: 'subject' as const, operation, ...summary };
  });
  const subjectHead: SubjectHead = {
    through,
    afterRevision: pending?.floor ?? mark.through,
    window: !observed.end ? 'in_progress' : observed.state === 'review' ? 'gap' : 'complete',
  };
  return { ...observed, subjectHead };
}

/** Entries also advance for edits outside state history. Show recorded transitions and flag any missing revisions. */
export async function libraryChanges(client: KernelClient, subjectId: string, saved: unknown) {
  const mark = previous(libraryPosition, saved);
  const limit = reverseLimit(mark);
  const seek = mark?.pending
    ? { beforeRevision: mark.pending.before, incarnationId: mark.incarnationId ?? invalidCheckpoint() }
    : {};
  const page = result(await client.libraryEntries({ subjectId })['state-history'].get({ query: { limit, ...seek } }));
  validateWindow(page.changes, page.next, limit);
  const { incarnationId, currentRevision } = page;
  const live = { through: currentRevision, incarnationId };
  if (
    !Value.Check(libraryPosition, live) ||
    !['complete', 'partial', 'unknown'].includes(page.coverage) ||
    (!incarnationId && page.changes.length) ||
    (!page.changes.length && page.next)
  )
    invalidPage();
  if (!mark) return quiet(live, true, incarnationId ? 'history' : 'head');
  if (!incarnationId || incarnationId !== mark.incarnationId) return review(live, 'entry_identity', []);
  if (mark.pending && currentRevision < mark.through) invalidPage();
  // A new edit can land while this window is paused. Complete through its original head first.
  const current = { through: mark.pending ? mark.through : currentRevision, incarnationId };
  return reverseHistory(mark, current, page.changes, page.next, 'unrecorded_revision', (row) => {
    const { revision, beforeState, afterState } = row;
    if (typeof afterState !== 'string' || (beforeState !== null && typeof beforeState !== 'string')) invalidPage();
    return {
      kind: 'library' as const,
      incarnationId,
      revision,
      beforeState,
      afterState,
      profileChanged: !Value.Equal(row.beforeProfilePin, row.afterProfilePin),
    };
  });
}

const sessionState = t.Union([t.Literal('active'), t.Literal('completed'), t.Literal('abandoned'), t.Literal('retired')]);
export type ProgressHead = { revision: number; state: Static<typeof sessionState> };
const progressPosition = t.Object(
  {
    through: revisionNumber,
    pending: t.Optional(t.Object({ after: revisionNumber, gap: t.Boolean(), state: sessionState }, closed)),
  },
  closed,
);

/** Start from the last acknowledged revision, never from the oldest intent. Bound a run even under new writes. */
export async function progressChanges(client: KernelClient, sessionId: string, saved: unknown) {
  const mark = previous(progressPosition, saved);
  const session = client.progressSessions({ sessionId });
  const { progressSession: head } = result(await session.get({ query: { view: 'BASIC' } }));
  if (head.id !== sessionId || !Value.Check(revisionNumber, head.revision) || !Value.Check(sessionState, head.state))
    invalidPage();
  const through = mark?.pending ? mark.through : head.revision;
  const state = mark?.pending?.state ?? head.state;
  const current = { through };
  if (!mark) return quiet(current, true);
  let after = mark.pending?.after ?? mark.through;
  if (through < after || through > head.revision) return review({ through: head.revision }, 'history_gap', []);
  if (through === after) return quiet(current, false);
  const limit = Math.min(pageLimit, through - after);
  const page = result(await session.changes.get({ query: { afterRevision: after, limit } }));
  validateWindow(page.changes, page.next, limit);
  let gap = mark.pending?.gap ?? false;
  const items = [];
  for (const { id: changeId, revision, intent } of page.changes) {
    if (changeId !== sessionId + ':' + revision || !Value.Check(revisionNumber, revision) || revision <= after)
      invalidPage();
    if (revision > through) break;
    gap ||= revision !== after + 1;
    const key = { kind: 'progress' as const, revision };
    if ('add' in intent || 'remove' in intent) {
      const added = 'add' in intent ? intent.add : [];
      const removed = intent.remove ?? [];
      if (!Array.isArray(added) || !Array.isArray(removed)) invalidPage();
      items.push({ ...key, operation: 'units' as const, added: added.length, removed: removed.length });
    } else if ('lifecycle' in intent) {
      if (intent.lifecycle !== 'reopen' && intent.lifecycle !== 'retire') invalidPage();
      items.push({ ...key, operation: intent.lifecycle });
    } else if ('amount' in intent || 'clear' in intent || 'locator' in intent) {
      const operation = 'amount' in intent ? 'amount' : 'clear' in intent ? 'clear' : 'position';
      items.push({ ...key, operation });
    } else invalidPage();
    after = revision;
  }
  if (after < through && page.next && items.length === page.changes.length) {
    if (!items.length) invalidPage();
    return history({ through, pending: { after, gap, state } }, false, items);
  }
  if (gap || after !== through)
    return { ...review(current, 'unrecorded_revision', items), progressHead: { revision: through, state } };
  return history(current, true, items);
}
