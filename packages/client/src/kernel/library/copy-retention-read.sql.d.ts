import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
    time: string;
    route: number;
    copy_id: string;
    account_id: string;
};
export type Row = {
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
    libraryProfilePin: Json;
    deletionId: string | null;
    deletedAt: string | null;
    restoreUntil: string | null;
    expired: boolean | null;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "SELECT copy_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\", kind, status,\n       location, source, platform_id AS \"platformId\", external_item_id AS \"externalItemId\", platform_account AS \"platformAccount\",\n       acquired_on::text AS \"acquiredOn\", disposed_on::text AS \"disposedOn\", note, revision,\n       created_at::text AS \"createdAt\", updated_at::text AS \"updatedAt\", transaction_id AS \"transactionId\",\n       library_profile_pin AS \"libraryProfilePin\", deletion_id AS \"deletionId\",\n       deleted_at::text AS \"deletedAt\", restore_until::text AS \"restoreUntil\",\n       restore_until <= $1::timestamptz AS expired\nFROM library.copy\nWHERE route = $2::integer AND copy_id = $3::uuid AND account_id = $4::uuid\nFOR UPDATE;";
export declare const raw: "SELECT copy_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\", kind, status,\n       location, source, platform_id AS \"platformId\", external_item_id AS \"externalItemId\", platform_account AS \"platformAccount\",\n       acquired_on::text AS \"acquiredOn\", disposed_on::text AS \"disposedOn\", note, revision,\n       created_at::text AS \"createdAt\", updated_at::text AS \"updatedAt\", transaction_id AS \"transactionId\",\n       library_profile_pin AS \"libraryProfilePin\", deletion_id AS \"deletionId\",\n       deleted_at::text AS \"deletedAt\", restore_until::text AS \"restoreUntil\",\n       restore_until <= :time::timestamptz AS expired\nFROM library.copy\nWHERE route = :route::integer AND copy_id = :copy_id::uuid AND account_id = :account_id::uuid\nFOR UPDATE;\n";
export declare const params: readonly ["time", "route", "copy_id", "account_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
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
        }, {
            readonly name: "libraryProfilePin";
            decode(value: string): Json;
        }, {
            readonly name: "deletionId";
            decode(value: string): string;
        }, {
            readonly name: "deletedAt";
            decode(value: string): string;
        }, {
            readonly name: "restoreUntil";
            decode(value: string): string;
        }, {
            readonly name: "expired";
            decode(value: string): boolean;
        }];
    };
}
/**
 * ```sql
 * SELECT copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status,
 *        location, source, platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
 *        acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
 *        created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId",
 *        library_profile_pin AS "libraryProfilePin", deletion_id AS "deletionId",
 *        deleted_at::text AS "deletedAt", restore_until::text AS "restoreUntil",
 *        restore_until <= :time::timestamptz AS expired
 * FROM library.copy
 * WHERE route = :route::integer AND copy_id = :copy_id::uuid AND account_id = :account_id::uuid
 * FOR UPDATE;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-25
 */
declare const copyRetentionRead: Query<{
    time: string;
    route: number;
    copy_id: string;
    account_id: string;
}, {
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
    libraryProfilePin: Json;
    deletionId: string | null;
    deletedAt: string | null;
    restoreUntil: string | null;
    expired: boolean | null;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * SELECT copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status,
     *        location, source, platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
     *        acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
     *        created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId",
     *        library_profile_pin AS "libraryProfilePin", deletion_id AS "deletionId",
     *        deleted_at::text AS "deletedAt", restore_until::text AS "restoreUntil",
     *        restore_until <= $1::timestamptz AS expired
     * FROM library.copy
     * WHERE route = $2::integer AND copy_id = $3::uuid AND account_id = $4::uuid
     * FOR UPDATE;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default copyRetentionRead;
