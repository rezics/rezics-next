import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
    digests: string[];
};
export type Row = {
    digest: string;
    body: Json;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "SELECT digest, body\nFROM semantic.definition_release\nWHERE route = 0 AND digest = ANY($1::text[])\nORDER BY digest\nLIMIT 50;";
export declare const raw: "SELECT digest, body\nFROM semantic.definition_release\nWHERE route = 0 AND digest = ANY(:digests::text[])\nORDER BY digest\nLIMIT 50;\n";
export declare const params: readonly ["digests"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "digest";
            decode(value: string): string;
        }, {
            readonly name: "body";
            decode(value: string): Json;
        }];
        readonly ordered: true;
    };
}
/**
 * ```sql
 * SELECT digest, body
 * FROM semantic.definition_release
 * WHERE route = 0 AND digest = ANY(:digests::text[])
 * ORDER BY digest
 * LIMIT 50;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-25
 */
declare const progressDiscoveryReleases: Query<{
    digests: string[];
}, {
    digest: string;
    body: Json;
}, "many", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * SELECT digest, body
     * FROM semantic.definition_release
     * WHERE route = 0 AND digest = ANY($1::text[])
     * ORDER BY digest
     * LIMIT 50;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default progressDiscoveryReleases;
