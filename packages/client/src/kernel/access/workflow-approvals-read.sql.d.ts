import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
    at: string;
    route: number;
    approval_id: string;
};
export type Row = {
    route: number;
    approvalId: string;
    actorId: string;
    clientId: string;
    scopes: (string | null)[];
    requestedBy: string | null;
    authnEpoch: string;
    operationKey: string;
    operation: Record<string, Json>;
    digest: string;
    createdAt: string;
    expiresAt: string;
    jwtExpiresAt: string;
    transactionId: string;
};
export type QueryError = import("reylo").QueryError<"postgres">;
export declare const sql: "WITH input AS (SELECT $1::timestamptz AS at)\nSELECT route, approval_id AS \"approvalId\", actor_id AS \"actorId\", client_id AS \"clientId\",\n       scopes, requested_by AS \"requestedBy\", authn_epoch::text AS \"authnEpoch\",\n       operation_key AS \"operationKey\", operation, digest,\n       created_at::text AS \"createdAt\", expires_at::text AS \"expiresAt\",\n       jwt_expires_at::text AS \"jwtExpiresAt\", transaction_id AS \"transactionId\"\nFROM access.workflow_approval CROSS JOIN input i\nWHERE route = $2 AND approval_id = $3\n  AND expires_at > i.at AND jwt_expires_at > i.at;";
export declare const raw: "WITH input AS (SELECT :at::timestamptz AS at)\nSELECT route, approval_id AS \"approvalId\", actor_id AS \"actorId\", client_id AS \"clientId\",\n       scopes, requested_by AS \"requestedBy\", authn_epoch::text AS \"authnEpoch\",\n       operation_key AS \"operationKey\", operation, digest,\n       created_at::text AS \"createdAt\", expires_at::text AS \"expiresAt\",\n       jwt_expires_at::text AS \"jwtExpiresAt\", transaction_id AS \"transactionId\"\nFROM access.workflow_approval CROSS JOIN input i\nWHERE route = :route AND approval_id = :approval_id\n  AND expires_at > i.at AND jwt_expires_at > i.at;\n";
export declare const params: readonly ["at", "route", "approval_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "route";
            decode(value: string): number;
        }, {
            readonly name: "approvalId";
            decode(value: string): string;
        }, {
            readonly name: "actorId";
            decode(value: string): string;
        }, {
            readonly name: "clientId";
            decode(value: string): string;
        }, {
            readonly name: "scopes";
            decode(value: string): (string | null)[];
        }, {
            readonly name: "requestedBy";
            decode(value: string): string;
        }, {
            readonly name: "authnEpoch";
            decode(value: string): string;
        }, {
            readonly name: "operationKey";
            decode(value: string): string;
        }, {
            readonly name: "operation";
            decode(value: string): Record<string, Json>;
        }, {
            readonly name: "digest";
            decode(value: string): string;
        }, {
            readonly name: "createdAt";
            decode(value: string): string;
        }, {
            readonly name: "expiresAt";
            decode(value: string): string;
        }, {
            readonly name: "jwtExpiresAt";
            decode(value: string): string;
        }, {
            readonly name: "transactionId";
            decode(value: string): string;
        }];
    };
}
/**
 * ```sql
 * WITH input AS (SELECT :at::timestamptz AS at)
 * SELECT route, approval_id AS "approvalId", actor_id AS "actorId", client_id AS "clientId",
 *        scopes, requested_by AS "requestedBy", authn_epoch::text AS "authnEpoch",
 *        operation_key AS "operationKey", operation, digest,
 *        created_at::text AS "createdAt", expires_at::text AS "expiresAt",
 *        jwt_expires_at::text AS "jwtExpiresAt", transaction_id AS "transactionId"
 * FROM access.workflow_approval CROSS JOIN input i
 * WHERE route = :route AND approval_id = :approval_id
 *   AND expires_at > i.at AND jwt_expires_at > i.at;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-26
 */
declare const workflowApprovalsRead: Query<{
    at: string;
    route: number;
    approval_id: string;
}, {
    route: number;
    approvalId: string;
    actorId: string;
    clientId: string;
    scopes: (string | null)[];
    requestedBy: string | null;
    authnEpoch: string;
    operationKey: string;
    operation: Record<string, Json>;
    digest: string;
    createdAt: string;
    expiresAt: string;
    jwtExpiresAt: string;
    transactionId: string;
}, "maybeOne", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * WITH input AS (SELECT $1::timestamptz AS at)
     * SELECT route, approval_id AS "approvalId", actor_id AS "actorId", client_id AS "clientId",
     *        scopes, requested_by AS "requestedBy", authn_epoch::text AS "authnEpoch",
     *        operation_key AS "operationKey", operation, digest,
     *        created_at::text AS "createdAt", expires_at::text AS "expiresAt",
     *        jwt_expires_at::text AS "jwtExpiresAt", transaction_id AS "transactionId"
     * FROM access.workflow_approval CROSS JOIN input i
     * WHERE route = $2 AND approval_id = $3
     *   AND expires_at > i.at AND jwt_expires_at > i.at;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default workflowApprovalsRead;
