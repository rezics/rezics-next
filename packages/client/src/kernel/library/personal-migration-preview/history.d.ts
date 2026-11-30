import type { PoolClient } from 'pg';
import { type ArchivedProgressSession } from '../copy-archive-format.ts';
import type { ArchiveRecord } from '../library-archive.ts';
type HistoryFacts = Omit<ArchivedProgressSession, 'section' | 'subject_id_reference' | 'version_subject_id_reference' | 'revision' | 'library_profile_pin' | 'last_changed_at'> & {
    last_changed_at: string | null;
};
export type HistoryPreflightMapping = {
    ordinal: number;
    kind: 'session';
    subjectId: string;
    sessionId: string;
};
export declare function readArchivedHistory(record: ArchiveRecord): (Omit<ArchivedProgressSession, "last_changed_at"> & {
    last_changed_at: string | null;
}) | null;
export declare function readCurrentHistory(client: Pick<PoolClient, 'query'>, route: number, accountId: string, sessionId: string): Promise<HistoryFacts | null>;
export declare function historyEvidence(session: HistoryFacts): {
    sessionId: string;
    subjectId: string;
    editionId: string | null;
    startedAt: string;
    completedAt: string | null;
    lastChangedAt: string | null;
    mode: string;
    unit: string;
    total: string | null;
    amount: string | null;
    additionalMeasures: import("../copy-archive-format.ts").ArchivedProgressMeasure[] | null;
};
export type HistoryEvidence = ReturnType<typeof historyEvidence>;
export declare function validHistoryTimeline(source: HistoryFacts, now: number): boolean;
export declare function historyDifferences(source: HistoryFacts, current: HistoryFacts, targetSubjectId: string, targetEditionId: string | null): string[];
export {};
