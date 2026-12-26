export type ReportTriage = { revision: number; assigneeId: string | null; offeredTo: string | null; urgent: boolean; };
export type TriageNotes = { revision: number; actorId: string; writtenAt: string; text: string; }[];
