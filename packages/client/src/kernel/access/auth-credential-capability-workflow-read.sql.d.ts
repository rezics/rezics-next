import type { Json, Query, QueryColumns } from "reylo";
export type Params = {
    at: string;
    route: number;
    receipt_id: string;
};
export type Row = {
    data: {
        route: number;
        approval_id: string;
        actor_id: string;
        client_id: string;
        scopes: (string | null)[];
        requested_by: string | null;
        authn_epoch: number;
        operation_key: string;
        operation: Record<string, Json>;
        digest: string;
        created_at: string;
        expires_at: string;
        jwt_expires_at: string;
        transaction_id: string;
        consumed_at: string;
        consumed_transaction_id: string | null;
        erasure_subject_id: string | null;
        erasure_operator_id: string | null;
        erasure_member_id: string | null;
        erasure_previous_operator_id: string | null;
        erasure_previous_subject_id: string | null;
        erasure_principal_id: string | null;
    };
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
export declare const sql: "WITH authority AS (SELECT $1::timestamptz AS at)\nSELECT to_jsonb(r) AS data,\n       route, approval_id AS \"approvalId\", actor_id AS \"actorId\", client_id AS \"clientId\",\n       scopes, requested_by AS \"requestedBy\", authn_epoch::text AS \"authnEpoch\",\n       operation_key AS \"operationKey\", operation, digest,\n       created_at::text AS \"createdAt\", expires_at::text AS \"expiresAt\",\n       jwt_expires_at::text AS \"jwtExpiresAt\", transaction_id AS \"transactionId\"\nFROM access.workflow_approval r CROSS JOIN authority t\nWHERE route = $2 AND approval_id = $3 AND consumed_at IS NOT NULL\n  AND operation->>'kind' = 'credential' AND expires_at > t.at AND jwt_expires_at > t.at;";
export declare const raw: "WITH authority AS (SELECT :at::timestamptz AS at)\nSELECT to_jsonb(r) AS data,\n       route, approval_id AS \"approvalId\", actor_id AS \"actorId\", client_id AS \"clientId\",\n       scopes, requested_by AS \"requestedBy\", authn_epoch::text AS \"authnEpoch\",\n       operation_key AS \"operationKey\", operation, digest,\n       created_at::text AS \"createdAt\", expires_at::text AS \"expiresAt\",\n       jwt_expires_at::text AS \"jwtExpiresAt\", transaction_id AS \"transactionId\"\nFROM access.workflow_approval r CROSS JOIN authority t\nWHERE route = :route AND approval_id = :receipt_id AND consumed_at IS NOT NULL\n  AND operation->>'kind' = 'credential' AND expires_at > t.at AND jwt_expires_at > t.at;\n";
export declare const params: readonly ["at", "route", "receipt_id"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "data";
            decode(value: string): {
                route: number;
                approval_id: string;
                actor_id: string;
                client_id: string;
                scopes: (string | null)[];
                requested_by: string | null;
                authn_epoch: number;
                operation_key: string;
                operation: Record<string, Json>;
                digest: string;
                created_at: string;
                expires_at: string;
                jwt_expires_at: string;
                transaction_id: string;
                consumed_at: string;
                consumed_transaction_id: string | null;
                erasure_subject_id: string | null;
                erasure_operator_id: string | null;
                erasure_member_id: string | null;
                erasure_previous_operator_id: string | null;
                erasure_previous_subject_id: string | null;
                erasure_principal_id: string | null;
            };
        }, {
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
 * WITH authority AS (SELECT :at::timestamptz AS at)
 * SELECT to_jsonb(r) AS data,
 *        route, approval_id AS "approvalId", actor_id AS "actorId", client_id AS "clientId",
 *        scopes, requested_by AS "requestedBy", authn_epoch::text AS "authnEpoch",
 *        operation_key AS "operationKey", operation, digest,
 *        created_at::text AS "createdAt", expires_at::text AS "expiresAt",
 *        jwt_expires_at::text AS "jwtExpiresAt", transaction_id AS "transactionId"
 * FROM access.workflow_approval r CROSS JOIN authority t
 * WHERE route = :route AND approval_id = :receipt_id AND consumed_at IS NOT NULL
 *   AND operation->>'kind' = 'credential' AND expires_at > t.at AND jwt_expires_at > t.at;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-19
 */
declare const authCredentialCapabilityWorkflowRead: Query<{
    at: string;
    route: number;
    receipt_id: string;
}, {
    data: {
        route: number;
        approval_id: string;
        actor_id: string;
        client_id: string;
        scopes: (string | null)[];
        requested_by: string | null;
        authn_epoch: number;
        operation_key: string;
        operation: Record<string, Json>;
        digest: string;
        created_at: string;
        expires_at: string;
        jwt_expires_at: string;
        transaction_id: string;
        consumed_at: string;
        consumed_transaction_id: string | null;
        erasure_subject_id: string | null;
        erasure_operator_id: string | null;
        erasure_member_id: string | null;
        erasure_previous_operator_id: string | null;
        erasure_previous_subject_id: string | null;
        erasure_principal_id: string | null;
    };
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
     * WITH authority AS (SELECT $1::timestamptz AS at)
     * SELECT to_jsonb(r) AS data,
     *        route, approval_id AS "approvalId", actor_id AS "actorId", client_id AS "clientId",
     *        scopes, requested_by AS "requestedBy", authn_epoch::text AS "authnEpoch",
     *        operation_key AS "operationKey", operation, digest,
     *        created_at::text AS "createdAt", expires_at::text AS "expiresAt",
     *        jwt_expires_at::text AS "jwtExpiresAt", transaction_id AS "transactionId"
     * FROM access.workflow_approval r CROSS JOIN authority t
     * WHERE route = $2 AND approval_id = $3 AND consumed_at IS NOT NULL
     *   AND operation->>'kind' = 'credential' AND expires_at > t.at AND jwt_expires_at > t.at;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default authCredentialCapabilityWorkflowRead;
