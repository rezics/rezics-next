import type { Query, QueryColumns } from "reylo";
export type Params = {
    time: string;
    deletion_id: string;
    route: number;
    copy_id: string;
    revision: number;
};
export type Row = {
    route: number;
    id: string;
    accountId: string;
    subjectId: string;
    kind: string | null;
    status: string;
    location: string | null;
    source: string | null;
    platformId: string | null;
    externalItemId: string | null;
    platformAccount: string | null;
    acquiredOn: string | null;
    disposedOn: string | null;
    note: string | null;
    revision: number;
    createdAt: string;
    updatedAt: string;
    transactionId: string;
};
export type QueryError = import("reylo").QueryError<"postgres">;
export declare const sql: "WITH input AS (SELECT $1::timestamptz AS time)\nUPDATE library.copy\nSET deletion_id = $2::uuid, deleted_at = input.time,\n    restore_until = input.time + interval '720 hours', revision = revision + 1\nFROM input\nWHERE route = $3::integer AND copy_id = $4::uuid AND revision = $5::integer\n  AND deletion_id IS NULL AND revision <= 2147483644\nRETURNING route, copy_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\", kind, status, location, source,\n          platform_id AS \"platformId\", external_item_id AS \"externalItemId\", platform_account AS \"platformAccount\",\n          acquired_on::text AS \"acquiredOn\", disposed_on::text AS \"disposedOn\", note, revision,\n          created_at::text AS \"createdAt\", updated_at::text AS \"updatedAt\", transaction_id AS \"transactionId\";";
export declare const raw: "WITH input AS (SELECT :time::timestamptz AS time)\nUPDATE library.copy\nSET deletion_id = :deletion_id::uuid, deleted_at = input.time,\n    restore_until = input.time + interval '720 hours', revision = revision + 1\nFROM input\nWHERE route = :route::integer AND copy_id = :copy_id::uuid AND revision = :revision::integer\n  AND deletion_id IS NULL AND revision <= 2147483644\nRETURNING route, copy_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\", kind, status, location, source,\n          platform_id AS \"platformId\", external_item_id AS \"externalItemId\", platform_account AS \"platformAccount\",\n          acquired_on::text AS \"acquiredOn\", disposed_on::text AS \"disposedOn\", note, revision,\n          created_at::text AS \"createdAt\", updated_at::text AS \"updatedAt\", transaction_id AS \"transactionId\";\n";
export declare const params: readonly ["time", "deletion_id", "route", "copy_id", "revision"];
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
            readonly name: "kind";
            decode(value: string): string;
        }, {
            readonly name: "status";
            decode(value: string): string;
        }, {
            readonly name: "location";
            decode(value: string): string;
        }, {
            readonly name: "source";
            decode(value: string): string;
        }, {
            readonly name: "platformId";
            decode(value: string): string;
        }, {
            readonly name: "externalItemId";
            decode(value: string): string;
        }, {
            readonly name: "platformAccount";
            decode(value: string): string;
        }, {
            readonly name: "acquiredOn";
            decode(value: string): string;
        }, {
            readonly name: "disposedOn";
            decode(value: string): string;
        }, {
            readonly name: "note";
            decode(value: string): string;
        }, {
            readonly name: "revision";
            decode(value: string): number;
        }, {
            readonly name: "createdAt";
            decode(value: string): string;
        }, {
            readonly name: "updatedAt";
            decode(value: string): string;
        }, {
            readonly name: "transactionId";
            decode(value: string): string;
        }];
    };
}
/**
 * ```sql
 * WITH input AS (SELECT :time::timestamptz AS time)
 * UPDATE library.copy
 * SET deletion_id = :deletion_id::uuid, deleted_at = input.time,
 *     restore_until = input.time + interval '720 hours', revision = revision + 1
 * FROM input
 * WHERE route = :route::integer AND copy_id = :copy_id::uuid AND revision = :revision::integer
 *   AND deletion_id IS NULL AND revision <= 2147483644
 * RETURNING route, copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status, location, source,
 *           platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
 *           acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
 *           created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId";
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-25
 */
declare const entryStoreCopyDelete: Query<{
    time: string;
    deletion_id: string;
    route: number;
    copy_id: string;
    revision: number;
}, {
    route: number;
    id: string;
    accountId: string;
    subjectId: string;
    kind: string | null;
    status: string;
    location: string | null;
    source: string | null;
    platformId: string | null;
    externalItemId: string | null;
    platformAccount: string | null;
    acquiredOn: string | null;
    disposedOn: string | null;
    note: string | null;
    revision: number;
    createdAt: string;
    updatedAt: string;
    transactionId: string;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * WITH input AS (SELECT $1::timestamptz AS time)
     * UPDATE library.copy
     * SET deletion_id = $2::uuid, deleted_at = input.time,
     *     restore_until = input.time + interval '720 hours', revision = revision + 1
     * FROM input
     * WHERE route = $3::integer AND copy_id = $4::uuid AND revision = $5::integer
     *   AND deletion_id IS NULL AND revision <= 2147483644
     * RETURNING route, copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status, location, source,
     *           platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
     *           acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
     *           created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId";
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default entryStoreCopyDelete;
