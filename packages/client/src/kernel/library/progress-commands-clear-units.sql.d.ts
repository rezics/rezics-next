import type { Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    session_id: string;
};
export type Row = never;
export type QueryError = import("reylo").QueryError<"postgres">;
export declare const sql: "-- One exact session, bounded by the native 20000-key session cap; no history scan.\nDELETE FROM library.progress_unit\nWHERE route = $1 AND session_id = $2;";
export declare const raw: "-- One exact session, bounded by the native 20000-key session cap; no history scan.\nDELETE FROM library.progress_unit\nWHERE route = :route AND session_id = :session_id;\n";
export declare const params: readonly ["route", "session_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [];
    };
}
/**
 * One exact session, bounded by the native 20000-key session cap; no history scan.
 *
 * ```sql
 * DELETE FROM library.progress_unit
 * WHERE route = :route AND session_id = :session_id;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-25
 */
declare const progressCommandsClearUnits: Query<{
    route: number;
    session_id: string;
}, never, "none", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * -- One exact session, bounded by the native 20000-key session cap; no history scan.
     * DELETE FROM library.progress_unit
     * WHERE route = $1 AND session_id = $2;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default progressCommandsClearUnits;
