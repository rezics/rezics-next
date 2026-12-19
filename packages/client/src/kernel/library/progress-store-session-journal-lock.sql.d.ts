import type { Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    account_id: string;
    session_id: string;
};
export type Row = {
    sessionId: string;
    accountId: string;
    revision: number;
    startYear: number | null;
    startMonth: number | null;
    startDay: number | null;
    finishYear: number | null;
    finishMonth: number | null;
    finishDay: number | null;
    reflection: string | null;
    assessmentUnits: number | null;
    assessmentPresence: string | null;
    assessmentMeaningRevision: number;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "SELECT session_id AS \"sessionId\", account_id AS \"accountId\", journal_revision AS revision,\n       journal_start_year AS \"startYear\", journal_start_month AS \"startMonth\",\n       journal_start_day AS \"startDay\", journal_finish_year AS \"finishYear\",\n       journal_finish_month AS \"finishMonth\", journal_finish_day AS \"finishDay\",\n       journal_reflection AS reflection,\n       journal_assessment_units AS \"assessmentUnits\",\n       journal_assessment_presence AS \"assessmentPresence\",\n       journal_assessment_meaning_revision AS \"assessmentMeaningRevision\"\nFROM library.progress_session\nWHERE state <> 'retired' AND route = $1 AND account_id = $2 AND session_id = $3\nFOR UPDATE;";
export declare const raw: "SELECT session_id AS \"sessionId\", account_id AS \"accountId\", journal_revision AS revision,\n       journal_start_year AS \"startYear\", journal_start_month AS \"startMonth\",\n       journal_start_day AS \"startDay\", journal_finish_year AS \"finishYear\",\n       journal_finish_month AS \"finishMonth\", journal_finish_day AS \"finishDay\",\n       journal_reflection AS reflection,\n       journal_assessment_units AS \"assessmentUnits\",\n       journal_assessment_presence AS \"assessmentPresence\",\n       journal_assessment_meaning_revision AS \"assessmentMeaningRevision\"\nFROM library.progress_session\nWHERE state <> 'retired' AND route = :route AND account_id = :account_id AND session_id = :session_id\nFOR UPDATE;\n";
export declare const params: readonly ["route", "account_id", "session_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "sessionId";
            decode(value: string): string;
        }, {
            readonly name: "accountId";
            decode(value: string): string;
        }, {
            readonly name: "revision";
            decode(value: string): number;
        }, {
            readonly name: "startYear";
            decode(value: string): number;
        }, {
            readonly name: "startMonth";
            decode(value: string): number;
        }, {
            readonly name: "startDay";
            decode(value: string): number;
        }, {
            readonly name: "finishYear";
            decode(value: string): number;
        }, {
            readonly name: "finishMonth";
            decode(value: string): number;
        }, {
            readonly name: "finishDay";
            decode(value: string): number;
        }, {
            readonly name: "reflection";
            decode(value: string): string;
        }, {
            readonly name: "assessmentUnits";
            decode(value: string): number;
        }, {
            readonly name: "assessmentPresence";
            decode(value: string): string;
        }, {
            readonly name: "assessmentMeaningRevision";
            decode(value: string): number;
        }];
    };
}
/**
 * ```sql
 * SELECT session_id AS "sessionId", account_id AS "accountId", journal_revision AS revision,
 *        journal_start_year AS "startYear", journal_start_month AS "startMonth",
 *        journal_start_day AS "startDay", journal_finish_year AS "finishYear",
 *        journal_finish_month AS "finishMonth", journal_finish_day AS "finishDay",
 *        journal_reflection AS reflection,
 *        journal_assessment_units AS "assessmentUnits",
 *        journal_assessment_presence AS "assessmentPresence",
 *        journal_assessment_meaning_revision AS "assessmentMeaningRevision"
 * FROM library.progress_session
 * WHERE state <> 'retired' AND route = :route AND account_id = :account_id AND session_id = :session_id
 * FOR UPDATE;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-19
 */
declare const progressStoreSessionJournalLock: Query<{
    route: number;
    account_id: string;
    session_id: string;
}, {
    sessionId: string;
    accountId: string;
    revision: number;
    startYear: number | null;
    startMonth: number | null;
    startDay: number | null;
    finishYear: number | null;
    finishMonth: number | null;
    finishDay: number | null;
    reflection: string | null;
    assessmentUnits: number | null;
    assessmentPresence: string | null;
    assessmentMeaningRevision: number;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * SELECT session_id AS "sessionId", account_id AS "accountId", journal_revision AS revision,
     *        journal_start_year AS "startYear", journal_start_month AS "startMonth",
     *        journal_start_day AS "startDay", journal_finish_year AS "finishYear",
     *        journal_finish_month AS "finishMonth", journal_finish_day AS "finishDay",
     *        journal_reflection AS reflection,
     *        journal_assessment_units AS "assessmentUnits",
     *        journal_assessment_presence AS "assessmentPresence",
     *        journal_assessment_meaning_revision AS "assessmentMeaningRevision"
     * FROM library.progress_session
     * WHERE state <> 'retired' AND route = $1 AND account_id = $2 AND session_id = $3
     * FOR UPDATE;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default progressStoreSessionJournalLock;
