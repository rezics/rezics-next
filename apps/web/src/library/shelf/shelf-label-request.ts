import type { ShelfPosition } from './entries-window-navigation';
import type { PersonalLibraryEntry } from './entries-read';
import { matchesShelfLabelIntent, type ShelfLabelIntent, type ShelfLabelOutcome } from './shelf-selection';
import type { LabelAssignment, LibraryLabelSummary } from '../subject-labels.ts';
import type { ShelfLabelTarget } from './shelf-label-selection';

export type ShelfLabelKind = 'assign' | 'unassign';
export type ShelfLabelResult = Pick<ShelfLabelOutcome, 'status' | 'reason' | 'undo' | 'currentLabelName'>;
export type ShelfLabelRequest = {
  id: string;
  kind: ShelfLabelKind;
  label: LibraryLabelSummary;
  membership?: ShelfLabelMembership;
  targets: readonly { entry: ShelfLabelIntent['entry']; title: string }[];
};
export type ShelfAssignmentRead =
  | { ok: true; full?: boolean; assignment: LabelAssignment | null }
  | { ok: false; reason: 'closed' | 'signed-out' | 'unavailable' };
export type ShelfLabelMembership = ReadonlyMap<string, ShelfAssignmentRead>;

/** Inspect one label only after explicit review, in bounded groups. Never treat a refused read as absence. */
export async function inspectShelfLabel(
  entries: readonly string[],
  labelId: string,
  current: () => boolean,
  read: (subjectId: string, labelId: string) => Promise<ShelfAssignmentRead>,
  progress: (count: number) => void,
): Promise<ShelfLabelMembership | undefined> {
  const observed = new Map<string, ShelfAssignmentRead>();
  for (let offset = 0; offset < entries.length; offset += 4) {
    if (!current()) return;
    const batch = entries.slice(offset, offset + 4);
    const results = await Promise.allSettled(batch.map((id) => read(id, labelId)));
    if (!current()) return;
    results.forEach((result, index) => {
      observed.set(batch[index]!, result.status === 'fulfilled' ? result.value : { ok: false, reason: 'unavailable' });
    });
    progress(observed.size);
  }
  return observed;
}

export function labelReviewSkip(kind: ShelfLabelKind, read: ShelfAssignmentRead): ShelfLabelResult | undefined {
  if (!read.ok) return { status: 'failed', reason: read.reason };
  if (kind === 'unassign') return read.assignment ? undefined : { status: 'unchanged' };
  if (read.assignment) return { status: 'present' };
  if (read.full) return { status: 'failed', reason: 'capacity' };
  return undefined;
}

export type ShelfLabelEntryVersion = Pick<ShelfLabelIntent['entry'], 'subjectId' | 'revision' | 'incarnationId'>;

export function matchesShelfLabelEntry(expected: ShelfLabelEntryVersion, observed: ShelfLabelEntryVersion): boolean {
  return (
    observed.subjectId === expected.subjectId &&
    observed.revision === expected.revision &&
    (observed.incarnationId ?? null) === (expected.incarnationId ?? null)
  );
}

/** Read only the selected source windows, with at most four current reads in flight. */
export async function reviewShelfLabelTargets(
  targets: readonly ShelfLabelTarget[],
  current: () => boolean,
  readPage: (position: ShelfPosition) => Promise<readonly ShelfLabelEntryVersion[] | null>,
): Promise<string[] | undefined> {
  const positions = [...new Set(targets.map(({ cursor, page }) => page ?? cursor))];
  const observed = new Map<ShelfPosition, readonly ShelfLabelEntryVersion[]>();
  for (let index = 0; index < positions.length; index += 4) {
    if (!current()) return undefined;
    const batch = positions.slice(index, index + 4);
    const pages = await Promise.allSettled(batch.map(readPage));
    if (!current()) return undefined;
    for (const [offset, result] of pages.entries())
      if (result.status === 'fulfilled' && result.value) observed.set(batch[offset]!, result.value);
  }
  return targets
    .filter(
      ({ cursor, page, entry }) =>
        typeof entry.incarnationId === 'string' &&
        observed.get(page ?? cursor)?.some((row) => matchesShelfLabelEntry(entry, row)),
    )
    .map(({ entry }) => entry.subjectId);
}

/** Copy identity values before any await; later selections and refreshed rows cannot retarget this request. */
export function captureShelfLabelEntry(entry: PersonalLibraryEntry): ShelfLabelIntent['entry'] {
  return {
    subjectId: entry.subjectId,
    revision: entry.revision,
    changeKey: entry.changeKey,
    removeKey: entry.removeKey,
    ...(entry.incarnationId === undefined ? {} : { incarnationId: entry.incarnationId }),
  };
}

/** Uses the shelf's shared mutation lease. A failed/uncertain item leaves all following targets unsent. */
export async function executeShelfLabelRequest(
  request: ShelfLabelRequest,
  controls: {
    isCurrent: () => boolean;
    entry: (subjectId: string) => ShelfLabelIntent['entry'] | undefined;
    readAssignment: (subjectId: string, labelId: string) => Promise<ShelfAssignmentRead>;
    mutate: (intent: ShelfLabelIntent) => Promise<ShelfLabelResult>;
    record: (subjectId: string, result: ShelfLabelResult) => void;
  },
): Promise<void> {
  for (const target of request.targets) {
    if (!controls.isCurrent()) return;
    const input = {
      intent: 'assign' as const,
      subjectId: target.entry.subjectId,
      labelId: request.label.id,
      expectedLabelRevision: request.label.revision,
      idempotencyKey: crypto.randomUUID(),
    };
    const intent: ShelfLabelIntent = {
      input,
      entry: target.entry,
      operationId: request.id,
      labelName: request.label.name,
    };
    const matches = () => {
      const entry = controls.entry(target.entry.subjectId);
      return !!entry && matchesShelfLabelIntent(entry, intent);
    };
    let result: ShelfLabelResult;
    if (!matches()) result = { status: 'conflicted' };
    else {
      if (request.kind === 'unassign') {
        // Never adopt a replacement assignment after confirmation.
        const read = request.membership
          ? request.membership.get(input.subjectId)
          : await controls.readAssignment(input.subjectId, input.labelId);
        if (!controls.isCurrent()) return;
        if (!read || !matches()) result = { status: 'conflicted' };
        else if (!read.ok) result = { status: 'failed', reason: read.reason };
        else if (!read.assignment) result = { status: 'unchanged' };
        else {
          intent.input = {
            subjectId: input.subjectId,
            labelId: input.labelId,
            idempotencyKey: input.idempotencyKey,
            intent: 'unassign',
            assignmentId: read.assignment.id,
            revision: read.assignment.revision,
          };
          result = await controls.mutate(intent);
        }
      } else result = await controls.mutate(intent);
    }
    if (!controls.isCurrent()) return;
    controls.record(input.subjectId, result);
    if (!['assigned', 'removed', 'unchanged'].includes(result.status)) return;
  }
}
