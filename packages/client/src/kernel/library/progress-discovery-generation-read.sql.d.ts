import type { Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    account_id: string;
};
export type Row = {
    generation: string;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "SELECT COALESCE(\n  (SELECT generation::text FROM library.progress_discovery_generation\n   WHERE route = $1::integer AND account_id = $2::uuid),\n  '0'\n) AS generation;";
export declare const raw: "SELECT COALESCE(\n  (SELECT generation::text FROM library.progress_discovery_generation\n   WHERE route = :route::integer AND account_id = :account_id::uuid),\n  '0'\n) AS generation;\n";
export declare const params: readonly ["route", "account_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "generation";
            decode(value: string): string;
        }];
    };
}
/**
 * ```sql
 * SELECT COALESCE(
 *   (SELECT generation::text FROM library.progress_discovery_generation
 *    WHERE route = :route::integer AND account_id = :account_id::uuid),
 *   '0'
 * ) AS generation;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-25
 */
declare const progressDiscoveryGenerationRead: Query<{
    route: number;
    account_id: string;
}, {
    generation: string;
}, "one", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * SELECT COALESCE(
     *   (SELECT generation::text FROM library.progress_discovery_generation
     *    WHERE route = $1::integer AND account_id = $2::uuid),
     *   '0'
     * ) AS generation;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default progressDiscoveryGenerationRead;
