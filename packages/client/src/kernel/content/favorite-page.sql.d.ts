import type { Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    account_id: string;
};
export type Row = {
    id: string;
    targetFamily: "subject" | "thread" | "post" | "realm" | "zone" | "collection" | "conversation";
    targetId: string;
    audience: "public" | "private";
    note: string | null;
    createdAt: string;
    rankedAt: string;
    updatedAt: string;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "-- Seek on native timestamps. Reylo decodes them with all six fractional digits for the cursor.\nSELECT favorite_id AS id, target_family AS \"targetFamily\", target_id AS \"targetId\", audience, note,\n       created_at AS \"createdAt\", ranked_at AS \"rankedAt\", updated_at AS \"updatedAt\"\nFROM content.favorite\nWHERE route=$1 AND account_id=$2;";
export declare const raw: "-- Seek on native timestamps. Reylo decodes them with all six fractional digits for the cursor.\nSELECT favorite_id AS id, target_family AS \"targetFamily\", target_id AS \"targetId\", audience, note,\n       created_at AS \"createdAt\", ranked_at AS \"rankedAt\", updated_at AS \"updatedAt\"\nFROM content.favorite\nWHERE route=:route AND account_id=:account_id;\n";
export declare const params: readonly ["route", "account_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "id";
            decode(value: string): string;
        }, {
            readonly name: "targetFamily";
            decode(value: string): "subject" | "thread" | "post" | "realm" | "zone" | "collection" | "conversation";
        }, {
            readonly name: "targetId";
            decode(value: string): string;
        }, {
            readonly name: "audience";
            decode(value: string): "public" | "private";
        }, {
            readonly name: "note";
            decode(value: string): string;
        }, {
            readonly name: "createdAt";
            decode(value: string): string;
        }, {
            readonly name: "rankedAt";
            decode(value: string): string;
        }, {
            readonly name: "updatedAt";
            decode(value: string): string;
        }];
    };
}
/**
 * Seek on native timestamps. Reylo decodes them with all six fractional digits for the cursor.
 *
 * ```sql
 * SELECT favorite_id AS id, target_family AS "targetFamily", target_id AS "targetId", audience, note,
 *        created_at AS "createdAt", ranked_at AS "rankedAt", updated_at AS "updatedAt"
 * FROM content.favorite
 * WHERE route=:route AND account_id=:account_id;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-25
 */
declare const favoritePage: Query<{
    route: number;
    account_id: string;
}, {
    id: string;
    targetFamily: "subject" | "thread" | "post" | "realm" | "zone" | "collection" | "conversation";
    targetId: string;
    audience: "public" | "private";
    note: string | null;
    createdAt: string;
    rankedAt: string;
    updatedAt: string;
}, "many", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * -- Seek on native timestamps. Reylo decodes them with all six fractional digits for the cursor.
     * SELECT favorite_id AS id, target_family AS "targetFamily", target_id AS "targetId", audience, note,
     *        created_at AS "createdAt", ranked_at AS "rankedAt", updated_at AS "updatedAt"
     * FROM content.favorite
     * WHERE route=$1 AND account_id=$2;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default favoritePage;
