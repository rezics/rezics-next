import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
    route: number;
    account_id: string;
};
export type Row = {
    route: number;
    accountId: string;
    kind: "actor" | "organization";
    handle: string | null;
    displayName: string | null;
    avatarUrl: string | null;
    biography: string | null;
    state: "pending" | "active" | "suspended" | "deleted";
    operatorAccountId: string | null;
    operatorVersion: string;
    controllerId: string | null;
    birthDate: string | null;
    contentPreferences: Record<string, Json>;
    suspensionReason: string | null;
    minimumAuthnEpoch: string;
    fenced: boolean;
    createdAt: number | null;
    rateTier: "ordinary" | "trusted" | "service";
    transactionId: string;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "SELECT route, account_id AS \"accountId\", kind, handle, display_name AS \"displayName\",\n       avatar_url AS \"avatarUrl\", biography, state, operator_account_id AS \"operatorAccountId\",\n       operator_relation_version::text AS \"operatorVersion\", controller_id AS \"controllerId\", to_char(birth_date, 'YYYY-MM-DD') AS \"birthDate\",\n       content_preferences AS \"contentPreferences\", suspension_reason AS \"suspensionReason\",\n       minimum_authn_epoch::text AS \"minimumAuthnEpoch\", authn_fenced AS fenced,\n       (extract(epoch FROM created_at) * 1000)::double precision AS \"createdAt\",\n       rate_tier AS \"rateTier\", transaction_id AS \"transactionId\"\nFROM access.account\nWHERE route = $1 AND account_id = $2;";
export declare const raw: "SELECT route, account_id AS \"accountId\", kind, handle, display_name AS \"displayName\",\n       avatar_url AS \"avatarUrl\", biography, state, operator_account_id AS \"operatorAccountId\",\n       operator_relation_version::text AS \"operatorVersion\", controller_id AS \"controllerId\", to_char(birth_date, 'YYYY-MM-DD') AS \"birthDate\",\n       content_preferences AS \"contentPreferences\", suspension_reason AS \"suspensionReason\",\n       minimum_authn_epoch::text AS \"minimumAuthnEpoch\", authn_fenced AS fenced,\n       (extract(epoch FROM created_at) * 1000)::double precision AS \"createdAt\",\n       rate_tier AS \"rateTier\", transaction_id AS \"transactionId\"\nFROM access.account\nWHERE route = :route AND account_id = :account_id;\n";
export declare const params: readonly ["route", "account_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "route";
            decode(value: string): number;
        }, {
            readonly name: "accountId";
            decode(value: string): string;
        }, {
            readonly name: "kind";
            decode(value: string): "actor" | "organization";
        }, {
            readonly name: "handle";
            decode(value: string): string;
        }, {
            readonly name: "displayName";
            decode(value: string): string;
        }, {
            readonly name: "avatarUrl";
            decode(value: string): string;
        }, {
            readonly name: "biography";
            decode(value: string): string;
        }, {
            readonly name: "state";
            decode(value: string): "pending" | "active" | "suspended" | "deleted";
        }, {
            readonly name: "operatorAccountId";
            decode(value: string): string;
        }, {
            readonly name: "operatorVersion";
            decode(value: string): string;
        }, {
            readonly name: "controllerId";
            decode(value: string): string;
        }, {
            readonly name: "birthDate";
            decode(value: string): string;
        }, {
            readonly name: "contentPreferences";
            decode(value: string): Record<string, Json>;
        }, {
            readonly name: "suspensionReason";
            decode(value: string): string;
        }, {
            readonly name: "minimumAuthnEpoch";
            decode(value: string): string;
        }, {
            readonly name: "fenced";
            decode(value: string): boolean;
        }, {
            readonly name: "createdAt";
            decode(value: string): number;
        }, {
            readonly name: "rateTier";
            decode(value: string): "ordinary" | "trusted" | "service";
        }, {
            readonly name: "transactionId";
            decode(value: string): string;
        }];
    };
}
/**
 * ```sql
 * SELECT route, account_id AS "accountId", kind, handle, display_name AS "displayName",
 *        avatar_url AS "avatarUrl", biography, state, operator_account_id AS "operatorAccountId",
 *        operator_relation_version::text AS "operatorVersion", controller_id AS "controllerId", to_char(birth_date, 'YYYY-MM-DD') AS "birthDate",
 *        content_preferences AS "contentPreferences", suspension_reason AS "suspensionReason",
 *        minimum_authn_epoch::text AS "minimumAuthnEpoch", authn_fenced AS fenced,
 *        (extract(epoch FROM created_at) * 1000)::double precision AS "createdAt",
 *        rate_tier AS "rateTier", transaction_id AS "transactionId"
 * FROM access.account
 * WHERE route = :route AND account_id = :account_id;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const accountRead: Query<{
    route: number;
    account_id: string;
}, {
    route: number;
    accountId: string;
    kind: "actor" | "organization";
    handle: string | null;
    displayName: string | null;
    avatarUrl: string | null;
    biography: string | null;
    state: "pending" | "active" | "suspended" | "deleted";
    operatorAccountId: string | null;
    operatorVersion: string;
    controllerId: string | null;
    birthDate: string | null;
    contentPreferences: Record<string, Json>;
    suspensionReason: string | null;
    minimumAuthnEpoch: string;
    fenced: boolean;
    createdAt: number | null;
    rateTier: "ordinary" | "trusted" | "service";
    transactionId: string;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * SELECT route, account_id AS "accountId", kind, handle, display_name AS "displayName",
     *        avatar_url AS "avatarUrl", biography, state, operator_account_id AS "operatorAccountId",
     *        operator_relation_version::text AS "operatorVersion", controller_id AS "controllerId", to_char(birth_date, 'YYYY-MM-DD') AS "birthDate",
     *        content_preferences AS "contentPreferences", suspension_reason AS "suspensionReason",
     *        minimum_authn_epoch::text AS "minimumAuthnEpoch", authn_fenced AS fenced,
     *        (extract(epoch FROM created_at) * 1000)::double precision AS "createdAt",
     *        rate_tier AS "rateTier", transaction_id AS "transactionId"
     * FROM access.account
     * WHERE route = $1 AND account_id = $2;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default accountRead;
