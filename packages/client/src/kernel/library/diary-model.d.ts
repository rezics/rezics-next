import type { ProgressSessionJournal, ProgressSessionJournalAssessment } from './progress-model.ts';
/** Compact private occurrence; identifiers are retained native facts, never catalogue disclosure. */
export type DiaryOccurrence = {
    id: string;
    subjectId: string;
    versionSubjectId: string | null;
    state: 'active' | 'completed' | 'abandoned';
    revision: number;
    recordedStartedAt: string;
    recordedCompletedAt: string | null;
    /** Read from the installed journal owner; unknown dates stay null, with their original precision. */
    reportedDates: ({
        availability: 'available';
    } & Pick<ProgressSessionJournal, 'revision' | 'startDate' | 'finishDate'>) | {
        availability: 'unavailable';
    };
    /** Omitted when the optional assessment columns or their meaning are unsupported. Null units are a clear. */
    assessment?: ProgressSessionJournalAssessment;
    subject: DiarySubject | null;
    versionSubject: DiarySubject | null;
};
/** A bounded, authorized label only; full catalogue and accepted progress meaning belong to detail. */
export type DiarySubject = {
    id: string;
    label: string | null;
    language: string | null;
};
/** An omitted month selects the whole year; unallocated selects only year precision. */
export type DiaryFilter = {
    year: number;
    month?: number | 'unallocated';
};
export type DiaryQuery = {
    limit?: number;
    cursor?: string;
    /** Start a fresh window at this retained occurrence in the selected period. Exclusive with cursor. */
    startAt?: string;
    year?: number;
    month?: number | 'unallocated';
};
export type DiaryPage = {
    occurrences: DiaryOccurrence[];
    order: 'recorded_started_desc_id_desc';
    /** Present for reported-year navigation, comparable with the summary revision. */
    currentness?: {
        state: 'snapshot';
        revision: string;
    };
    next: string | null;
    /** Retain until leaving the journey, including on the final page, for explicit cancellation. */
    continuation: string | null;
    expiresAt: string | null;
};
export declare const DIARY_LIMIT = 25;
export declare const DIARY_LIFETIME_MS: number;
export declare const DIARY_PAYLOAD_BYTES = 65536;
