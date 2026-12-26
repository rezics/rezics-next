import type { Query, QueryColumns } from "reylo";
export type Params = {
    transaction_id: string;
    route: number;
    account_id: string;
    copy_id: string;
    deletion_id: string;
    revision: number;
    time: string;
};
export type Row = {
    id: string;
};
export type QueryError = import("reylo").QueryError<"postgres">;
export declare const sql: "UPDATE library.copy\nSET deletion_id = NULL, deleted_at = NULL, restore_until = NULL,\n    revision = revision + 1, transaction_id = $1::uuid\nWHERE route = $2::integer AND account_id = $3::uuid AND copy_id = $4::uuid\n  AND deletion_id = $5::uuid AND revision = $6::integer\n  AND $7::timestamptz < restore_until\nRETURNING copy_id AS id;";
export declare const raw: "UPDATE library.copy\nSET deletion_id = NULL, deleted_at = NULL, restore_until = NULL,\n    revision = revision + 1, transaction_id = :transaction_id::uuid\nWHERE route = :route::integer AND account_id = :account_id::uuid AND copy_id = :copy_id::uuid\n  AND deletion_id = :deletion_id::uuid AND revision = :revision::integer\n  AND :time::timestamptz < restore_until\nRETURNING copy_id AS id;\n";
export declare const params: readonly ["transaction_id", "route", "account_id", "copy_id", "deletion_id", "revision", "time"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "id";
            decode(value: string): string;
        }];
    };
}
/**
 * ```sql
 * UPDATE library.copy
 * SET deletion_id = NULL, deleted_at = NULL, restore_until = NULL,
 *     revision = revision + 1, transaction_id = :transaction_id::uuid
 * WHERE route = :route::integer AND account_id = :account_id::uuid AND copy_id = :copy_id::uuid
 *   AND deletion_id = :deletion_id::uuid AND revision = :revision::integer
 *   AND :time::timestamptz < restore_until
 * RETURNING copy_id AS id;
 * ```
 *
 * Postgres reads every row of copy: no index serves its filter (account_id = :account_id) AND (deletion_id = :deletion_id) AND (revision = :revision).
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const copyRetentionRestore: Query<{
    transaction_id: string;
    route: number;
    account_id: string;
    copy_id: string;
    deletion_id: string;
    revision: number;
    time: string;
}, {
    id: string;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * UPDATE library.copy
     * SET deletion_id = NULL, deleted_at = NULL, restore_until = NULL,
     *     revision = revision + 1, transaction_id = $1::uuid
     * WHERE route = $2::integer AND account_id = $3::uuid AND copy_id = $4::uuid
     *   AND deletion_id = $5::uuid AND revision = $6::integer
     *   AND $7::timestamptz < restore_until
     * RETURNING copy_id AS id;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default copyRetentionRestore;
