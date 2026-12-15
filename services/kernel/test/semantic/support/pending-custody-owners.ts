import type { AccountErasureFixture } from './account-erasure-fixture.ts';
import { partitionOf, routeOf } from '../../../src/route/route.ts';
import { erasureWorkTurn } from '../../../src/semantic/account-erasure-owner.ts';

/** One statement proves both the observed pending custody and who still owes it.
 * A successful parent alone can never stand in for live or scheduled work. */
export async function pendingCustodyOwners(db: AccountErasureFixture['db']['admin'], accounts: readonly string[]) {
  const { rows } = await db.query<{
    account: string;
    at: string;
    owner: string;
    name: string;
    queue_name: string;
    queue_partition_key: string;
    status: 'PENDING' | 'DELAYED';
    root_status: string;
    root_id: string;
    delayed: boolean;
    active: boolean;
  }>(
    `SELECT p.account_id::text AS account,p.at::text,p.workflow_id AS owner,w.name,w.queue_name,w.queue_partition_key,
            w.status,r.status AS root_status,r.workflow_uuid AS root_id,
            w.status='DELAYED' AND w.delay_until_epoch_ms IS NOT NULL AND w.started_at_epoch_ms IS NULL AS delayed,
            w.status='PENDING' AND w.started_at_epoch_ms IS NOT NULL AS active
       FROM unnest($1::integer[],$2::uuid[]) a(route,account_id)
       JOIN semantic.erasure_progress p USING(route,account_id)
       JOIN access.erasure e ON (e.route,e.account_id,e.at)=(p.route,p.account_id,p.at)
       JOIN semantic.erasure_fence f ON (f.route,f.account_id,f.at)=(p.route,p.account_id,p.at)
       JOIN dbos.workflow_status r ON r.workflow_uuid='semantic:erasure:'||p.account_id::text||':'||p.at::text
       JOIN dbos.workflow_status w ON w.workflow_uuid=p.workflow_id
       CROSS JOIN LATERAL (SELECT substring(p.workflow_id FROM ':custody:([1-9][0-9]{0,15})$')::bigint - 1 AS previous) n
      WHERE e.version=1 AND e.completed_at IS NULL AND p.state='pending-shared-custody' AND p.partition_no=4096
        AND r.name='semantic.erasure.local' AND r.queue_name='effects' AND r.queue_partition_key=w.queue_partition_key
        AND w.status IN ('PENDING','DELAYED') AND w.completed_at IS NULL
        AND w.workflow_deadline_epoch_ms IS NULL AND w.workflow_timeout_ms IS NULL
        AND EXISTS(SELECT FROM dbos.workflow_status prior JOIN dbos.operation_outputs o USING(workflow_uuid)
            WHERE prior.workflow_uuid=ANY(
              CASE WHEN w.status='PENDING' THEN ARRAY[w.workflow_uuid]
                   WHEN n.previous=0 THEN ARRAY[r.workflow_uuid]
                   WHEN n.previous>0 THEN ARRAY[r.workflow_uuid||':ready:'||n.previous,
                                                 r.workflow_uuid||':custody:'||n.previous]
              END)
              AND prior.name=w.name AND prior.queue_name=w.queue_name AND prior.queue_partition_key=w.queue_partition_key
              AND (w.status='PENDING' OR (prior.status='SUCCESS' AND EXISTS (
                 SELECT FROM dbos.operation_outputs posted WHERE posted.workflow_uuid=prior.workflow_uuid
                   AND posted.function_id>o.function_id AND posted.error IS NULL
                   AND posted.function_name='semantic.erasure.custody.defer')))
              AND o.function_name='semantic.erasure.custody.step' AND o.error IS NULL
              AND o.output::jsonb->'json'->>'state'='pending'
              AND o.output::jsonb->'json'->>'reason' IN ('source-progress','producer-contract-unavailable'))`,
    [accounts.map(routeOf), accounts],
  );
  return rows.flatMap((row) => {
    const turn = erasureWorkTurn(row.account, row.at, row.owner);
    if (
      turn === undefined ||
      row.name !== 'semantic.erasure.local' ||
      row.queue_name !== 'effects' ||
      row.queue_partition_key !== `semantic_erasure_local:${partitionOf(routeOf(row.account)!)}:work` ||
      (turn === 0
        ? row.root_status !== 'PENDING' || !row.active
        : row.root_status !== 'SUCCESS' || (!row.active && !row.delayed))
    )
      return [];
    return [{ ...row, turn }];
  });
}
