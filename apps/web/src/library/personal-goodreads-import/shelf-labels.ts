import { readShelfLabelAssignment, readSubjectLabelPage } from '../labels-actions';
import type { VndbVisit } from '../personal-list-import/visit';
import { inspectShelfLabel, labelReviewSkip, type ShelfAssignmentRead } from '../shelf/shelf-label-request';
import { mutateSubjectLabelAction } from '../subject-slot-actions';
import type { LibraryLabelSummary } from '../subject-labels.ts';
import { GOODREADS_PAGE_SIZE } from './limits';
import type { GoodreadsPort } from './port';
import type { Receipt, SourceEvidence } from './progress-file';

export type ShelfContext = {
  source: SourceEvidence;
  shelf: string;
  label: LibraryLabelSummary;
  visit: VndbVisit;
  port: GoodreadsPort;
  current: () => boolean;
};
export type LabelRow = {
  item: Receipt;
  status: 'add' | 'present' | 'capacity' | 'changed' | 'failed' | 'unsent' | 'unknown' | 'verify' | 'assigned';
  key?: string;
  assignmentId?: string;
};

async function currentLabel({ current, label, visit }: ShelfContext) {
  if (!current()) return false;
  // The exact normalized label sorts first in a literal prefix lookup.
  const result = await readSubjectLabelPage({ data: { query: label.name }, signal: visit.controller.signal });
  const seen = result.provenance;
  return (
    current() &&
    result.state === 'loaded' &&
    seen?.viewer === visit.subject &&
    seen.csrfToken === visit.csrfToken &&
    seen.query === label.name &&
    !seen.cursor &&
    result.labels.some((row) => row.id === label.id && row.name === label.name && row.revision === label.revision)
  );
}

async function membership({ current, visit, label }: ShelfContext, subjectId: string): Promise<ShelfAssignmentRead> {
  const unavailable = { ok: false, reason: 'unavailable' } as const;
  if (!current()) return unavailable;
  const result = await readShelfLabelAssignment({
    data: { subjectId, labelId: label.id },
    signal: visit.controller.signal,
  });
  if (!current() || result.state !== 'loaded') return unavailable;
  const { provenance, assignment, full } = result;
  if (
    provenance.viewer !== visit.subject ||
    provenance.csrfToken !== visit.csrfToken ||
    provenance.subjectId !== subjectId ||
    provenance.labelId !== label.id ||
    (assignment !== null && (!assignment.id || !Number.isSafeInteger(assignment.revision) || assignment.revision < 1))
  )
    return unavailable;
  return { ok: true, assignment, full };
}

// Only request source pages represented in this selection. A choice survives neither
// an incomplete catalogue window nor a changed Library state.
async function available(ctx: ShelfContext, items: Receipt[]) {
  const { source, shelf, port, current, visit } = ctx;
  const valid = new Set<number>();
  const pages = new Set(items.map((item) => Math.floor(item.ordinal / GOODREADS_PAGE_SIZE) * GOODREADS_PAGE_SIZE));
  for (const start of pages) {
    if (!current()) break;
    const reply = await port.preview({ csv: source.csv, after: start - 1 }, visit);
    if (!current() || reply.kind !== 'ok' || reply.value.after !== start - 1 || reply.value.total !== source.total)
      throw new Error('Preview unavailable');
    for (const item of items) {
      const row = reply.value.rows[item.ordinal - start];
      if (
        !row ||
        row.ordinal !== item.ordinal ||
        !source.matches(row) ||
        !row.rowToken ||
        (row.match !== 'exact' && row.match !== 'multiple') ||
        !source.shelves.get(item.ordinal)?.includes(shelf)
      )
        continue;
      if (
        row.candidates.some(
          (candidate) =>
            candidate.id === item.targetId &&
            candidate.label === item.edition.label &&
            candidate.existingState === item.stateId,
        )
      )
        valid.add(item.ordinal);
    }
  }
  return valid;
}

export async function reviewLabels(ctx: ShelfContext, items: Receipt[]): Promise<LabelRow[]> {
  if (
    !items.length ||
    items.length > GOODREADS_PAGE_SIZE ||
    new Set(items.map((item) => item.targetId)).size !== items.length
  )
    return [];
  const valid = await available(ctx, items);
  if (!(await currentLabel(ctx))) return items.map((item) => ({ item, status: 'changed' }));
  const reads = await inspectShelfLabel(
    items.filter((item) => valid.has(item.ordinal)).map((item) => item.targetId),
    ctx.label.id,
    ctx.current,
    (id) => membership(ctx, id),
    () => {},
  );
  return items.map((item) => {
    if (!valid.has(item.ordinal)) return { item, status: 'changed' };
    const seen = reads?.get(item.targetId);
    if (!seen?.ok) return { item, status: 'failed' };
    const skip = labelReviewSkip('assign', seen);
    if (skip) return { item, status: skip.status === 'present' ? 'present' : 'capacity' };
    return { item, status: 'add', key: crypto.randomUUID() };
  });
}

// An uncertain retry can address only this tuple with this key. Once a receipt is
// available, retry only the observation. Never replay siblings or overwrite removals.
export async function assignLabel(ctx: ShelfContext, row: LabelRow): Promise<LabelRow> {
  const { item, key } = row;
  const { label, current, visit } = ctx;
  const subjectId = item.targetId;
  let interrupted: LabelRow['status'] = row.status === 'unknown' || row.status === 'verify' ? row.status : 'failed';
  let assignmentId = row.assignmentId;
  try {
    if (!key || !(await available(ctx, [item])).has(item.ordinal) || !(await currentLabel(ctx)))
      return { ...row, status: 'changed' };
    const read = await membership(ctx, subjectId);
    if (!read.ok || !current()) return { ...row, status: interrupted };
    if (assignmentId) return { ...row, status: read.assignment?.id === assignmentId ? 'assigned' : 'changed' };
    if (read.assignment) return { ...row, status: 'present' };
    if (read.full) return { ...row, status: 'capacity' };
    interrupted = 'unknown';
    const result = await mutateSubjectLabelAction({
      data: { intent: 'assign', subjectId, labelId: label.id, idempotencyKey: key },
      headers: { 'x-csrf-token': visit.csrfToken },
      signal: visit.controller.signal,
    });
    if (!current()) return { ...row, status: 'unknown' };
    if (!result.ok)
      return {
        ...row,
        status: result.reason === 'capacity' ? 'capacity' : result.reason === 'unavailable' ? 'unknown' : 'changed',
      };
    if (!result.assignment?.id || !(result.assignment.revision > 0)) return { ...row, status: 'unknown' };
    assignmentId = result.assignment.id;
    interrupted = 'verify';
    const checked = await membership(ctx, subjectId);
    return {
      ...row,
      assignmentId,
      status: !checked.ok ? 'verify' : checked.assignment?.id === assignmentId ? 'assigned' : 'changed',
    };
  } catch {
    return { ...row, ...(assignmentId && { assignmentId }), status: interrupted };
  }
}
