import {
  formatJournalAssessment,
  formatJournalDate,
  parseJournalAssessmentText,
  parseJournalDateText,
  parseProgressSessionJournalPatch,
  type ProgressSessionJournal,
  type ProgressSessionJournalDate,
} from '@rezics/progress';
import type { ReadingFinishInput } from '@rezics/client/reading-finish';
import type { RecordAudience } from '../../record-audience';
import type { SubjectLibraryMutation } from '../../subject-slot-contract';
import type { ProgressSessionCore } from '../progress/progress-reads';
import type { Shelf } from './port';

export type Selection = { session: ProgressSessionCore; journal: ProgressSessionJournal } | null;
export type Draft = {
  date: string;
  score: string;
  reflection: string;
  state: string;
  audience: RecordAudience;
};

export function today() {
  const now = new Date();
  return formatJournalDate({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
}

export function initialDraft(selection: Selection, shelf: Shelf | null, defaultAudience: RecordAudience): Draft {
  const journal = selection?.journal;
  const score = journal?.assessment.units;
  return {
    date: journal?.finishDate ? formatJournalDate(journal.finishDate) : selection ? today() : '',
    score: score == null ? '' : formatJournalAssessment(score),
    reflection: journal?.reflection ?? '',
    state: '',
    audience: shelf?.entry?.audience ?? defaultAudience,
  };
}

type DatedReading = ReadingFinishInput & { journal: { finishDate: ProgressSessionJournalDate } };
export type Proposal = {
  reading: DatedReading;
  versionSubject: ProgressSessionCore['versionSubject'];
  shelf?: SubjectLibraryMutation;
};
export type Issue = 'date' | 'score' | 'reflection' | 'shelf';

export function propose(subjectId: string, selection: Selection, shelf: Shelf | null, draft: Draft): Proposal | Issue {
  const finishDate = parseJournalDateText(draft.date);
  if (!finishDate) return 'date';
  const previous = selection?.journal;
  const units = draft.score ? parseJournalAssessmentText(draft.score) : null;
  if (units === null && (draft.score || previous?.assessment.units != null)) return 'score';
  const journal: DatedReading['journal'] = {
    revision: previous?.revision ?? 0,
    finishDate,
    ...(units !== null && units !== previous?.assessment.units && { assessment: { units } }),
    ...(draft.reflection !== '' && draft.reflection !== previous?.reflection && { reflection: draft.reflection }),
  };
  if (!parseProgressSessionJournalPatch(journal).ok || (!draft.reflection && previous?.reflection)) return 'reflection';
  const row = selection?.session;
  const reading: DatedReading = {
    subjectId,
    ...(row && { existing: { sessionId: row.id, revision: row.revision } }),
    ...(row?.versionSubjectId && { versionSubjectId: row.versionSubjectId }),
    keys: { start: crypto.randomUUID(), complete: crypto.randomUUID(), journal: crypto.randomUUID() },
    journal,
  };
  // Retain the selected summary for the receipt only. The command still carries just the session's exact IDs.
  const proposal = { reading, versionSubject: row?.versionSubject ?? null };
  const entry = shelf?.entry;
  if (!draft.state || (entry?.state === draft.state && entry.audience === draft.audience)) return proposal;
  if (!shelf?.stateOptions?.some((choice) => choice.id === draft.state)) return 'shelf';
  return {
    ...proposal,
    shelf: {
      subjectId,
      action: 'save',
      intent: 'entry',
      exactSubject: true,
      state: draft.state,
      audience: draft.audience,
      idempotencyKey: crypto.randomUUID(),
      ...(entry && { revision: entry.revision }),
      ...(entry?.incarnationId !== undefined && { incarnationId: entry.incarnationId }),
    },
  };
}
