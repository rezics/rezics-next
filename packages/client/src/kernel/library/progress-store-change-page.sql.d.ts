import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    session_id: string;
    after_change_no: number;
    has_cursor: boolean;
    limit: number;
};
export type Row = {
    route: number;
    sessionId: string;
    changeNo: number;
    intent: Json;
    recordedAt: string;
    transactionId: string;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "WITH args AS NOT MATERIALIZED (\n  SELECT $1::integer AS route,\n         $2::uuid AS session_id,\n         $3::integer AS after_change_no,\n         $4::boolean AS has_cursor,\n         $5::integer AS page_limit\n)\nSELECT change.route,\n       change.session_id AS \"sessionId\",\n       change.change_no AS \"changeNo\",\n       CASE WHEN jsonb_typeof(change.intent) = 'object' THEN change.intent - 'archiveRecovery' ELSE change.intent END AS intent,\n       change.recorded_at::text AS \"recordedAt\",\n       change.transaction_id AS \"transactionId\"\nFROM library.progress_change AS change\nCROSS JOIN args\nWHERE change.route = args.route\n  AND change.session_id = args.session_id\n  AND (NOT args.has_cursor OR change.change_no > args.after_change_no)\nORDER BY change.change_no\nLIMIT (SELECT page_limit FROM args);";
export declare const raw: "WITH args AS NOT MATERIALIZED (\n  SELECT :route::integer AS route,\n         :session_id::uuid AS session_id,\n         :after_change_no::integer AS after_change_no,\n         :has_cursor::boolean AS has_cursor,\n         :limit::integer AS page_limit\n)\nSELECT change.route,\n       change.session_id AS \"sessionId\",\n       change.change_no AS \"changeNo\",\n       CASE WHEN jsonb_typeof(change.intent) = 'object' THEN change.intent - 'archiveRecovery' ELSE change.intent END AS intent,\n       change.recorded_at::text AS \"recordedAt\",\n       change.transaction_id AS \"transactionId\"\nFROM library.progress_change AS change\nCROSS JOIN args\nWHERE change.route = args.route\n  AND change.session_id = args.session_id\n  AND (NOT args.has_cursor OR change.change_no > args.after_change_no)\nORDER BY change.change_no\nLIMIT (SELECT page_limit FROM args);\n";
export declare const params: readonly ["route", "session_id", "after_change_no", "has_cursor", "limit"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "route";
            decode(value: string): number;
        }, {
            readonly name: "sessionId";
            decode(value: string): string;
        }, {
            readonly name: "changeNo";
            decode(value: string): number;
        }, {
            readonly name: "intent";
            decode(value: string): Json;
        }, {
            readonly name: "recordedAt";
            decode(value: string): string;
        }, {
            readonly name: "transactionId";
            decode(value: string): string;
        }];
    };
}
/**
 * ```sql
 * WITH args AS NOT MATERIALIZED (
 *   SELECT :route::integer AS route,
 *          :session_id::uuid AS session_id,
 *          :after_change_no::integer AS after_change_no,
 *          :has_cursor::boolean AS has_cursor,
 *          :limit::integer AS page_limit
 * )
 * SELECT change.route,
 *        change.session_id AS "sessionId",
 *        change.change_no AS "changeNo",
 *        CASE WHEN jsonb_typeof(change.intent) = 'object' THEN change.intent - 'archiveRecovery' ELSE change.intent END AS intent,
 *        change.recorded_at::text AS "recordedAt",
 *        change.transaction_id AS "transactionId"
 * FROM library.progress_change AS change
 * CROSS JOIN args
 * WHERE change.route = args.route
 *   AND change.session_id = args.session_id
 *   AND (NOT args.has_cursor OR change.change_no > args.after_change_no)
 * ORDER BY change.change_no
 * LIMIT (SELECT page_limit FROM args);
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const progressStoreChangePage: Query<{
    route: number;
    session_id: string;
    after_change_no: number;
    has_cursor: boolean;
    limit: number;
}, {
    route: number;
    sessionId: string;
    changeNo: number;
    intent: Json;
    recordedAt: string;
    transactionId: string;
}, "many", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * WITH args AS NOT MATERIALIZED (
     *   SELECT $1::integer AS route,
     *          $2::uuid AS session_id,
     *          $3::integer AS after_change_no,
     *          $4::boolean AS has_cursor,
     *          $5::integer AS page_limit
     * )
     * SELECT change.route,
     *        change.session_id AS "sessionId",
     *        change.change_no AS "changeNo",
     *        CASE WHEN jsonb_typeof(change.intent) = 'object' THEN change.intent - 'archiveRecovery' ELSE change.intent END AS intent,
     *        change.recorded_at::text AS "recordedAt",
     *        change.transaction_id AS "transactionId"
     * FROM library.progress_change AS change
     * CROSS JOIN args
     * WHERE change.route = args.route
     *   AND change.session_id = args.session_id
     *   AND (NOT args.has_cursor OR change.change_no > args.after_change_no)
     * ORDER BY change.change_no
     * LIMIT (SELECT page_limit FROM args);
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default progressStoreChangePage;
