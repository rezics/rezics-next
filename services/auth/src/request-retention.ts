import type { PoolClient } from 'pg';
import { retireNativeRequest } from './application/index.ts';
import { nativeRequestRetentionStore } from './adapters/request-retention.ts';

// Registration retains its exact activation/expiry proof. A current non-stage
// operation uses the original finishCopyResult/completeCopy native return reader:
// its committed digest must actually be consumed. terminal_at/SDK status alone
// and historical missing attribution remain insufficient.
export async function nativeRequestConsumer(connection: PoolClient, workflowId: string) {
  const result = await connection.query<{ ready: boolean }>(
    `SELECT (r.erasure_stage_id IS NOT NULL OR w.ready) AS ready FROM auth_workflow_request r
     LEFT JOIN auth_copy_work w ON r.erasure_stage_id IS NULL AND w.workflow_id=r.workflow_id
     WHERE r.workflow_id=$1 AND (
       EXISTS (SELECT 1 FROM auth_native_consumer_proof p
         WHERE p.store='registration' AND p.key=r.erasure_stage_id AND p.binding->>1=r.workflow_id
           AND p.result->>'outcome' IN ('activated','expired'))
       OR (r.erasure_stage_id IS NULL AND r.terminal_at IS NOT NULL
         AND r.request_party_version=1 AND r.request_context_version=1 AND r.erasure_actor_version=1
         AND w.source_key=r.workflow_id AND w.result_digest IS NOT NULL AND w.result_finished_at IS NOT NULL))`,
    [workflowId],
  );
  return result.rows[0];
}

async function nativeRequestTerminal(connection: PoolClient, workflowId: string): Promise<boolean> {
  return (await nativeRequestConsumer(connection, workflowId))?.ready === true;
}

/** Bind the original consumer in the caller's transaction. This is independent
 * of the workflow scan and never turns missing/partial evidence into cleanup.
 */
export function retireNativeWorkflowRequest(connection: PoolClient, workflowId: string): Promise<boolean> {
  return retireNativeRequest(
    {
      ...nativeRequestRetentionStore(connection),
      terminal: (id) => nativeRequestTerminal(connection, id),
    },
    workflowId,
  );
}
