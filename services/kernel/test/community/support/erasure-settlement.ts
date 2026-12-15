import type { Pool } from 'pg';
import { PARTITIONS, routeOf } from '../../../src/route/route.ts';
import { erasureWorkTurn, semanticErasureWorkKey } from '../../../src/semantic/account-erasure-owner.ts';
import { WORK_APPLICATION, type WorkClient } from '../../../src/work/client.ts';

type Workflow = Awaited<ReturnType<WorkClient['listWorkflows']>>[number];
type Cause = 'local-cleanup' | 'pending-shared-custody';

/**
 * This companion requires Community's own ACK while Semantic still owes a
 * separate custody proof. Never infer progress from a workflow ID prefix or
 * call the Semantic custody step here, since it advances native source work.
 */
export async function pendingSemanticErasure(
  pool: Pool,
  deletions: ReadonlyMap<string, string>,
  workflow: Workflow,
): Promise<Cause | 'waiting' | undefined> {
  if (
    workflow.workflowName !== 'semantic.erasure.local' ||
    workflow.applicationName !== WORK_APPLICATION ||
    workflow.queueName !== 'effects' ||
    (workflow.status !== 'PENDING' && workflow.status !== 'ENQUEUED' && workflow.status !== 'DELAYED') ||
    workflow.deadlineEpochMS !== undefined ||
    workflow.timeoutMS !== undefined ||
    workflow.completedAt !== undefined ||
    workflow.error !== undefined ||
    workflow.input?.length !== 1
  )
    return;
  const input = workflow.input[0];
  if (
    !input ||
    typeof input !== 'object' ||
    Object.keys(input).length !== 1 ||
    !('accountId' in input) ||
    typeof input.accountId !== 'string'
  )
    return;
  const accountId = input.accountId;
  const at = deletions.get(accountId);
  const route = routeOf(accountId);
  if (!at || route === null || workflow.queuePartitionKey !== semanticErasureWorkKey(route)) return;
  // Await admission inside the driver's normal deadline. getResult() here
  // would wait for global custody even after the worker takes the job.
  const { rows } = await pool.query<{
    cause: Cause | null;
    acknowledged: boolean;
    active: boolean;
    delayed: boolean;
    at: string;
  }>(
    `SELECT CASE WHEN p.state='local' AND p.partition_no<$7 THEN 'local-cleanup'
                 WHEN p.state='pending-shared-custody' AND p.partition_no=$7 THEN p.state
            END AS cause,
            p.at::text, w.status='PENDING' AND w.started_at_epoch_ms IS NOT NULL AS active,
            w.status='DELAYED' AND w.delay_until_epoch_ms IS NOT NULL AND w.started_at_epoch_ms IS NULL AS delayed,
            EXISTS (SELECT FROM access.erasure_acknowledgement a
                    WHERE (a.route,a.account_id,a.participant)=(e.route,e.account_id,'community')) AS acknowledged
     FROM access.erasure e
     JOIN semantic.erasure_progress p USING (route,account_id,at)
     JOIN semantic.erasure_fence f USING (route,account_id,at)
     JOIN dbos.workflow_status w ON w.workflow_uuid=p.workflow_id
     WHERE e.route=$1 AND e.account_id=$2 AND e.version=1
       AND date_trunc('milliseconds', e.at)=$3::timestamptz AND e.completed_at IS NULL
       AND NOT EXISTS (SELECT FROM access.erasure_acknowledgement a
                       WHERE (a.route,a.account_id,a.participant)=(e.route,e.account_id,'semantic'))
       AND w.workflow_uuid=$4 AND w.name='semantic.erasure.local' AND w.application_name=$5
       AND w.queue_name='effects' AND w.queue_partition_key=$6 AND w.status IN ('PENDING','ENQUEUED','DELAYED')
       AND w.completed_at IS NULL AND w.workflow_deadline_epoch_ms IS NULL AND w.workflow_timeout_ms IS NULL`,
    [route, accountId, at, workflow.workflowID, WORK_APPLICATION, workflow.queuePartitionKey, PARTITIONS],
  );
  if (rows.length !== 1 || !rows[0]?.cause) return;
  const turn = erasureWorkTurn(accountId, rows[0].at, workflow.workflowID);
  if (turn === undefined) return;
  if (workflow.status === 'DELAYED') {
    if (!turn || !rows[0].delayed) return;
    return rows[0].acknowledged ? rows[0].cause : 'waiting';
  }
  return workflow.status === 'PENDING' && rows[0].active && rows[0].acknowledged ? rows[0].cause : 'waiting';
}
