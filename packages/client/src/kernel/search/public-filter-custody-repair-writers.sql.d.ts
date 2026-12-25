import type { JsonInput, Query, QueryColumns } from "reylo";
export type Params = {
    subjects: JsonInput;
    physical_target: string;
};
export type Row = {
    original_id: string | null;
    writer_token: string | null;
    dispatch_state: "enrolled" | "dispatched" | "settled" | "cancelled";
    closed_job: string | null;
    repair_locator: string | null;
    repair_action: string | null;
    repair_receipt: string | null;
    repair_account: string | null;
    owner_epoch: number;
    incarnation: string;
    source_position: bigint | null;
    visible_position: bigint | null;
    visible_transaction_id: string | null;
    settled_position: bigint | null;
    settled_transaction_id: string | null;
    writer_transaction_id: string | null;
    writer_position: bigint | null;
};
export type QueryError = import("reylo").PostgresQueryError<{}>;
export declare const sql: "SELECT key.original_id::text,writer.* FROM jsonb_to_recordset($1::jsonb) AS key(partition_no integer,original_id uuid)\nJOIN LATERAL (\n  SELECT writer_token,dispatch_state,closed_job,repair_locator,repair_action,repair_receipt,repair_account,\n    owner_epoch,incarnation,source_position,visible_position,visible_transaction_id,\n    settled_position,settled_transaction_id,writer_transaction_id,writer_position\n  FROM search.identity_writer AS w\n  WHERE (w.partition_no,w.physical_target,w.original_id)=(key.partition_no,$2::text,key.original_id)\n  FOR SHARE\n) writer ON true ORDER BY key.partition_no,key.original_id;";
export declare const raw: "SELECT key.original_id::text,writer.* FROM jsonb_to_recordset(:subjects::jsonb) AS key(partition_no integer,original_id uuid)\nJOIN LATERAL (\n  SELECT writer_token,dispatch_state,closed_job,repair_locator,repair_action,repair_receipt,repair_account,\n    owner_epoch,incarnation,source_position,visible_position,visible_transaction_id,\n    settled_position,settled_transaction_id,writer_transaction_id,writer_position\n  FROM search.identity_writer AS w\n  WHERE (w.partition_no,w.physical_target,w.original_id)=(key.partition_no,:physical_target::text,key.original_id)\n  FOR SHARE\n) writer ON true ORDER BY key.partition_no,key.original_id;\n";
export declare const params: readonly ["subjects", "physical_target"];
export interface StandardQuery {
    readonly query: {
        readonly columns: readonly [{
            readonly name: "original_id";
            decode(value: string): string;
        }, {
            readonly name: "writer_token";
            decode(value: string): string;
        }, {
            readonly name: "dispatch_state";
            decode(value: string): "enrolled" | "dispatched" | "settled" | "cancelled";
        }, {
            readonly name: "closed_job";
            decode(value: string): string;
        }, {
            readonly name: "repair_locator";
            decode(value: string): string;
        }, {
            readonly name: "repair_action";
            decode(value: string): string;
        }, {
            readonly name: "repair_receipt";
            decode(value: string): string;
        }, {
            readonly name: "repair_account";
            decode(value: string): string;
        }, {
            readonly name: "owner_epoch";
            decode(value: string): number;
        }, {
            readonly name: "incarnation";
            decode(value: string): string;
        }, {
            readonly name: "source_position";
            decode(value: string): bigint;
        }, {
            readonly name: "visible_position";
            decode(value: string): bigint;
        }, {
            readonly name: "visible_transaction_id";
            decode(value: string): string;
        }, {
            readonly name: "settled_position";
            decode(value: string): bigint;
        }, {
            readonly name: "settled_transaction_id";
            decode(value: string): string;
        }, {
            readonly name: "writer_transaction_id";
            decode(value: string): string;
        }, {
            readonly name: "writer_position";
            decode(value: string): bigint;
        }];
    };
}
/**
 * ```sql
 * SELECT key.original_id::text,writer.* FROM jsonb_to_recordset(:subjects::jsonb) AS key(partition_no integer,original_id uuid)
 * JOIN LATERAL (
 *   SELECT writer_token,dispatch_state,closed_job,repair_locator,repair_action,repair_receipt,repair_account,
 *     owner_epoch,incarnation,source_position,visible_position,visible_transaction_id,
 *     settled_position,settled_transaction_id,writer_transaction_id,writer_position
 *   FROM search.identity_writer AS w
 *   WHERE (w.partition_no,w.physical_target,w.original_id)=(key.partition_no,:physical_target::text,key.original_id)
 *   FOR SHARE
 * ) writer ON true ORDER BY key.partition_no,key.original_id;
 * ```
 *
 * reylo: no database URL is set; building from reylo/.cache/, analyzed 2026-12-25
 */
declare const publicFilterCustodyRepairWriters: Query<{
    subjects: JsonInput;
    physical_target: string;
}, {
    original_id: string | null;
    writer_token: string | null;
    dispatch_state: "enrolled" | "dispatched" | "settled" | "cancelled";
    closed_job: string | null;
    repair_locator: string | null;
    repair_action: string | null;
    repair_receipt: string | null;
    repair_account: string | null;
    owner_epoch: number;
    incarnation: string;
    source_position: bigint | null;
    visible_position: bigint | null;
    visible_transaction_id: string | null;
    settled_position: bigint | null;
    settled_transaction_id: string | null;
    writer_transaction_id: string | null;
    writer_position: bigint | null;
}, "many", "postgres", QueryError> & QueryColumns<Row> & {
    /**
     * ```sql
     * SELECT key.original_id::text,writer.* FROM jsonb_to_recordset($1::jsonb) AS key(partition_no integer,original_id uuid)
     * JOIN LATERAL (
     *   SELECT writer_token,dispatch_state,closed_job,repair_locator,repair_action,repair_receipt,repair_account,
     *     owner_epoch,incarnation,source_position,visible_position,visible_transaction_id,
     *     settled_position,settled_transaction_id,writer_transaction_id,writer_position
     *   FROM search.identity_writer AS w
     *   WHERE (w.partition_no,w.physical_target,w.original_id)=(key.partition_no,$2::text,key.original_id)
     *   FOR SHARE
     * ) writer ON true ORDER BY key.partition_no,key.original_id;
     * ```
     */
    readonly sql: string;
    readonly raw: typeof raw;
    readonly source: string;
    readonly "~standard": StandardQuery;
};
export default publicFilterCustodyRepairWriters;
