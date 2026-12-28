import {
  applyJournalPatch,
  parseProgressSessionJournalPatch,
  sameJournalValues,
  type ProgressSessionJournalDate,
} from '@rezics/progress';
import type { KernelClient } from './index.ts';
import { decodeKernelFailure, parseRetryAfterDeadline } from './problem.ts';

export type ReadingFinishInput = {
  subjectId: string;
  versionSubjectId?: string;
  onlyIfNoHistory?: true;
  existing?: { sessionId: string; revision: number };
  keys: { start: string; complete: string; journal: string };
  journal: {
    revision: number;
    startDate?: ProgressSessionJournalDate;
    finishDate?: ProgressSessionJournalDate;
    reflection?: string;
    assessment?: { units: number };
  };
};

export type ReadingFinishResult = {
  kind: 'verified' | 'changed' | 'refused' | 'uncertain';
  step: 'start' | 'complete' | 'journal' | 'verify';
  sessionId: string | null;
  retryAt?: number;
};

const routedId = (id: unknown): id is string =>
  typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
const key = (id: unknown): id is string =>
  typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);

function only(value: unknown, fields: string[]): value is Record<string, unknown> {
  return (
    !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every((k) => fields.includes(k))
  );
}

/** Capture a reviewed intent before any request. Clearing fields belongs to the addressed journal editor. */
export function parseReadingFinishInput(value: unknown): ReadingFinishInput | null {
  if (!only(value, ['subjectId', 'versionSubjectId', 'onlyIfNoHistory', 'existing', 'keys', 'journal'])) return null;
  const { subjectId, versionSubjectId, onlyIfNoHistory, existing, keys } = value;
  if (!routedId(subjectId) || (versionSubjectId !== undefined && !routedId(versionSubjectId))) return null;
  if (onlyIfNoHistory !== undefined && (onlyIfNoHistory !== true || existing !== undefined)) return null;
  if (!only(keys, ['start', 'complete', 'journal'])) return null;
  const { start, complete, journal } = keys;
  if (!key(start) || !key(complete) || !key(journal)) return null;
  if (new Set([start, complete, journal].map((id) => id.toLowerCase())).size !== 3) return null;
  const parsed = parseProgressSessionJournalPatch(value.journal);
  if (!parsed.ok) return null;
  const { revision, startDate, finishDate, reflection, assessment } = parsed.value;
  if (startDate === null || finishDate === null || reflection === null || assessment === null) return null;
  const input: ReadingFinishInput = {
    subjectId,
    ...(versionSubjectId && { versionSubjectId }),
    ...(onlyIfNoHistory && { onlyIfNoHistory }),
    keys: { start, complete, journal },
    journal: {
      revision,
      ...(startDate && { startDate }),
      ...(finishDate && { finishDate }),
      ...(reflection !== undefined && { reflection }),
      ...(assessment && { assessment }),
    },
  };
  if (existing === undefined) return revision === 0 ? input : null;
  if (!only(existing, ['sessionId', 'revision']) || !routedId(existing.sessionId)) return null;
  const progress = existing.revision;
  if (typeof progress !== 'number' || !Number.isInteger(progress) || progress < 1 || progress >= 2_147_483_647)
    return null;
  return { ...input, existing: { sessionId: existing.sessionId, revision: progress } };
}

function data<T>(reply: { status: number; data: T | null }, status = 200): T {
  if (reply.status !== status || !reply.data) throw reply;
  return reply.data;
}

type Session = Pick<
  NonNullable<Awaited<ReturnType<KernelClient['progressSessions']['post']>>['data']>['progressSession'],
  'id' | 'subjectId' | 'versionSubjectId' | 'revision' | 'state' | 'mode' | 'unit'
>;

/**
 * One authorized reader and one confirmed occurrence. Keep the same viewer, payload and keys on
 * uncertain retries while native receipts are retained. Each step can commit independently.
 */
