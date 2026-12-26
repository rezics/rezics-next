import type { Json, JsonInput, Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    session_id: string;
    change_no: number;
    intent: JsonInput;
    time: string;
    transaction_id: string;
};
export type Row = {
    route: number;
    sessionId: string;
    changeNo: number;
    intent: Json;
    recordedAt: string;
    transactionId: string;
};
export type QueryError = import("reylo").QueryError<"postgres">;
export declare const sql: "INSERT INTO library.progress_change\n  (route, session_id, change_no, intent, recorded_at, transaction_id)\nVALUES\n  ($1, $2, $3, $4::jsonb, $5::timestamptz, $6)\nRETURNING route, session_id AS \"sessionId\", change_no AS \"changeNo\", intent, recorded_at::text AS \"recordedAt\",\n          transaction_id AS \"transactionId\";";
export declare const raw: "INSERT INTO library.progress_change\n  (route, session_id, change_no, intent, recorded_at, transaction_id)\nVALUES\n  (:route, :session_id, :change_no, :intent::jsonb, :time::timestamptz, :transaction_id)\nRETURNING route, session_id AS \"sessionId\", change_no AS \"changeNo\", intent, recorded_at::text AS \"recordedAt\",\n          transaction_id AS \"transactionId\";\n";
export declare const params: readonly ["route", "session_id", "change_no", "intent", "time", "transaction_id"];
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
 * INSERT INTO library.progress_change
 *   (route, session_id, change_no, intent, recorded_at, transaction_id)
 * VALUES
 *   (:route, :session_id, :change_no, :intent::jsonb, :time::timestamptz, :transaction_id)
 * RETURNING route, session_id AS "sessionId", change_no AS "changeNo", intent, recorded_at::text AS "recordedAt",
 *           transaction_id AS "transactionId";
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const progressStoreChangeAppend: Query<{
    route: number;
    session_id: string;
    change_no: number;
    intent: JsonInput;
    time: string;
    transaction_id: string;
}, {
    route: number;
    sessionId: string;
    changeNo: number;
    intent: Json;
    recordedAt: string;
    transactionId: string;
}, "one", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * INSERT INTO library.progress_change
     *   (route, session_id, change_no, intent, recorded_at, transaction_id)
     * VALUES
     *   ($1, $2, $3, $4::jsonb, $5::timestamptz, $6)
     * RETURNING route, session_id AS "sessionId", change_no AS "changeNo", intent, recorded_at::text AS "recordedAt",
     *           transaction_id AS "transactionId";
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default progressStoreChangeAppend;
