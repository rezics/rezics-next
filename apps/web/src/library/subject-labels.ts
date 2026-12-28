import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError, isPlatformClosedProblem } from '../session/reading-policy';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { executeSubjectLabelStep, prepareSubjectLabelStep } from './subject-label-step';
import {
  problemCode,
  refused,
  statusOf,
  type LibraryLabelSummary,
  type SubjectLabelMutationInput,
  type SubjectLabelMutationResult,
} from './subject-label-results';
import { readSubjectSlotSession, type SubjectLibraryReadIdentity } from './subject-slot';

export {
  readSubjectLabelAssignments,
  refused,
  statusOf,
  type LabelAssignment,
  type LibraryLabelSummary,
  type SubjectLabel,
  type SubjectLabelMutationInput,
  type SubjectLabelMutationResult,
} from './subject-label-results';
export { normalizeLibraryLabelName } from './subject-label-name';

/** One bounded prefix request for a settled picker value. Out-of-date input is handled by the caller. */
export async function searchSubjectLabels(input: {
  client: KernelClient;
  request: Request;
  sessionEnv: Partial<SessionEnv>;
  query: string;
  cursor?: string;
}): Promise<{
  provenance?: SubjectLibraryReadIdentity & { query: string; cursor?: string };
  labels: LibraryLabelSummary[];
  next?: string | null;
  reason?: string;
  state: 'loaded' | 'closed' | 'signed-out' | 'unavailable';
}> {
  const identity = await readSubjectSlotSession(input.request, input.sessionEnv);
  if (identity.state !== 'signed-in')
    return { labels: [], state: identity.state === 'signed-out' ? 'signed-out' : 'unavailable' };
  const provenance = {
    viewer: identity.subject,
    csrfToken: identity.csrfToken,
    query: input.query,
    ...(input.cursor ? { cursor: input.cursor } : {}),
  };
  try {
    const result = await input.client.libraryLabels.get({
      query: { q: input.query, limit: 20, ...(input.cursor ? { cursor: input.cursor } : {}) },
      headers: { authorization: identity.authorization },
    });
    if (!result.error && result.data && statusOf(result) !== undefined && statusOf(result)! < 400)
      return { labels: result.data.labels, next: result.data.next, state: 'loaded', provenance };
    if (isPlatformClosedProblem(statusOf(result), result.error?.value))
      return { labels: [], state: 'closed', provenance };
    const reason = problemCode(result);
    return { labels: [], state: 'unavailable', provenance, ...(reason !== undefined ? { reason } : {}) };
  } catch (error) {
    return { labels: [], state: isPlatformClosedError(error) ? 'closed' : 'unavailable', provenance };
  }
}

/** Makes one assignment or one removal/restore command; undo revisions always come from the response header. */
export async function applySubjectLabelMutation(
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: SubjectLabelMutationInput,
  client: KernelClient,
): Promise<SubjectLabelMutationResult> {
  try {
    const stale = await prepareSession(request, sessionEnv);
    const authorization = viewerCredential(request);
    if (stale || !authorization) return { ok: false, reason: 'signed-out' };
    if (input.intent === 'label-step') return await executeSubjectLabelStep(request, sessionEnv, input, client);
    if (input.intent === 'create-and-assign' || input.intent === 'capture-assign')
      return await prepareSubjectLabelStep(request, sessionEnv, input, client);
    const headers = { authorization, 'idempotency-key': JSON.stringify(input.idempotencyKey) };
    if (input.intent === 'assign') {
      const assigned = await client
        .libraryLabels({ id: input.labelId })
        .$assign.post({ subjectId: input.subjectId }, { headers });
      if (assigned.error || !assigned.data || (statusOf(assigned) ?? 500) >= 400)
        return refused(assigned, input.intent);
      return { ok: true, assignment: assigned.data.assignment };
    }
    if (!Number.isSafeInteger(input.revision) || input.revision < 1 || !input.assignmentId)
      return { ok: false, reason: 'unavailable' };
    const body = { subjectId: input.subjectId, assignmentId: input.assignmentId, revision: input.revision };
    if (input.intent === 'unassign') {
      const removed = await client.libraryLabels({ id: input.labelId }).$unassign.post(body, { headers });
      if (removed.error || !removed.data?.deleted || statusOf(removed) === undefined || statusOf(removed)! >= 400)
        return refused(removed, input.intent);
      const header = removed.response?.headers.get('Library-Label-Assignment-Revision');
      const restoreRevision = header && /^[1-9]\d*$/.test(header) ? Number(header) : NaN;
      if (!Number.isSafeInteger(restoreRevision) || restoreRevision < 1) return { ok: false, reason: 'unavailable' };
      return { ok: true, assignment: { id: input.assignmentId, revision: input.revision }, restoreRevision };
    }
    const restored = await client.libraryLabels({ id: input.labelId }).$restoreAssignment.post(body, { headers });
    if (restored.error || !restored.data || (statusOf(restored) ?? 500) >= 400) return refused(restored, input.intent);
    return { ok: true, assignment: restored.data.assignment };
  } catch (error) {
    return { ok: false, reason: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}

/** Resolves a plain HTML add form to the same normalized catalogue and assignment commands. */
export async function assignSubjectLabelByName(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: { subjectId: string; name: string },
): Promise<SubjectLabelMutationResult> {
  return applySubjectLabelMutation(
    request,
    sessionEnv,
    {
      intent: 'create-and-assign',
      subjectId: input.subjectId,
      name: input.name,
      createKey: crypto.randomUUID(),
      idempotencyKey: crypto.randomUUID(),
    },
    client,
  );
}
