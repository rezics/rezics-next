import type { KernelClient } from '@rezics/client';
import { isPlatformClosedProblem } from '../session/reading-policy';

export type LibraryLabelSummary = NonNullable<
  Awaited<ReturnType<KernelClient['libraryLabels']['get']>>['data']
>['labels'][number];
export type SubjectLabel = { id: string; labelId: string; name: string; revision: number };
export type LabelAssignment = { id: string; revision: number };
type Result<T> = {
  status?: number;
  data?: T | null;
  error?: { status?: number; value?: unknown } | null;
  response?: Response;
};

/** Opaque command data, never a receipt or evidence that either native write completed. */
export type SubjectLabelStep = {
  kind: 'create' | 'assign';
  subjectId: string;
  name: string;
  token: string;
  label?: LibraryLabelSummary;
  created: boolean;
};

export type SubjectLabelMutationInput =
  | { intent: 'create-and-assign'; subjectId: string; name: string; createKey?: string; idempotencyKey: string }
  | { intent: 'assign'; subjectId: string; labelId: string; expectedLabelRevision: number; idempotencyKey: string }
  | { intent: 'capture-assign'; subjectId: string; labelId: string; expectedLabelRevision: number; idempotencyKey: string }
  | { intent: 'label-step'; subjectId: string; token: string }
  | {
      intent: 'unassign' | 'restore';
      subjectId: string;
      labelId: string;
      assignmentId: string;
      revision: number;
      idempotencyKey: string;
    };

export type SubjectLabelMutationResult =
  | { ok: true; assignment: LabelAssignment; label?: LibraryLabelSummary; restoreRevision?: number }
  | { ok: false; reason: 'continue'; step: SubjectLabelStep }
  | {
      ok: false;
      currentLabelName?: string;
      reason:
        | 'conflict'
        | 'capacity'
        | 'restore-stale'
        | 'restore-expired'
        | 'restore-occupied'
        | 'restore-capacity'
        | 'closed'
        | 'signed-out'
        | 'unavailable';
    };

export function statusOf(result: Result<unknown>): number | undefined {
  if (typeof result.status === 'number') return result.status;
  if (typeof result.error?.status === 'number') return result.error.status;
  return undefined;
}

export function problemCode(result: Result<unknown>): string | undefined {
  const value = result.error?.value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const body = value as { code?: unknown; value?: unknown };
  const detail = body.value && typeof body.value === 'object' ? (body.value as { code?: unknown }) : body;
  return typeof detail.code === 'string' ? detail.code : undefined;
}

export function refused(
  result: Result<unknown>,
  intent: SubjectLabelMutationInput['intent'],
): SubjectLabelMutationResult {
  const status = statusOf(result);
  const code = problemCode(result);
  if (isPlatformClosedProblem(status, result.error?.value)) return { ok: false, reason: 'closed' };
  if (code === 'conflict' && intent !== 'restore') return { ok: false, reason: 'conflict' };
  if (code === 'library_label_capacity') return { ok: false, reason: 'capacity' };
  if (intent === 'restore') {
    if (code === 'library_label_restore_stale') return { ok: false, reason: 'restore-stale' };
    if (code === 'library_label_restore_expired') return { ok: false, reason: 'restore-expired' };
    if (code === 'library_label_restore_occupied') return { ok: false, reason: 'restore-occupied' };
    if (code === 'library_label_restore_capacity') return { ok: false, reason: 'restore-capacity' };
  }
  return { ok: false, reason: 'unavailable' };
}

// The label version is independent of the assignment version, including when a create just succeeded.
export async function assignReviewedLabel(
  client: KernelClient,
  subjectId: string,
  label: Pick<LibraryLabelSummary, 'id' | 'revision'>,
  headers: { authorization: string; 'idempotency-key': string },
): Promise<SubjectLabelMutationResult> {
  if (!Number.isSafeInteger(label.revision) || label.revision < 1) return { ok: false, reason: 'conflict' };
  const assigned = await client.libraryLabels({ id: label.id }).$assign.post(
    { subjectId, expectedLabelRevision: label.revision },
    { headers },
  );
  if (!assigned.error && assigned.data && (statusOf(assigned) ?? 500) < 400)
    return { ok: true, assignment: assigned.data.assignment };
  const failure = refused(assigned, 'assign');
  if (failure.ok || failure.reason !== 'conflict') return failure;
  // Only a permitted, current shelf can supply the new name. Never rebase or retry the refused write.
  try {
    const current = await client.libraryLabelAssignments.get({
      query: { labelId: label.id, limit: 1, view: 'FULL' },
      headers: { authorization: headers.authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    if (!current.error && current.data && 'label' in current.data && current.data.label.id === label.id)
      return { ...failure, currentLabelName: current.data.label.name };
  } catch {
    // A failed optional display read cannot change a definite conflict into an unknown write.
  }
  return failure;
}

/** One complete subject assignment page; callers gate it on the assignment-list exposure. */
export async function readSubjectLabelAssignments(
  client: KernelClient,
  subjectId: string,
  authorization: string,
): Promise<SubjectLabel[]> {
  const result = await client.libraryLabelAssignments.get({
    query: { subjectId, view: 'FULL', limit: 32 },
    headers: { authorization },
  });
  if (result.error || !result.data || (statusOf(result) ?? 500) >= 400) {
    if (isPlatformClosedProblem(statusOf(result), result.error?.value)) throw new Error('library labels closed');
    throw new Error('Library label assignments could not be read');
  }
  if (result.data.next) throw new Error('Library label assignments are incomplete');
  return result.data.assignments.map((row) => {
    if (!('label' in row)) throw new Error('FULL subject labels omitted their names');
    return { id: row.id, labelId: row.labelId, name: row.label.name, revision: row.revision };
  });
}
