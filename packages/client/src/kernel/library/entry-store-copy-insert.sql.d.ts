import type { Json, JsonInput, Query, QueryColumns } from "reylo";
export type Params = {
    time: string;
    library_profile_pin?: JsonInput;
    route: number;
    copy_id: string;
    account_id: string;
    subject_id: string;
    status: string;
    location?: string | null;
    source?: string | null;
    acquired_on?: string | null;
    disposed_on?: string | null;
    note?: string | null;
    transaction_id: string;
    kind?: string | null;
    media_condition?: JsonInput;
    packaging_condition?: JsonInput;
    platform_id?: string | null;
    external_item_id?: string | null;
    platform_account?: string | null;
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
export declare const sql: "WITH input AS (\n  SELECT $1::timestamptz AS time, $2::jsonb AS pin\n)\nINSERT INTO library.copy\n  (route, copy_id, account_id, subject_id, status, location, source, acquired_on, disposed_on, note, revision,\n   created_at, updated_at, transaction_id, kind, library_profile_pin, kind_profile_pin, status_profile_pin,\n   media_condition, packaging_condition, platform_id, external_item_id, platform_account)\nSELECT $3, $4, $5, $6, $7, $8::text, $9::text,\n       $10::date, $11::date, $12::text, 1, input.time, input.time,\n       $13, $14::text, input.pin, input.pin, input.pin,\n       $15::jsonb, $16::jsonb,\n       $17::uuid, $18::text, $19::text\nFROM input\nRETURNING route, copy_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\", kind, status, location, source,\n          platform_id AS \"platformId\", external_item_id AS \"externalItemId\", platform_account AS \"platformAccount\",\n          acquired_on::text AS \"acquiredOn\", disposed_on::text AS \"disposedOn\", note, revision,\n          created_at::text AS \"createdAt\", updated_at::text AS \"updatedAt\", transaction_id AS \"transactionId\",\n          media_condition AS \"mediaCondition\", packaging_condition AS \"packagingCondition\";";
export declare const raw: "WITH input AS (\n  SELECT :time::timestamptz AS time, :library_profile_pin::nullable(jsonb) AS pin\n)\nINSERT INTO library.copy\n  (route, copy_id, account_id, subject_id, status, location, source, acquired_on, disposed_on, note, revision,\n   created_at, updated_at, transaction_id, kind, library_profile_pin, kind_profile_pin, status_profile_pin,\n   media_condition, packaging_condition, platform_id, external_item_id, platform_account)\nSELECT :route, :copy_id, :account_id, :subject_id, :status, :location::nullable(text), :source::nullable(text),\n       :acquired_on::nullable(date), :disposed_on::nullable(date), :note::nullable(text), 1, input.time, input.time,\n       :transaction_id, :kind::nullable(text), input.pin, input.pin, input.pin,\n       :media_condition::nullable(jsonb), :packaging_condition::nullable(jsonb),\n       :platform_id::nullable(uuid), :external_item_id::nullable(text), :platform_account::nullable(text)\nFROM input\nRETURNING route, copy_id AS id, account_id AS \"accountId\", subject_id AS \"subjectId\", kind, status, location, source,\n          platform_id AS \"platformId\", external_item_id AS \"externalItemId\", platform_account AS \"platformAccount\",\n          acquired_on::text AS \"acquiredOn\", disposed_on::text AS \"disposedOn\", note, revision,\n          created_at::text AS \"createdAt\", updated_at::text AS \"updatedAt\", transaction_id AS \"transactionId\",\n          media_condition AS \"mediaCondition\", packaging_condition AS \"packagingCondition\";\n";
export declare const params: readonly ["time", "library_profile_pin", "route", "copy_id", "account_id", "subject_id", "status", "location", "source", "acquired_on", "disposed_on", "note", "transaction_id", "kind", "media_condition", "packaging_condition", "platform_id", "external_item_id", "platform_account"];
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
 * WITH input AS (
 *   SELECT :time::timestamptz AS time, :library_profile_pin::nullable(jsonb) AS pin
 * )
 * INSERT INTO library.copy
 *   (route, copy_id, account_id, subject_id, status, location, source, acquired_on, disposed_on, note, revision,
 *    created_at, updated_at, transaction_id, kind, library_profile_pin, kind_profile_pin, status_profile_pin,
 *    media_condition, packaging_condition, platform_id, external_item_id, platform_account)
 * SELECT :route, :copy_id, :account_id, :subject_id, :status, :location::nullable(text), :source::nullable(text),
 *        :acquired_on::nullable(date), :disposed_on::nullable(date), :note::nullable(text), 1, input.time, input.time,
 *        :transaction_id, :kind::nullable(text), input.pin, input.pin, input.pin,
 *        :media_condition::nullable(jsonb), :packaging_condition::nullable(jsonb),
 *        :platform_id::nullable(uuid), :external_item_id::nullable(text), :platform_account::nullable(text)
 * FROM input
 * RETURNING route, copy_id AS id, account_id AS "accountId", subject_id AS "subjectId", kind, status, location, source,
 *           platform_id AS "platformId", external_item_id AS "externalItemId", platform_account AS "platformAccount",
 *           acquired_on::text AS "acquiredOn", disposed_on::text AS "disposedOn", note, revision,
 *           created_at::text AS "createdAt", updated_at::text AS "updatedAt", transaction_id AS "transactionId",
 *           media_condition AS "mediaCondition", packaging_condition AS "packagingCondition";
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-19
 */
declare const entryStoreCopyInsert: Query<{
    time: string;
    library_profile_pin?: JsonInput;
    route: number;
    copy_id: string;
    account_id: string;
    subject_id: string;
    status: string;
    location?: string | null;
    source?: string | null;
    acquired_on?: string | null;
    disposed_on?: string | null;
    note?: string | null;
    transaction_id: string;
    kind?: string | null;
    media_condition?: JsonInput;
    packaging_condition?: JsonInput;
    platform_id?: string | null;
    external_item_id?: string | null;
    platform_account?: string | null;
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
}, "one", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * WITH input AS (
     *   SELECT $1::timestamptz AS time, $2::jsonb AS pin
     * )
     * INSERT INTO library.copy
     *   (route, copy_id, account_id, subject_id, status, location, source, acquired_on, disposed_on, note, revision,
     *    created_at, updated_at, transaction_id, kind, library_profile_pin, kind_profile_pin, status_profile_pin,
     *    media_condition, packaging_condition, platform_id, external_item_id, platform_account)
     * SELECT $3, $4, $5, $6, $7, $8::text, $9::text,
     *        $10::date, $11::date, $12::text, 1, input.time, input.time,
     *        $13, $14::text, input.pin, input.pin, input.pin,
     *        $15::jsonb, $16::jsonb,
     *        $17::uuid, $18::text, $19::text
     * FROM input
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
export default entryStoreCopyInsert;
