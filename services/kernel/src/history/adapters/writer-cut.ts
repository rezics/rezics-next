import type { CommandTransaction } from '../../command/command.ts';
import type { HistoryBarrier } from '../contract/index.ts';
import { historyWriterPorts } from './writer-ports.ts';

type Cut = { state: 'explicit' } | { state: 'covered' } | { state: 'pending' | 'more'; gap: string };
const pending = (gap: string): Cut => ({ state: 'pending', gap });

/** The seal is held by this transaction. An installed proof covers the exact
 * deployed roster together, including all former sources. Existing independent
 * owner enrollments are still validated separately. Never mix two rosters. */
export async function lockHistoryWriterCut(
  tx: CommandTransaction,
  barrier: HistoryBarrier,
  partition: number,
  epoch: number,
  generation: string,
  registry: string,
): Promise<Cut> {
  const key = [
    partition,
    barrier.accountRoute,
    barrier.accountId,
    barrier.version,
    barrier.at,
    epoch,
    generation,
    registry,
  ];
  const policy = await tx.query<{ registry_digest: string }>(
    'SELECT registry_digest FROM core.history_writer_policy WHERE singleton FOR SHARE',
  );
  if (!policy.rows[0]) return { state: 'explicit' };
  if (policy.rows[0].registry_digest !== registry) return pending('history-writer-policy-replaced');
  const ports = historyWriterPorts();
  if (!ports) return pending('history-writer-ports-unavailable');
  const writer = (
    await tx.query<{ origin_id: string; position: string; gap: string | null }>(
      `SELECT h.origin_id,p.position::text,h.gap
       FROM core.history_writer_home h JOIN core.partition p USING(partition_no,node,epoch)
       JOIN core.history_seal s ON s.partition_no=h.partition_no AND s.account_route=$2 AND s.account_id=$3
       JOIN access.erasure e ON e.route=s.account_route AND e.account_id=s.account_id
       JOIN core.history_family_domain d ON d.singleton
       JOIN core.history_registry r ON r.singleton
      WHERE h.partition_no=$1 AND h.epoch=$6 AND p.write_state='active' AND p.moved_to IS NULL
        AND e.version=$4 AND e.at::text=$5 AND s.phase<>'open' AND s.barrier_id=e.account_id
        AND d.generation=$7 AND r.digest=$8
        AND (SELECT count(*) FROM pg_trigger
          WHERE (tgrelid,tgname) IN (('core.receipt'::regclass,'history_receipt_writer'),
                                     ('core.outbox'::regclass,'history_outbox_writer'))
            AND tgfoid='core.history_require_writer()'::regprocedure AND tgenabled='A')=2
      FOR SHARE OF h,p,s,e,d,r`,
      key,
    )
  ).rows[0];
  if (!writer) return pending('history-writer-origin-unavailable');
  if (writer.gap !== null && writer.gap !== 'historical-writer-origin-unavailable') return pending(writer.gap);
  const unresolved = await tx.query<{ producer: string }>(
    'SELECT producer FROM core.history_writer_type WHERE observed AND NOT approved ORDER BY producer,kind_id,variant LIMIT 1 FOR SHARE',
  );
  if (unresolved.rows[0]) return pending('history-undeclared-writer:' + unresolved.rows[0].producer);
  const sdk = await ports.lockHistorySdkCoverage(tx, barrier, partition, epoch);
  if (sdk.state === 'pending') return { state: 'more', gap: sdk.gap };
  if (typeof sdk.cut !== 'string' || !sdk.cut || Buffer.byteLength(sdk.cut) > 256)
    throw new TypeError('Invalid native Work custody cut');
  // An earlier installation cannot be certified by a current SDK cut or by
  // the absence of surviving rows. It still owes every explicit source cut.
  if (writer.gap !== null) return { state: 'explicit' };
  const cut = await tx.query(
    `INSERT INTO core.history_writer_cut AS c
       (partition_no,account_route,account_id,barrier_version,barrier_at,partition_epoch,
        domain_generation,registry_digest,origin_id,source_position,sdk_cut)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT(partition_no,account_route,account_id) DO UPDATE SET
         partition_epoch=EXCLUDED.partition_epoch,domain_generation=EXCLUDED.domain_generation,
         registry_digest=EXCLUDED.registry_digest,source_position=EXCLUDED.source_position,sdk_cut=EXCLUDED.sdk_cut
       WHERE (c.barrier_version,c.barrier_at,c.origin_id)=(EXCLUDED.barrier_version,EXCLUDED.barrier_at,EXCLUDED.origin_id)
         AND c.domain_generation<EXCLUDED.domain_generation AND c.source_position<=EXCLUDED.source_position
       RETURNING 1`,
    [...key, writer.origin_id, writer.position, sdk.cut],
  );
  if (cut.rowCount !== 1) {
    const old = await tx.query(
      `SELECT 1 FROM core.history_writer_cut
      WHERE partition_no=$1 AND account_route=$2 AND account_id=$3 AND barrier_version=$4 AND barrier_at=$5
        AND partition_epoch=$6 AND domain_generation=$7 AND registry_digest=$8 AND origin_id=$9
        AND source_position<=$10 AND sdk_cut=$11 FOR SHARE`,
      [...key, writer.origin_id, writer.position, sdk.cut],
    );
    if (old.rowCount !== 1) return pending('history-writer-cut-changed');
  }
  return { state: 'covered' };
}
