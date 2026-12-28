import { formatJournalDate, type ProgressSessionJournalDate } from '@rezics/progress';
import type { JournalCommandResult, JournalReadResult } from '../activity/private-diary/occurrence-server';
import { progressAddressId } from '../activity/progress/progress-address';
import type { CurrentViewerProgressIndex } from '../activity/progress/progress-server';
import type { VndbVisit } from '../personal-list-import/visit';
import type { Decision } from './decisions';
import { GOODREADS_PAGE_SIZE } from './limits';
import type { GoodreadsPort } from './port';
import type { dateSource } from './progress-file';

export type Receipt = Extract<Decision, { kind: 'retained' | 'applied' }>;
export type DateSource = ReturnType<typeof dateSource>;
export type Correction = {
  sessionId: string;
  key: string;
  body: { revision: number; finishDate: ProgressSessionJournalDate };
};
export type DateHistory = {
  list: (subjectId: string, visit: VndbVisit) => Promise<CurrentViewerProgressIndex>;
  journal: (sessionId: string, visit: VndbVisit) => Promise<JournalReadResult>;
  correct: (command: Correction, visit: VndbVisit, current: () => boolean) => Promise<JournalCommandResult>;
};

const history: DateHistory = {
  async list(subjectId, visit) {
    const { readCurrentViewerProgressIndex } = await import('../activity/progress/progress-server');
    return readCurrentViewerProgressIndex({ data: { subjectId, state: 'completed' }, signal: visit.controller.signal });
  },
  async journal(sessionId, visit) {
    const { readOccurrenceJournal } = await import('../activity/private-diary/occurrence-server');
    return readOccurrenceJournal({ data: { sessionId }, signal: visit.controller.signal });
  },
  async correct(command, visit, current) {
    const { correctOccurrenceJournal } = await import('../activity/private-diary/occurrence-server');
    if (!current()) return { kind: 'retired' };
    return correctOccurrenceJournal({
      headers: { 'x-csrf-token': visit.csrfToken },
      data: { viewer: visit.subject, csrfToken: visit.csrfToken, ...command },
      signal: visit.controller.signal,
    });
  },
};

export type Reading = {
  id: string;
  completedAt: string;
  revision: number;
  journalRevision: number;
  start: string;
  finish: string;
};
type Context = { port: GoodreadsPort; source: DateSource; item: Receipt; visit: VndbVisit; current: () => boolean };

export async function readReading({
  port,
  source,
  item,
  visit,
  current,
}: Context): Promise<Reading | 'multiple' | 'empty' | 'blocked'> {
  const { ordinal, targetId } = item;
  const after = Math.floor(ordinal / GOODREADS_PAGE_SIZE) * GOODREADS_PAGE_SIZE - 1;
  const preview = await port.preview({ csv: source.csv, after }, visit);
  if (!current() || preview.kind !== 'ok' || preview.value.total !== source.total || preview.value.after !== after)
    throw new Error('Preview unavailable');
  const row = preview.value.rows[ordinal - after - 1];
  const match = row?.candidates.find((candidate) => candidate.id === targetId);
  if (
    !row ||
    row.ordinal !== ordinal ||
    !source.matches(row) ||
    !row.rowToken ||
    row.match === 'incomplete' ||
    !match ||
    match.existingState !== item.stateId ||
    match.label !== item.edition.label
  )
    return 'blocked';

  const api = port.history ?? history;
  const { viewer, requested, page } = await api.list(targetId, visit);
  if (
    !current() ||
    viewer !== visit.subject ||
    requested.subjectId !== targetId ||
    requested.state !== 'completed' ||
    requested.cursor !== null ||
    !page.signedIn ||
    page.viewerState !== 'signed_in' ||
    page.addressIssue ||
    page.staleContinuation ||
    page.cursorRestarted ||
    page.admittedCursor != null ||
    page.subjectId !== targetId ||
    page.state !== 'completed'
  )
    throw new Error('Progress unavailable');
  if (page.next !== null || page.sessions.length > 1) return 'multiple';
  const session = page.sessions[0];
  if (!session) return 'empty';
  if (
    !progressAddressId.test(session.id) ||
    session.subjectId !== targetId ||
    session.versionSubjectId !== null ||
    session.state !== 'completed' ||
    !session.completedAt ||
    !Number.isFinite(Date.parse(session.completedAt)) ||
    session.meaning !== 'known' ||
    session.recordingState !== 'supported'
  )
    return 'blocked';
  const result = await api.journal(session.id, visit);
  if (
    !current() ||
    result.kind !== 'ready' ||
    result.viewer !== visit.subject ||
    result.csrfToken !== visit.csrfToken ||
    result.journal.sessionId !== session.id
  )
    throw new Error('Journal unavailable');
  const { revision, startDate, finishDate } = result.journal;
  if (!Number.isSafeInteger(revision) || revision < 0) return 'blocked';
  return {
    id: session.id,
    completedAt: session.completedAt,
    revision: session.revision,
    journalRevision: revision,
    start: formatJournalDate(startDate),
    finish: formatJournalDate(finishDate),
  };
}

export type Recovery = { review: Reading; command: Correction; acknowledged: boolean; attempted: boolean };
export type Result = 'changed' | 'uncertain' | 'acknowledged' | 'verified' | 'observed';

// Never rebase a pending correction. A fresh observation after a lost response can show the
// desired date, but cannot attribute it to this request. An acknowledged retry is read-only.
export async function saveReading(ctx: Context, pending: Recovery): Promise<Result> {
  const { review, command } = pending;
  const day = formatJournalDate(command.body.finishDate);
  const sameSession = (row: Reading | null) =>
    row &&
    row.id === review.id &&
    row.revision === review.revision &&
    row.completedAt === review.completedAt &&
    row.start === review.start;

  try {
    if (!pending.acknowledged) {
      const fresh = await readReading(ctx);
      if (typeof fresh === 'string' || !sameSession(fresh) || !ctx.current()) return 'changed';
      if (fresh.finish === day) return 'observed';
      if (fresh.finish || fresh.journalRevision !== review.journalRevision) return 'changed';
      pending.attempted = true;
      const result = await (ctx.port.history ?? history).correct(command, ctx.visit, ctx.current);
      if (result.kind === 'uncertain' || !ctx.current()) return 'uncertain';
      if (result.kind !== 'saved' && result.kind !== 'acknowledged') return 'changed';
      pending.acknowledged = true;
    }
    const checked = await readReading(ctx);
    return typeof checked !== 'string' &&
      sameSession(checked) &&
      checked.journalRevision === review.journalRevision + 1 &&
      checked.finish === day
      ? 'verified'
      : 'changed';
  } catch {
    return pending.acknowledged ? 'acknowledged' : pending.attempted ? 'uncertain' : 'changed';
  }
}