export async function finishReading(
  client: KernelClient,
  input: ReadingFinishInput,
  signal?: AbortSignal,
): Promise<ReadingFinishResult> {
  const approved = parseReadingFinishInput(input);
  if (!approved) return { kind: 'refused', step: 'start', sessionId: null };
  const { subjectId, versionSubjectId, onlyIfNoHistory, existing, keys, journal } = approved;
  const revision = existing?.revision ?? 1;
  const patch = Object.keys(journal).length > 1;
  const fetch = { cache: 'no-store', redirect: 'error', ...(signal && { signal }) } as const;
  const command = (id: string) => ({ headers: { 'idempotency-key': JSON.stringify(id) }, fetch });
  let sessionId = existing?.sessionId ?? null;
  let step: ReadingFinishResult['step'] = 'start';
  const outcome = (kind: ReadingFinishResult['kind']) => ({ kind, step, sessionId });
  const exact = (row: Session) =>
    row.id === sessionId &&
    row.subjectId === subjectId &&
    row.versionSubjectId === (versionSubjectId ?? null) &&
    (existing !== undefined || (row.mode === 'scalar_amount' && row.unit === 'page'));
  const active = (row: Session) => exact(row) && row.revision === revision && row.state === 'active';
  const completed = (row: Session) => exact(row) && row.revision === revision + 1 && row.state === 'completed';
  try {
    if (!sessionId) {
      const body = {
        subjectId,
        ...(versionSubjectId && { versionSubjectId }),
        ...(onlyIfNoHistory && { onlyIfNoHistory }),
        mode: 'scalar_amount',
        unit: 'page',
      } as const;
      const created = data(await client.progressSessions.post(body, command(keys.start)), 201).progressSession;
      if (!routedId(created.id)) return outcome('uncertain');
      sessionId = created.id;
      if (!active(created)) return outcome('changed');
    }

    step = 'complete';
    const session = client.progressSessions({ sessionId });
    const read = async () => data(await session.get({ query: { view: 'BASIC' }, fetch })).progressSession;
    const readJournal = async () => data(await session.journal.get({ fetch })).journal;
    const current = await read();
    // A completed row might follow a lost reply. Only the exact original command can prove it.
    if (!active(current) && !completed(current)) return outcome('changed');
    const inspectJournal = patch && active(current);
    const before = inspectJournal ? await readJournal() : null;
    if (inspectJournal && !before) return outcome('uncertain');
    if (before && (before.sessionId !== sessionId || before.revision !== journal.revision)) return outcome('changed');
    const guard = onlyIfNoHistory ? { onlyIfNoOtherHistory: true as const } : {};
    const receipt = data(await session.$complete.post({ revision, ...guard }, command(keys.complete))).progressSession;
    if (!completed(receipt)) return outcome('changed');

    if (patch) {
      step = 'journal';
      const saved = data(await session.journal.patch({ ...journal, ...guard }, command(keys.journal))).journal;
      if (
        saved.sessionId !== sessionId ||
        typeof saved.changed !== 'boolean' ||
        saved.revision !== journal.revision + Number(saved.changed)
      )
        return outcome('uncertain');
      step = 'verify';
      const after = await readJournal();
      if (
        after.sessionId !== sessionId ||
        after.revision !== saved.revision ||
        after.assessment.meaningRevision !== 1 ||
        !sameJournalValues(after, applyJournalPatch(before ?? after, journal))
      )
        return outcome('changed');
    }
    step = 'verify';
    return outcome(completed(await read()) ? 'verified' : 'changed');
  } catch (error) {
    const failure = decodeKernelFailure(error);
    const retryAt = parseRetryAfterDeadline(failure.retryAfter, Date.now());
    if (failure.kind === 'problem') {
      const { code, effect_status, retryable } = failure.problem;
      if (effect_status === 'applied' || code === 'conflict' || code === 'not_found' || code === 'idempotency_conflict')
        return outcome('changed');
      if (!retryable && effect_status !== 'unknown') return outcome('refused');
    }
    return { ...outcome('uncertain'), ...(retryAt !== undefined && { retryAt }) };
  }
}
