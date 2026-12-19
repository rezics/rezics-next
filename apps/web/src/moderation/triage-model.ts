import type { KernelClient } from '@rezics/client';

export type ModerationTasksPage = NonNullable<
  Awaited<ReturnType<KernelClient['me']['moderation-tasks']['get']>>['data']
>;
export type Triage = ModerationTasksPage['entries'][number]['triage'];
export type TriageFilter = 'urgent' | 'mine' | 'unassigned';
export type TriageCase = {
  triage?: Triage;
  notes?: { revision: number; actorId: string; writtenAt: string; text: string }[];
};

export const caseId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function triageFilter(value: unknown): { triage?: TriageFilter } {
  return value === 'urgent' || value === 'mine' || value === 'unassigned' ? { triage: value } : {};
}

export function triageCase(triage: unknown, notes?: unknown): TriageCase {
  if (triage === undefined && notes === undefined) return {};
  const state = triage as Triage;
  const account = (value: unknown) => value === null || (typeof value === 'string' && caseId.test(value));
  if (
    !state ||
    !Number.isSafeInteger(state.revision) ||
    state.revision < 0 ||
    typeof state.urgent !== 'boolean' ||
    !account(state.assigneeId) ||
    !account(state.offeredTo)
  )
    throw new Error('Invalid assignment');
  const { revision, urgent, assigneeId, offeredTo } = state;
  const result: TriageCase = { triage: { revision, urgent, assigneeId, offeredTo } };
  if (notes !== undefined) {
    if (!Array.isArray(notes) || notes.length > 10) throw new Error('Invalid moderation notes');
    result.notes = notes.map(({ revision, actorId, writtenAt, text }) => {
      if (
        !Number.isInteger(revision) ||
        revision < 1 ||
        revision > state.revision ||
        typeof actorId !== 'string' ||
        !caseId.test(actorId) ||
        typeof writtenAt !== 'string' ||
        !Number.isFinite(Date.parse(writtenAt)) ||
        typeof text !== 'string' ||
        !text.trim() ||
        Array.from(text).length > 1000
      )
        throw new Error('Invalid moderation note');
      return { revision, actorId, writtenAt, text };
    });
  }
  return result;
}
