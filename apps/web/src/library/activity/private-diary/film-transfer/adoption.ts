import { formatJournalDate, parseJournalDateText } from '@rezics/progress';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { correctOccurrenceJournal, readOccurrenceJournal } from '../occurrence-server';
import { startProgressSession, finishProgressSession, readProgressSession } from '../../progress/progress-server';

export type Reader = { viewer: string; csrfToken: string; current: () => boolean };
export type Selection = { movie: EntityPickerSubject; version: EntityPickerSubject | undefined; date: string };
export type Target = { movieId: string; versionId: string | null; date: string };
export type Outcome = 'refused' | 'uncertain' | 'changed' | 'verified';

// UUIDv8 scoped to the viewer and source entry. Reopening the file can replay the original
// start while its native receipt exists. A changed target must conflict, never silently fork.
async function startKey(viewer: string, entry: string) {
  const source = JSON.stringify(['letterboxd/diary/start', viewer, entry]);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source)));
  bytes[6] = 0x80 | (bytes[6]! & 15);
  bytes[8] = 0x80 | (bytes[8]! & 63);
  const hex = Array.from(bytes.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export async function viewingJournal(reader: Reader, sessionId: string) {
  const result = await readOccurrenceJournal({ data: { sessionId } });
  if (
    !reader.current() ||
    result.kind !== 'ready' ||
    result.viewer !== reader.viewer ||
    result.csrfToken !== reader.csrfToken ||
    result.journal.sessionId !== sessionId
  )
    throw new Error('Unavailable');
  return result.journal;
}

/** Compare a fresh owner observation. This does not acknowledge a lost command. */
export async function matchesViewing(reader: Reader, id: string, target: Target) {
  if (!reader.current()) throw new Error('Reader changed');
  const [page, journal] = await Promise.all([readProgressSession({ data: { id } }), viewingJournal(reader, id)]);
  if (!page.signedIn || !reader.current()) throw new Error('Unavailable');
  const row = page.session;
  return (
    row.id === id &&
    row.subjectId === target.movieId &&
    row.versionSubjectId === target.versionId &&
    row.state === 'completed' &&
    formatJournalDate(journal.finishDate) === target.date
  );
}

/** A single reviewed row. Each retry resumes at the first missing receipt or read. */
export function adoptViewing(reader: Reader, entry: string, selection: Selection) {
  const { movie, version, date } = selection;
  const { viewer, csrfToken, current } = reader;
  const finishDate = parseJournalDateText(date);
  const headers = { 'x-csrf-token': csrfToken };
  const create = startKey(viewer, entry);
  const complete = crypto.randomUUID();
  const patch = crypto.randomUUID();
  let id = '';
  let checked = false;
  let completed = false;
  let patched = false;
  let attempted = false;
  let pending = false;
  async function resume(): Promise<Outcome> {
    if (pending || !current()) return 'uncertain';
    pending = true;
    try {
      if (!id) {
        const idempotencyKey = await create;
        if (!current()) return 'uncertain';
        const replay = attempted;
        attempted = true;
        const result = await startProgressSession({
          headers,
          data: {
            subjectId: movie.id,
            ...(version && { versionSubjectId: version.id }),
            mode: 'scalar_amount',
            unit: 'minute',
            idempotencyKey,
          },
        });
        if (!result.ok) return replay || result.reason === 'unavailable' ? 'uncertain' : 'refused';
        id = result.id;
      }
      if (!current()) return 'uncertain';
      // Do not adopt a later revision, even on replay after an interrupted transfer.
      if (!checked) {
        const page = await readProgressSession({ data: { id } });
        if (!current() || !page.signedIn) return 'uncertain';
        const row = page.session;
        if (
          row.id !== id ||
          row.subjectId !== movie.id ||
          row.versionSubjectId !== (version?.id ?? null) ||
          row.revision !== 1 ||
          row.state !== 'active'
        )
          return 'changed';
        checked = true;
      }
      if (!completed) {
        const result = await finishProgressSession({
          headers,
          data: {
            sessionId: id,
            revision: 1,
            action: 'complete',
            idempotencyKey: complete,
          },
        });
        if (!result.ok) return result.reason === 'unavailable' ? 'uncertain' : 'changed';
        if (result.session.id !== id || result.session.state !== 'completed') return 'changed';
        completed = true;
      }
      if (!current()) return 'uncertain';
      if (finishDate && !patched) {
        const result = await correctOccurrenceJournal({
          headers,
          data: {
            viewer,
            csrfToken,
            sessionId: id,
            key: patch,
            body: { revision: 0, finishDate },
          },
        });
        if (result.kind === 'uncertain') return 'uncertain';
        if (result.kind !== 'saved' && result.kind !== 'acknowledged') return 'changed';
        patched = true;
      }
      if (!current()) return 'uncertain';
      const target = { movieId: movie.id, versionId: version?.id ?? null, date };
      return (await matchesViewing(reader, id, target)) ? 'verified' : 'changed';
    } catch {
      return 'uncertain';
    } finally {
      pending = false;
    }
  }
  return { resume, sessionId: () => id };
}
