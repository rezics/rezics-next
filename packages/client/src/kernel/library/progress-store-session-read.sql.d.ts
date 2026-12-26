import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    session_id: string;
};
export type Row = {
    route: number;
    id: string;
    accountId: string;
    subjectId: string;
    versionSubjectId: string | null;
    mode: "scalar_amount" | "cursor_position" | "completed_units";
    unit: string;
    total: string | null;
    amount: string | null;
    locator: string | null;
    position: string | null;
    completedUnitCount: number;
    state: "active" | "completed" | "abandoned" | "retired";
    revision: number;
    startedAt: string;
    completedAt: string | null;
    transactionId: string;
    libraryProfilePin: Json;
    additionalMeasures: Json;
    hostedSource: Json;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "SELECT route, session_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\",\n       version_subject_id AS \"versionSubjectId\", mode, unit, total::text AS total, amount::text AS amount, locator,\n       position::text AS position, completed_unit_count AS \"completedUnitCount\", state, revision,\n       started_at::text AS \"startedAt\", completed_at::text AS \"completedAt\", transaction_id AS \"transactionId\",\n       library_profile_pin AS \"libraryProfilePin\", additional_measures AS \"additionalMeasures\",\n       hosted_source AS \"hostedSource\"\nFROM library.progress_session\nWHERE state <> 'retired' AND route = $1 AND session_id = $2;";
export declare const raw: "SELECT route, session_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\",\n       version_subject_id AS \"versionSubjectId\", mode, unit, total::text AS total, amount::text AS amount, locator,\n       position::text AS position, completed_unit_count AS \"completedUnitCount\", state, revision,\n       started_at::text AS \"startedAt\", completed_at::text AS \"completedAt\", transaction_id AS \"transactionId\",\n       library_profile_pin AS \"libraryProfilePin\", additional_measures AS \"additionalMeasures\",\n       hosted_source AS \"hostedSource\"\nFROM library.progress_session\nWHERE state <> 'retired' AND route = :route AND session_id = :session_id;\n";
export declare const params: readonly ["route", "session_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "route";
            decode(value: string): number;
        }, {
            readonly name: "id";
            decode(value: string): string;
        }, {
            readonly name: "accountId";
            decode(value: string): string;
        }, {
            readonly name: "subjectId";
            decode(value: string): string;
        }, {
            readonly name: "versionSubjectId";
            decode(value: string): string;
        }, {
            readonly name: "mode";
            decode(value: string): "scalar_amount" | "cursor_position" | "completed_units";
        }, {
            readonly name: "unit";
            decode(value: string): string;
        }, {
            readonly name: "total";
            decode(value: string): string;
        }, {
            readonly name: "amount";
            decode(value: string): string;
        }, {
            readonly name: "locator";
            decode(value: string): string;
        }, {
            readonly name: "position";
            decode(value: string): string;
        }, {
            readonly name: "completedUnitCount";
            decode(value: string): number;
        }, {
            readonly name: "state";
            decode(value: string): "active" | "completed" | "abandoned" | "retired";
        }, {
            readonly name: "revision";
            decode(value: string): number;
        }, {
            readonly name: "startedAt";
            decode(value: string): string;
        }, {
            readonly name: "completedAt";
            decode(value: string): string;
        }, {
            readonly name: "transactionId";
            decode(value: string): string;
        }, {
            readonly name: "libraryProfilePin";
            decode(value: string): Json;
        }, {
            readonly name: "additionalMeasures";
            decode(value: string): Json;
        }, {
            readonly name: "hostedSource";
            decode(value: string): Json;
        }];
    };
}
/**
 * ```sql
 * SELECT route, session_id AS id, account_id AS "accountId", subject_id AS "subjectId",
 *        version_subject_id AS "versionSubjectId", mode, unit, total::text AS total, amount::text AS amount, locator,
 *        position::text AS position, completed_unit_count AS "completedUnitCount", state, revision,
 *        started_at::text AS "startedAt", completed_at::text AS "completedAt", transaction_id AS "transactionId",
 *        library_profile_pin AS "libraryProfilePin", additional_measures AS "additionalMeasures",
 *        hosted_source AS "hostedSource"
 * FROM library.progress_session
 * WHERE state <> 'retired' AND route = :route AND session_id = :session_id;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const progressStoreSessionRead: Query<{
    route: number;
    session_id: string;
}, {
    route: number;
    id: string;
    accountId: string;
    subjectId: string;
    versionSubjectId: string | null;
    mode: "scalar_amount" | "cursor_position" | "completed_units";
    unit: string;
    total: string | null;
    amount: string | null;
    locator: string | null;
    position: string | null;
    completedUnitCount: number;
    state: "active" | "completed" | "abandoned" | "retired";
    revision: number;
    startedAt: string;
    completedAt: string | null;
    transactionId: string;
    libraryProfilePin: Json;
    additionalMeasures: Json;
    hostedSource: Json;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * SELECT route, session_id AS id, account_id AS "accountId", subject_id AS "subjectId",
     *        version_subject_id AS "versionSubjectId", mode, unit, total::text AS total, amount::text AS amount, locator,
     *        position::text AS position, completed_unit_count AS "completedUnitCount", state, revision,
     *        started_at::text AS "startedAt", completed_at::text AS "completedAt", transaction_id AS "transactionId",
     *        library_profile_pin AS "libraryProfilePin", additional_measures AS "additionalMeasures",
     *        hosted_source AS "hostedSource"
     * FROM library.progress_session
     * WHERE state <> 'retired' AND route = $1 AND session_id = $2;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default progressStoreSessionRead;
