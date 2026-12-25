import type { ProgressSessionJournal } from '@rezics/progress';

/** A new session has an empty journal. A missing journal retires the detail route. */
export function emptyProgressJournal(sessionId: string): ProgressSessionJournal {
  return {
    sessionId,
    revision: 0,
    startDate: null,
    finishDate: null,
    reflection: null,
    assessment: { meaningRevision: 1, units: null },
  };
}
