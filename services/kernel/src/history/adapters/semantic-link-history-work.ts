import { memoizedValue } from '../../memoized.ts';
import type { Pool } from 'pg';
import { originalControlWork } from '../../access/identity-original-admission.ts';
import type { CommandTransaction } from '../../command/command.ts';
import { withBoundedCommandConnection } from '../../database/pool.ts';
import { NativeCollectionWork } from '../../library/collection-native-work.ts';
import { LINKS_CHANGED } from '../../semantic/events.ts';
import { decodeLocator, type HistoryRegistry } from '../contract/index.ts';
import { minimizeHistoryOutbox } from './outbox.ts';
import { lockHistoryBarrier, recordHistoryReceivingProof } from './receiving.ts';

export const LINK_HISTORY_WORK_PENDING = 'semantic-link-history-work-pending';

type AccountJob = {
  job_id: string;
  partition_no: number;
  account_route: number;
  account_id: string;
  barrier_version: number;
  barrier_at: string;
};

/** The selected original records the exact local obligation in its scan commit. */
export async function stageSemanticLinkHistory(
  tx: CommandTransaction,
  job: AccountJob,
  locator: Buffer,
  epoch: number,
): Promise<void> {
  await tx.query(
    `INSERT INTO core.semantic_link_history_work(job_id,locator)
     SELECT $1,$2 WHERE NOT EXISTS (
       SELECT 1 FROM core.history_receiving_proof
       WHERE partition_no=$3 AND account_route=$4 AND account_id=$5
         AND artifact_type='outbox-event/v1' AND locator=$2 AND partition_epoch=$6
         AND barrier_version=$7 AND barrier_at=$8
     ) ON CONFLICT DO NOTHING`,
    [
      job.job_id,
      locator,
      job.partition_no,
      job.account_route,
      job.account_id,
      epoch,
      job.barrier_version,
      job.barrier_at,
    ],
  );
}

// One due slot, including both bounded role reads, receipt and Subject guards, invalidation
// triggers, command controls, queue retirement/reschedule and the rollback path.
function linkHistoryLocalWork() {
  return memoizedValue(linkHistoryLocalWork, () => originalControlWork(3640, 3640, 1120, 32768, 1220));
}

export async function advanceDueSemanticLinkHistory(pool: Pool, registry: HistoryRegistry): Promise<boolean> {
  const deadline = Date.now() + 5000;
  const remaining = linkHistoryLocalWork();
  const work = new NativeCollectionWork(
    { reservationId: 'semantic-link-history', remaining },
    deadline,
  ).reserve(remaining);
  work.dispatch();
  try {
    return await withBoundedCommandConnection(pool, deadline, async (tx) => {
      await tx.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      try {
        await tx.query("SET LOCAL lock_timeout='200ms'");
        await tx.query("SET LOCAL statement_timeout='2000ms'");
        const job = (
          await tx.query<AccountJob & { locator: Buffer }>(
            `WITH due AS MATERIALIZED (
               SELECT job_id,locator,next_attempt FROM core.semantic_link_history_work
               WHERE next_attempt<=now() ORDER BY next_attempt,job_id,locator LIMIT 8
             )
             SELECT job.job_id,job.partition_no,job.account_route,job.account_id,
               job.barrier_version,job.barrier_at,due.locator
             FROM due JOIN core.preference_history_job job USING(job_id)
             ORDER BY due.next_attempt,due.job_id,due.locator LIMIT 1 FOR UPDATE OF job SKIP LOCKED`,
          )
        ).rows[0];
        if (job) await finishSemanticLinkHistory(tx, job, registry);
        await tx.query('COMMIT');
        return job !== undefined;
      } catch (error) {
        await tx.query('ROLLBACK');
        throw error;
      }
    });
  } finally {
    work.settle();
  }
}

async function finishSemanticLinkHistory(
  tx: CommandTransaction,
  job: AccountJob & { locator: Buffer },
  registry: HistoryRegistry,
): Promise<void> {
  const locator = decodeLocator('outbox-event/v1', job.locator);
  if (locator.artifactType !== 'outbox-event/v1' || locator.partitionNo !== job.partition_no)
    throw new TypeError('Invalid local relation History work');
  const barrier = {
    accountId: job.account_id,
    accountRoute: job.account_route,
    version: job.barrier_version,
    at: job.barrier_at,
  };
  if (!(await lockHistoryBarrier(tx, barrier))) throw new TypeError('Relation History barrier changed');
  // An original identity serializer cannot add an association to this committed Semantic
  // slot. Check the indexed prefix explicitly before entering the bounded local minimizer.
  const scope = await tx.query(
    `SELECT 1 FROM core.outbox o JOIN core.partition p USING(partition_no)
     WHERE (o.partition_no,o.position,o.event_seq)=($1,$2,$3) AND o.type=$4
       AND p.write_state='active' AND p.epoch=o.epoch
       AND NOT EXISTS (
         SELECT 1 FROM core.agent_identity_history_copy c WHERE c.partition_no=o.partition_no
         AND c.artifact_type='outbox-event/v1' AND c.locator=$5
       )
     FOR SHARE OF p,o`,
    [locator.partitionNo, locator.position.toString(), locator.eventSeq, LINKS_CHANGED, job.locator],
  );
  let gap: string | null = 'semantic-link-history-source-pending';
  if (scope.rows.length) {
    await tx.query('SAVEPOINT relation_history_copy');
    gap = await minimizeHistoryOutbox(tx, job, job.locator, registry, barrier);
    if (!gap) gap = await recordHistoryReceivingProof(tx, barrier, job.partition_no, locator);
    if (gap) await tx.query('ROLLBACK TO SAVEPOINT relation_history_copy');
  }
  if (gap) {
    await tx.query(
      `UPDATE core.semantic_link_history_work SET next_attempt=now()+interval '10 seconds'
       WHERE job_id=$1 AND locator=$2`,
      [job.job_id, job.locator],
    );
    return;
  }
  await tx.query('DELETE FROM core.semantic_link_history_work WHERE job_id=$1 AND locator=$2', [
    job.job_id,
    job.locator,
  ]);
  await tx.query(
    `UPDATE core.preference_history_job SET phase='scan',scan_partition=partition_no,scan_type=NULL,
       scan_locator=NULL,gap=NULL,next_run=now()
     WHERE job_id=$1 AND phase='pending' AND gap=$2
       AND NOT EXISTS(SELECT 1 FROM core.semantic_link_history_work WHERE job_id=$1)`,
    [job.job_id, LINK_HISTORY_WORK_PENDING],
  );
}
