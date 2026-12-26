export type Entry = Omit<EntryRow, 'incarnationId' | 'route' | 'state'> & { state: EntryState; incarnationId?: string | null; };
export type EntryRow = { route: number; accountId: string; subjectId: string; requestedSubjectId: string | null; incarnationId: string | null; state: string; audience?: EntryAudience; revision: number; createdAt: string; updatedAt: string; transactionId: string; };
export type EntryState = string;
export type EntryAudience = 'private' | 'public';
