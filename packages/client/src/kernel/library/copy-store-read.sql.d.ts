import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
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
    kindProfilePin: Json;
    statusProfilePin: Json;
    /** Private physical media observation with its exact accepting profile pin; SQL NULL means not recorded. */
    mediaCondition: Json;
    /** Private physical packaging observation with its exact accepting profile pin; SQL NULL means not recorded. */
    packagingCondition: Json;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "SELECT copy_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\", kind, status, location, source,\n       platform_id AS \"platformId\", external_item_id AS \"externalItemId\", platform_account AS \"platformAccount\",\n       acquired_on::text AS \"acquiredOn\", disposed_on::text AS \"disposedOn\", note, revision,\n       created_at::text AS \"createdAt\", updated_at::text AS \"updatedAt\", transaction_id AS \"transactionId\",\n       library_profile_pin AS \"libraryProfilePin\", kind_profile_pin AS \"kindProfilePin\",\n       status_profile_pin AS \"statusProfilePin\", media_condition AS \"mediaCondition\",\n       packaging_condition AS \"packagingCondition\"\nFROM library.copy\nWHERE deletion_id IS NULL AND route = $1 AND copy_id = $2 AND account_id = $3;";
export declare const raw: "SELECT copy_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\", kind, status, location, source,\n       platform_id AS \"platformId\", external_item_id AS \"externalItemId\", platform_account AS \"platformAccount\",\n       acquired_on::text AS \"acquiredOn\", disposed_on::text AS \"disposedOn\", note, revision,\n       created_at::text AS \"createdAt\", updated_at::text AS \"updatedAt\", transaction_id AS \"transactionId\",\n       library_profile_pin AS \"libraryProfilePin\", kind_profile_pin AS \"kindProfilePin\",\n       status_profile_pin AS \"statusProfilePin\", media_condition AS \"mediaCondition\",\n       packaging_condition AS \"packagingCondition\"\nFROM library.copy\nWHERE deletion_id IS NULL AND route = :route AND copy_id = :copy_id AND account_id = :account_id;\n";
export declare const params: readonly ["route", "copy_id", "account_id"];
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
            readonly name: "kindProfilePin";
            decode(value: string): Json;
        }, {
            readonly name: "statusProfilePin";
            decode(value: string): Json;
        }, {
            readonly name: "mediaCondition";
            decode(value: string): Json;
        }, {
            readonly name: "packagingCondition";
            decode(value: string): Json;
        }];
    };
}
/**
 * ```sql
 * SELECT copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status, location, source,
 *        platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
 *        acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
 *        created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId",
 *        library_profile_pin AS "libraryProfilePin", kind_profile_pin AS "kindProfilePin",
 *        status_profile_pin AS "statusProfilePin", media_condition AS "mediaCondition",
 *        packaging_condition AS "packagingCondition"
 * FROM library.copy
 * WHERE deletion_id IS NULL AND route = :route AND copy_id = :copy_id AND account_id = :account_id;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-19
 */
declare const copyStoreRead: Query<{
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
    kindProfilePin: Json;
    statusProfilePin: Json;
    /** Private physical media observation with its exact accepting profile pin; SQL NULL means not recorded. */
    mediaCondition: Json;
    /** Private physical packaging observation with its exact accepting profile pin; SQL NULL means not recorded. */
    packagingCondition: Json;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * SELECT copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status, location, source,
     *        platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
     *        acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
     *        created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId",
     *        library_profile_pin AS "libraryProfilePin", kind_profile_pin AS "kindProfilePin",
     *        status_profile_pin AS "statusProfilePin", media_condition AS "mediaCondition",
     *        packaging_condition AS "packagingCondition"
     * FROM library.copy
     * WHERE deletion_id IS NULL AND route = $1 AND copy_id = $2 AND account_id = $3;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default copyStoreRead;
