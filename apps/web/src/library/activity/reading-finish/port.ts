import type { ReadingFinishInput } from '@rezics/client/reading-finish';
import type { ProgressSessionJournal } from '@rezics/progress';
import { getLocale } from '../../../paraglide/runtime.js';
import type { ExpectedReader } from '../../../session/expected-reader';
import { readLibraryEntryVisit } from '../../entry-server';
import type { SubjectReference } from '../../subject-ref';
import type { SubjectLibraryMutation, SubjectLibrarySlotData, SubjectSlotEntry } from '../../subject-slot-contract';
import { mutateSubjectLibrarySlot } from '../../subject-slot-actions';
import { readOccurrenceJournal } from '../private-diary/occurrence-server';
import type { ProgressSessionCore } from '../progress/progress-reads';
import { readCurrentViewerProgressIndex } from '../progress/progress-server';
import { saveReading, type ReadingReceipt } from './server';

export type Shelf = Pick<SubjectLibrarySlotData, 'entry' | 'entryStateLabel' | 'stateOptions'>;
export type ReadingPage = { sessions: ProgressSessionCore[]; next: string | null };
export type ReadingPort = {
  list: (cursor?: string) => Promise<ReadingPage>;
  journal: (sessionId: string) => Promise<ProgressSessionJournal>;
  shelf: () => Promise<Shelf>;
  finish: (reading: ReadingFinishInput) => Promise<ReadingReceipt>;
  change: (input: SubjectLibraryMutation) => Promise<SubjectSlotEntry | 'changed' | 'uncertain'>;
};

export function readingPort(subject: SubjectReference, expected: ExpectedReader, signal: AbortSignal): ReadingPort {
  const { id: subjectId } = subject;
  const headers = { 'x-csrf-token': expected.expectedCredential };
  const shelf = async () => {
    const result = await readLibraryEntryVisit({ data: { subjectId, locale: getLocale() }, signal });
    if (
      result.state !== 'ready' ||
      result.data.provenance?.viewer !== expected.expectedReader ||
      result.data.provenance.csrfToken !== expected.expectedCredential ||
      !result.data.entryAvailable ||
      result.subject.id !== subjectId ||
      result.subject.type !== subject.type
    )
      throw new Error('Shelf unavailable');
    return result.data;
  };
  return {
    async list(cursor) {
      const { viewer, requested, page } = await readCurrentViewerProgressIndex({
        data: { subjectId, state: 'active', ...(cursor && { cursor }) },
        signal,
      });
      if (
        viewer !== expected.expectedReader ||
        requested.cursor !== (cursor ?? null) ||
        page.subjectId !== subjectId ||
        page.state !== 'active' ||
        page.viewerState !== 'signed_in' ||
        page.staleContinuation ||
        page.cursorRestarted ||
        page.addressIssue ||
        page.sessions.some((row) => row.subjectId !== subjectId || row.state !== 'active')
      )
        throw new Error('Active readings unavailable');
      return { sessions: page.sessions, next: page.next };
    },
    async journal(sessionId) {
      const result = await readOccurrenceJournal({ data: { sessionId }, signal });
      if (
        result.kind !== 'ready' ||
        result.viewer !== expected.expectedReader ||
        result.csrfToken !== expected.expectedCredential ||
        result.journal.sessionId !== sessionId
      )
        throw new Error('Private reading unavailable');
      return result.journal;
    },
    shelf,
    finish: (reading) => saveReading({ data: { ...expected, reading }, headers, signal }),
    async change(input) {
      const result = await mutateSubjectLibrarySlot({ data: { ...input, ...expected }, headers, signal });
      if (result.result === 'unavailable') return 'uncertain';
      if (result.result !== 'saved' || !result.entry) return 'changed';
      const { entry } = await shelf();
      return entry?.subjectId === subjectId &&
        entry.revision === result.entry.revision &&
        entry.incarnationId === result.entry.incarnationId &&
        entry.audience === input.audience &&
        entry.state === input.state
        ? entry
        : 'changed';
    },
  };
}
