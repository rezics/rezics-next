import type { Json, JsonInput, Query, QueryColumns } from "reylo";
export type Params = {
    status: string;
    location?: string | null;
    source?: string | null;
    platform_id?: string | null;
    external_item_id?: string | null;
    platform_account?: string | null;
    acquired_on?: string | null;
    disposed_on?: string | null;
    note?: string | null;
    time: string;
    transaction_id: string;
    library_profile_pin?: JsonInput;
    /** Private physical media observation with its exact accepting profile pin; SQL NULL means not recorded. */
    media_condition?: JsonInput;
    /** Private physical packaging observation with its exact accepting profile pin; SQL NULL means not recorded. */
    packaging_condition?: JsonInput;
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
    /** Private physical media observation with its exact accepting profile pin; SQL NULL means not recorded. */
    mediaCondition: Json;
    /** Private physical packaging observation with its exact accepting profile pin; SQL NULL means not recorded. */
    packagingCondition: Json;
};
export type QueryError = import("reylo").QueryError<"postgres">;
export declare const sql: "UPDATE library.copy\nSET status = $1, location = $2::text, source = $3::text,\n    platform_id = $4::uuid, external_item_id = $5::text,\n    platform_account = $6::text,\n    acquired_on = $7::date, disposed_on = $8::date,\n    note = $9::text, revision = revision + 1, updated_at = $10, transaction_id = $11,\n    status_profile_pin = COALESCE($12::jsonb, status_profile_pin),\n    media_condition = $13::jsonb,\n    packaging_condition = $14::jsonb\nWHERE deletion_id IS NULL AND route = $15 AND copy_id = $16 AND revision = $17\nRETURNING route, copy_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\", kind, status, location, source,\n          platform_id AS \"platformId\", external_item_id AS \"externalItemId\", platform_account AS \"platformAccount\",\n          acquired_on::text AS \"acquiredOn\", disposed_on::text AS \"disposedOn\", note, revision,\n          created_at::text AS \"createdAt\", updated_at::text AS \"updatedAt\", transaction_id AS \"transactionId\",\n          media_condition AS \"mediaCondition\", packaging_condition AS \"packagingCondition\";";
export declare const raw: "UPDATE library.copy\nSET status = :status, location = :location::nullable(text), source = :source::nullable(text),\n    platform_id = :platform_id::nullable(uuid), external_item_id = :external_item_id::nullable(text),\n    platform_account = :platform_account::nullable(text),\n    acquired_on = :acquired_on::nullable(date), disposed_on = :disposed_on::nullable(date),\n    note = :note::nullable(text), revision = revision + 1, updated_at = :time, transaction_id = :transaction_id,\n    status_profile_pin = COALESCE(:library_profile_pin::nullable(jsonb), status_profile_pin),\n    media_condition = :media_condition::nullable(jsonb),\n    packaging_condition = :packaging_condition::nullable(jsonb)\nWHERE deletion_id IS NULL AND route = :route AND copy_id = :copy_id AND revision = :revision\nRETURNING route, copy_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\", kind, status, location, source,\n          platform_id AS \"platformId\", external_item_id AS \"externalItemId\", platform_account AS \"platformAccount\",\n          acquired_on::text AS \"acquiredOn\", disposed_on::text AS \"disposedOn\", note, revision,\n          created_at::text AS \"createdAt\", updated_at::text AS \"updatedAt\", transaction_id AS \"transactionId\",\n          media_condition AS \"mediaCondition\", packaging_condition AS \"packagingCondition\";\n";
export declare const params: readonly ["status", "location", "source", "platform_id", "external_item_id", "platform_account", "acquired_on", "disposed_on", "note", "time", "transaction_id", "library_profile_pin", "media_condition", "packaging_condition", "route", "copy_id", "revision"];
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
 * UPDATE library.copy
 * SET status = :status, location = :location::nullable(text), source = :source::nullable(text),
 *     platform_id = :platform_id::nullable(uuid), external_item_id = :external_item_id::nullable(text),
 *     platform_account = :platform_account::nullable(text),
 *     acquired_on = :acquired_on::nullable(date), disposed_on = :disposed_on::nullable(date),
 *     note = :note::nullable(text), revision = revision + 1, updated_at = :time, transaction_id = :transaction_id,
 *     status_profile_pin = COALESCE(:library_profile_pin::nullable(jsonb), status_profile_pin),
 *     media_condition = :media_condition::nullable(jsonb),
 *     packaging_condition = :packaging_condition::nullable(jsonb)
 * WHERE deletion_id IS NULL AND route = :route AND copy_id = :copy_id AND revision = :revision
 * RETURNING route, copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status, location, source,
 *           platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
 *           acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
 *           created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId",
 *           media_condition AS "mediaCondition", packaging_condition AS "packagingCondition";
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-19
 */
declare const entryStoreCopyUpdate: Query<{
    status: string;
    location?: string | null;
    source?: string | null;
    platform_id?: string | null;
    external_item_id?: string | null;
    platform_account?: string | null;
    acquired_on?: string | null;
    disposed_on?: string | null;
    note?: string | null;
    time: string;
    transaction_id: string;
    library_profile_pin?: JsonInput;
    /** Private physical media observation with its exact accepting profile pin; SQL NULL means not recorded. */
    media_condition?: JsonInput;
    /** Private physical packaging observation with its exact accepting profile pin; SQL NULL means not recorded. */
    packaging_condition?: JsonInput;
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
    /** Private physical media observation with its exact accepting profile pin; SQL NULL means not recorded. */
    mediaCondition: Json;
    /** Private physical packaging observation with its exact accepting profile pin; SQL NULL means not recorded. */
    packagingCondition: Json;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * UPDATE library.copy
     * SET status = $1, location = $2::text, source = $3::text,
     *     platform_id = $4::uuid, external_item_id = $5::text,
     *     platform_account = $6::text,
     *     acquired_on = $7::date, disposed_on = $8::date,
     *     note = $9::text, revision = revision + 1, updated_at = $10, transaction_id = $11,
     *     status_profile_pin = COALESCE($12::jsonb, status_profile_pin),
     *     media_condition = $13::jsonb,
     *     packaging_condition = $14::jsonb
     * WHERE deletion_id IS NULL AND route = $15 AND copy_id = $16 AND revision = $17
     * RETURNING route, copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status, location, source,
     *           platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
     *           acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
     *           created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId",
     *           media_condition AS "mediaCondition", packaging_condition AS "packagingCondition";
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default entryStoreCopyUpdate;
