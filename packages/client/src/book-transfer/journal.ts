import { formatJournalDate, parseProgressSessionJournalPatch } from '@rezics/progress';
import type { KernelClient } from '../index.ts';
import { finishReading } from '../reading-finish.ts';
import { bookCommandKey } from './key.ts';
import { BookTransferError, transport, type BookJournal } from './review.ts';

export type BookHistoryResult = {
  outcome: 'verified' | 'present' | 'conflict' | 'refused';
  sessionId: string | null;
};

const held: BookHistoryResult = { outcome: 'conflict', sessionId: null };

function read<T>(reply: { data: T | null; status: number; headers: ResponseInit['headers'] }): T {
  if (reply.status !== 200 || !reply.data)
    throw new BookTransferError(reply.status, new Headers(reply.headers).get('retry-after'));
  return reply.data;
}

/** Do not infer a reading from a shelf, attach to an arbitrary session or replace a journal field. */
export async function importBookJournal(
  client: KernelClient,
  subjectId: string,
  input: BookJournal,
): Promise<BookHistoryResult> {
  const { finishDate, startDate, reflection, units, complete } = input;
  const body = {
    revision: 0,
    ...(finishDate && { finishDate }),
    ...(startDate && { startDate }),
    ...(reflection !== null && { reflection }),
    ...(units !== null && { assessment: { units } }),
  };
  if (
    !finishDate?.day ||
    !parseProgressSessionJournalPatch(body).ok ||
    (startDate && (!startDate.day || formatJournalDate(startDate) > formatJournalDate(finishDate)))
  )
    return held;
  // A reading stored on a work can name this edition as its version. Check again on every resume.
  const page = read(
    await client.progressSessions.get({
      query: { subjectId, limit: 2, view: 'BASIC', checkHistory: 'VERSION' },
      fetch: transport,
    }),
  );
  if (page.hasVersionHistory !== false || page.next !== null || page.progressSessions.length > 1) return held;
  const session = page.progressSessions[0];
  if (
    session &&
    (session.subjectId !== subjectId ||
      session.versionSubjectId !== null ||
      (session.state !== 'active' && session.state !== 'completed'))
  )
    return held;

  // A previous transfer or a manual reading may already cover the day. A separately
  // approved score or reflection can then fill only an empty slot on this exact day.
  if (session?.state === 'completed') {
    const sessionId = session.id;
    const point = client.progressSessions({ sessionId });
    const before = read(await point.journal.get({ fetch: transport })).journal;
    if (before.sessionId !== sessionId || before.assessment.meaningRevision !== 1) return held;
    if (before.finishDate) {
      const original = read(
        await point.get({ query: { view: 'BASIC', presentation: 'FULL' }, fetch: transport }),
      ).progressSession;
      if (
        original.id !== sessionId ||
        original.subjectId !== subjectId ||
        original.versionSubjectId !== null ||
        original.revision !== session.revision ||
        original.state !== 'completed' ||
        !original.completedAt ||
        original.presentation?.meaning !== 'known' ||
        original.presentation.recording.state !== 'supported'
      )
        return held;
      if (
        formatJournalDate(before.finishDate) !== formatJournalDate(finishDate) ||
        (startDate && formatJournalDate(startDate) !== formatJournalDate(before.startDate)) ||
        (units !== null && before.assessment.units !== null && before.assessment.units !== units) ||
        (reflection !== null && before.reflection !== null && before.reflection !== reflection)
      )
        return held;
      const supplements = {
        ...(units !== null && before.assessment.units === null && { assessment: { units } }),
        ...(reflection !== null && before.reflection === null && { reflection }),
      };
      if (!Object.keys(supplements).length) return { outcome: 'present', sessionId };
      const patch = { revision: before.revision, onlyIfNoOtherHistory: true as const, ...supplements };
      const key = await bookCommandKey('supplement', subjectId, sessionId, JSON.stringify(patch));
      const saved = await point.journal.patch(patch, {
        headers: { 'idempotency-key': JSON.stringify(key) },
        fetch: transport,
      });
      if (saved.status === 409 || saved.status === 422) return held;
      const receipt = read(saved).journal;
      const after = read(await point.journal.get({ fetch: transport })).journal;
      const current = read(await point.get({ query: { view: 'BASIC' }, fetch: transport })).progressSession;
      if (
        receipt.sessionId !== sessionId ||
        !receipt.changed ||
        receipt.revision !== before.revision + 1 ||
        after.assessment.meaningRevision !== 1 ||
        after.sessionId !== sessionId ||
        after.revision !== receipt.revision ||
        current.id !== sessionId ||
        current.state !== 'completed' ||
        current.subjectId !== subjectId ||
        current.revision !== session.revision ||
        formatJournalDate(after.finishDate) !== formatJournalDate(finishDate) ||
        (units !== null && after.assessment.units !== units) ||
        (reflection !== null && after.reflection !== reflection)
      )
        return held;
      return { outcome: 'verified', sessionId };
    }
  }
  if (!complete) return held;

  // A retry that sees the interrupted active/undated session still uses the original start.
  // Only a guarded start receipt can recover that ID. Never adopt a discovered active session.
  const occurrence = [subjectId, formatJournalDate(finishDate)];
  const result = await finishReading(client, {
    subjectId,
    onlyIfNoHistory: true,
    keys: {
      start: await bookCommandKey('start', ...occurrence),
      complete: await bookCommandKey('complete', ...occurrence),
      journal: await bookCommandKey('journal', ...occurrence, JSON.stringify(body)),
    },
    journal: body,
  });
  if (result.kind === 'uncertain')
    throw new BookTransferError(
      result.retryAt === undefined ? 503 : 429,
      result.retryAt === undefined ? null : String(Math.max(1, Math.ceil((result.retryAt - Date.now()) / 1000))),
    );
  return { outcome: result.kind === 'changed' ? 'conflict' : result.kind, sessionId: result.sessionId };
}
