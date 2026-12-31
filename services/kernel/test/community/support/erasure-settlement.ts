import type { Pool } from 'pg';
import { SEMANTIC_ERASURE_CHECKPOINT } from '../../../src/semantic/events.ts';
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
    !('jobId' in input) ||
    typeof input.jobId !== 'string'
  )
    return;
  const { jobId } = input;
  const accountId = (
    await pool.query<{ account_id: string }>('SELECT account_id FROM semantic.erasure_progress WHERE job_id=$1', [
      jobId,
    ])
  ).rows[0]?.account_id;
  if (!accountId) return;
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
  }>(
    `SELECT CASE WHEN p.state='local' AND p.partition_no<$7 THEN 'local-cleanup'
                 WHEN p.state='pending-shared-custody' AND p.partition_no=$7 THEN p.state
            END AS cause,
            w.status='PENDING' AND w.started_at_epoch_ms IS NOT NULL AS active,
            w.status='DELAYED' AND w.delay_until_epoch_ms IS NOT NULL AND w.started_at_epoch_ms IS NULL AS delayed,
            EXISTS (SELECT FROM access.erasure_acknowledgement a
                    WHERE (a.route,a.account_id,a.participant)=(e.route,e.account_id,'community')) AS acknowledged
     FROM access.erasure e
     JOIN semantic.erasure_progress p USING (route,account_id,at)
     JOIN semantic.erasure_fence f USING (route,account_id,at)
     JOIN dbos.workflow_status w ON w.workflow_uuid=p.workflow_id
     WHERE e.route=$1 AND e.account_id=$2 AND e.version=1 AND p.job_id=$8
       AND date_trunc('milliseconds', e.at)=$3::timestamptz AND e.completed_at IS NULL
       AND NOT EXISTS (SELECT FROM access.erasure_acknowledgement a
                       WHERE (a.route,a.account_id,a.participant)=(e.route,e.account_id,'semantic'))
       AND w.workflow_uuid=$4 AND w.name='semantic.erasure.local' AND w.application_name=$5
       AND w.queue_name='effects' AND w.queue_partition_key=$6 AND w.status IN ('PENDING','ENQUEUED','DELAYED')
       AND w.completed_at IS NULL AND w.workflow_deadline_epoch_ms IS NULL AND w.workflow_timeout_ms IS NULL`,
    [route, accountId, at, workflow.workflowID, WORK_APPLICATION, workflow.queuePartitionKey, PARTITIONS, jobId],
  );
  if (rows.length !== 1 || !rows[0]?.cause) return;
  const turn = erasureWorkTurn(jobId, workflow.workflowID);
  if (turn === undefined) return;
  if (workflow.status === 'DELAYED') {
    if (!turn || !rows[0].delayed) return;
    return rows[0].acknowledged ? rows[0].cause : 'waiting';
  }
  return workflow.status === 'PENDING' && rows[0].active && rows[0].acknowledged ? rows[0].cause : 'waiting';
}

const relayLimit = 64;
const lag = `SELECT p.partition_no,p.epoch,p.position,
          LEAST(COALESCE(e.position,0),COALESCE(l.position,0)) AS paid
     FROM core.partition p
     LEFT JOIN core.consumer_checkpoint e ON e.partition_no=p.partition_no AND e.consumer='effects'
     LEFT JOIN core.consumer_checkpoint l ON l.partition_no=p.partition_no AND l.consumer='semantic_links'
    WHERE p.position>LEAST(COALESCE(e.position,0),COALESCE(l.position,0))
    LIMIT ${relayLimit + 1}`;

/** Require both relays through the actual entry cut and every later dependent
 * event. Only single-event progress markers on the exact pending deletions
 * can remain in flight. Larger, incomplete and unrelated ranges keep waiting.
 */
export async function erasureRelayCut(pool: Pool, requests: ReadonlyMap<string, string>) {
  if (!requests.size || requests.size > relayLimit) return;
  const initial = await pool.query<{ partition_no: number; epoch: number; position: string }>(lag);
  if (initial.rows.length > relayLimit) return;
  const accounts = Array.from(requests, ([accountId, at]) => ({ route: routeOf(accountId), id: accountId, at }));
  return async (owners: readonly string[]) => {
    if (!owners.length || owners.length > relayLimit) return false;
    const { rows } = await pool.query<{ ready: boolean }>(
      `WITH gaps AS MATERIALIZED (${lag}),
      entry AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS i(partition_no integer,epoch integer,position bigint)),
      owners AS MATERIALIZED (
        SELECT p.job_id::text AS job_id FROM jsonb_to_recordset($2::jsonb) r(route integer,id uuid,at timestamptz)
        JOIN access.erasure e ON (e.route,e.account_id)=(r.route,r.id)
        JOIN semantic.erasure_progress p ON (p.route,p.account_id,p.at)=(e.route,e.account_id,e.at)
        JOIN semantic.erasure_fence f ON (f.route,f.account_id,f.at)=(e.route,e.account_id,e.at)
        JOIN dbos.workflow_status w ON w.workflow_uuid=p.workflow_id
        WHERE p.workflow_id=ANY($3::text[]) AND w.status='PENDING' AND w.completed_at IS NULL
          AND e.version=1 AND e.completed_at IS NULL AND date_trunc('milliseconds',e.at)=r.at
      ), required AS (
        SELECT coalesce(sum(g.position-g.paid),0) AS total,
          coalesce(bool_and(g.paid>=coalesce(entry.position,0) AND g.epoch=coalesce(entry.epoch,g.epoch)),true) AS covered
        FROM gaps g LEFT JOIN entry USING(partition_no)
      )
      SELECT covered AND total<=$5::bigint AND total=(
        SELECT count(*) FROM gaps g
        JOIN core.outbox o ON o.partition_no=g.partition_no AND o.epoch=g.epoch AND o.position>g.paid
          AND o.position<=LEAST(g.position,g.paid+$5::bigint) AND o.event_seq=0 AND o.event_count=1
        LEFT JOIN editorial.write_basis b ON (b.partition_no,b.epoch,b.position)=(o.partition_no,o.epoch,o.position)
        JOIN owners x ON x.job_id=o.data->>'jobId'
        WHERE o.type=$4 AND o.subject IS NULL AND o.data=jsonb_build_object('jobId',x.job_id)
          AND o.history_roles=0 AND (b.transaction_id IS NULL OR (
            b.principal_kind='account' AND b.principal_id='00000000-0000-8000-8000-000000000001'
            AND b.client_id='internal-semantic-erasure' AND b.requested_by IS NULL))
      ) AS ready FROM required`,
      [JSON.stringify(initial.rows), JSON.stringify(accounts), owners, SEMANTIC_ERASURE_CHECKPOINT, relayLimit],
    );
    return rows[0]?.ready === true;
  };
}
