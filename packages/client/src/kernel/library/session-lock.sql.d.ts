import type { Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    session_id: string;
};
export type Row = {
    session_id: string;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "SELECT session_id\nFROM library.progress_session\nWHERE route = $1 AND session_id = $2\nFOR UPDATE;";
export declare const raw: "SELECT session_id\nFROM library.progress_session\nWHERE route = :route AND session_id = :session_id\nFOR UPDATE;\n";
export declare const params: readonly ["route", "session_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "session_id";
            decode(value: string): string;
        }];
    };
}
/**
 * ```sql
 * SELECT session_id
 * FROM library.progress_session
 * WHERE route = :route AND session_id = :session_id
 * FOR UPDATE;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-25
 */
declare const sessionLock: Query<{
    route: number;
    session_id: string;
}, {
    session_id: string;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * SELECT session_id
     * FROM library.progress_session
     * WHERE route = $1 AND session_id = $2
     * FOR UPDATE;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default sessionLock;
