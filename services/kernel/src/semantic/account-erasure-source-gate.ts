import type { PoolClient } from 'pg';
import { partitionOf, routeOf } from '../route/route.ts';
import { identityJobPartition } from './identity-adapters/identity-epoch-contract.ts';

type Gate = {
  job: string;
  epoch: string;
  transaction_id: string;
  creator: string;
  home: number;
  native_epoch: number;
  native_position: string;
  unit: number;
  scope: string;
};

// One self gate, its open-hold sentinel, native commit, active owner and
// at most two effects at the exact native transaction (the second refuses).
export const LOCAL_GATE_KEYS = 6;
// Published job, admission commit, active owner and exact effect receipt.
export const CONTROL_GATE_KEYS = 4;

/** Retained gates are permanent point fences. As in the mapping writer, a
 * self gate can proceed only on a released local frame and control receipt.
 * A missing proof of a claimed gate is distinct from an unclaimed gate. */
export async function readOriginalGate(tx: PoolClient, original: string): Promise<Gate | null | undefined> {
  const route = routeOf(original);
  if (route === null) return undefined;
  const { rows } = await tx.query<Gate & { valid: boolean | null }>(
    `SELECT g.pending_job::text AS job,g.pending_epoch::text AS epoch,
            g.recorded_transaction_id::text AS transaction_id,g.xmin::text AS creator,
            n.partition_no AS home,n.epoch AS native_epoch,n.position::text AS native_position,
            e.unit,CASE WHEN octet_length(e.scope_digest)<=256 THEN e.scope_digest END AS scope,
            (e.job_id=g.pending_job AND e.job_epoch=g.pending_epoch AND e.creator=g.xmin
             AND n.purpose='mapping' AND n.xmin=g.xmin AND p.epoch=n.epoch AND p.position>=n.position
             AND p.write_state='active' AND p.moved_to IS NULL AND NOT EXISTS (
               SELECT 1 FROM semantic.identity_epoch_admission_source_hold h
               WHERE (h.partition_no,h.route,h.original)=($1,g.route,g.original) AND NOT h.closed
             )) AS valid
       FROM semantic.identity_epoch_home_gate g
       LEFT JOIN semantic.identity_epoch_native_commit n
         ON (n.partition_no,n.transaction_id)=($1,g.recorded_transaction_id)
       LEFT JOIN core.partition p ON p.partition_no=n.partition_no
       LEFT JOIN LATERAL (
         SELECT m.job_id,m.job_epoch,m.xmin AS creator,m.unit,m.scope_digest
         FROM semantic.identity_epoch_mapping_effect m
         WHERE (m.partition_no,m.transaction_id)=($1,g.recorded_transaction_id) LIMIT 2
       ) e ON true
       WHERE (g.route,g.destination,g.original)=($2,$3,$3) AND g.pending_job IS NOT NULL`,
    [partitionOf(route), route, original],
  );
  if (rows.length === 0) return null;
  const gate = rows[0]!;
  if (rows.length !== 1 || !gate.valid || !gate.scope || routeOf(gate.job) === null) return undefined;
  return gate;
}

export async function publishedOriginalGate(tx: PoolClient, gate: Gate): Promise<boolean> {
  const control = identityJobPartition({ jobId: gate.job, epoch: BigInt(gate.epoch) });
  const result = await tx.query(
    `SELECT 1 FROM semantic.identity_epoch_job j
     JOIN semantic.identity_epoch_native_commit a
       ON (a.partition_no,a.transaction_id)=(j.partition_no,j.recorded_transaction_id) AND a.purpose='admission'
     JOIN core.partition p ON p.partition_no=a.partition_no AND p.epoch=a.epoch AND p.position>=a.position
       AND p.write_state='active' AND p.moved_to IS NULL
     JOIN semantic.identity_epoch_effect_receipt r
       ON (r.partition_no,r.job_id,r.step,r.effect_key)=(j.partition_no,j.job_id,'mapping',$5)
     WHERE j.partition_no=$1 AND j.job_id=$2 AND j.epoch=$3 AND j.scope_digest=$4 AND j.state='published'
       AND (r.native_partition,r.native_epoch,r.native_position,r.native_transaction_id)=($6,$7,$8,$9)`,
    [
      control,
      gate.job,
      gate.epoch,
      gate.scope,
      String(gate.unit),
      gate.home,
      gate.native_epoch,
      gate.native_position,
      gate.transaction_id,
    ],
  );
  return result.rowCount === 1;
}
