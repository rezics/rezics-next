export type ImportDateSessionIdentity = { readonly sessionId: string; readonly subjectId: string; readonly versionSubjectId: string | null; readonly startedAt: string; readonly transactionId: string; };
export type ImportDateField = 'finishDate' | 'startDate';
export type ImportDateAction = 'adopt' | 'clear';
export type ImportDateFieldReview = { readonly field: ImportDateField; readonly sourceState: ImportDateSourceState; readonly precision: ImportDateSource['precision']; readonly action: ImportDateAction | null; readonly current: import('@rezics/progress').ProgressSessionJournalDate | null; readonly proposed: import('@rezics/progress').ProgressSessionJournalDate | null; readonly status: 'not-selected' | 'ready' | 'clear' | 'already-equal' | 'missing' | 'unknown' | 'invalid' | 'unsupported'; };
export type ImportDateFieldOutcome = { readonly field: ImportDateField; readonly status: 'applied' | 'cleared' | 'already-equal' | 'not-selected' | 'missing' | 'unknown' | 'invalid' | 'unsupported' | 'stale' | 'failed' | 'unattempted'; };
export type ImportDateSourceState = 'invalid' | 'missing' | 'unknown' | 'unsupported' | 'value';
export type ImportDateSource = { readonly state: ImportDateSourceState; readonly date: import('@rezics/progress').ProgressSessionJournalDate | null; readonly precision: 'year' | 'month' | 'day' | null; };
