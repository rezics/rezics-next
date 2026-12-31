import { DBOS } from '@dbos-inc/dbos-sdk';
import { noEffect, runCommand } from '../command/command.ts';
import { partitionOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { stepSemanticErasure, semanticErasureProgressEvents, SEMANTIC_ERASURE_SCHEDULED } from './account-erasure.ts';
import { advanceSemanticErasureCustody } from './account-erasure-custody.ts';
import { erasureWorkId, erasureWorkTurn, semanticErasureWorkKey } from './account-erasure-owner.ts';

const workflowName = 'semantic.erasure.local';
const custodyDelaySeconds = 60;
const serviceIdentity = {
  principal: { kind: 'account', id: '00000000-0000-8000-8000-000000000001' },
  basis: { clientId: 'internal-semantic-erasure', requestedBy: null },
} as const;

type Scheduled = { route: number; workflowID: string; turn: number };

/** A committed successor and its wake are one account-home decision. Redelivery
 * of a wake always targets the current owner, including after DBOS retention. */
async function locateWork(
  pool: WorkContext['pool'],
  jobId: string,
  parent?: string,
  schedule: 'ready' | 'custody' = 'custody',
) {
  const home = await pool.query<{ route: number }>('SELECT route FROM semantic.erasure_progress WHERE job_id=$1', [
    jobId,
  ]);
  const route = home.rows[0]?.route;
  if (route === undefined) throw new TypeError('Missing Semantic erasure job');
  return (
    await runCommand<Scheduled | null>(pool, { partition: partitionOf(route), ...serviceIdentity }, async (tx) => {
      await tx.query('SET LOCAL enable_seqscan=off');
      const result = await tx.query<{ workflow_id: string | null; custody_complete: boolean; state: string }>(
        `SELECT p.workflow_id,p.custody_complete,p.state FROM semantic.erasure_progress p
       JOIN access.erasure e USING(route,account_id,at)
       JOIN semantic.erasure_fence f USING(route,account_id,at)
       WHERE p.route=$1 AND p.job_id=$2 AND e.version=1 AND p.source_protocol=1 AND p.source_version=e.version
       FOR UPDATE OF p`,
        [route, jobId],
      );
      const current = result.rows[0];
      if (!current) throw new TypeError('Missing Semantic account erasure obligation');
      const owner = current.workflow_id;
      const turn = owner === null ? 0 : erasureWorkTurn(jobId, owner);
      if (turn === undefined) throw new TypeError('Invalid Semantic erasure work owner');
      // An actual post-ack late admission resets local progress. Only its wake
      // may allocate a fresh owner. Duplicate wakes cannot revive a closed job.
      const reopened = current.custody_complete && current.state === 'local';
      if (current.custody_complete && (!reopened || parent !== undefined)) return noEffect(null);
      if (parent !== undefined) {
        const previous = erasureWorkTurn(jobId, parent);
        if (owner === null || previous === undefined || previous > turn || (previous === turn && parent !== owner))
          throw new TypeError('Invalid Semantic custody predecessor');
        if (previous < turn) return noEffect({ route, workflowID: owner, turn });
      } else if (owner !== null && !reopened) return noEffect({ route, workflowID: owner, turn });
      const next = owner === null ? 0 : turn + 1;
      const workflowID = erasureWorkId(jobId, next, reopened ? 'ready' : schedule);
      const update = await tx.query(
        `UPDATE semantic.erasure_progress SET workflow_id=$3,custody_complete=false
       WHERE route=$1 AND job_id=$2 AND workflow_id IS NOT DISTINCT FROM $4`,
        [route, jobId, workflowID, owner],
      );
      if (update.rowCount !== 1) throw new Error('Semantic erasure owner changed');
      return {
        value: { route, workflowID, turn: next },
        events:
          parent === undefined
            ? semanticErasureProgressEvents(jobId)
            : [{ type: SEMANTIC_ERASURE_SCHEDULED, subject: jobId, data: { jobId } }],
      };
    })
  ).value;
}

/** Resolve the account only inside the native step. A replayed DBOS input
 * cannot transfer the original job's authority to another workflow. */
async function localStep(pool: WorkContext['pool'], jobId: string, workflowId: string | undefined) {
  if (erasureWorkTurn(jobId, workflowId) === undefined) throw new TypeError('Invalid Semantic erasure work owner');
  const { rows } = await pool.query<{ account_id: string; workflow_id: string; custody_complete: boolean }>(
    `SELECT p.account_id,p.workflow_id,p.custody_complete FROM semantic.erasure_progress p
      JOIN access.erasure e USING(route,account_id,at)
      JOIN semantic.erasure_fence f USING(route,account_id,at)
     WHERE p.job_id=$1 AND e.version=1 AND p.source_protocol=1 AND p.source_version=e.version`,
    [jobId],
  );
  const current = rows[0];
  if (!current) throw new TypeError('Missing Semantic account erasure obligation');
  if (current.workflow_id !== workflowId || current.custody_complete) return null;
  return stepSemanticErasure(pool, current.account_id, 'workflow');
}

/** Every page is its own persisted step. Unknown receiving evidence is pending
 * even when the workflow that committed its next wake has finished. */
export function registerSemanticErasureWork({ pool, client }: WorkContext) {
  const retry = { retriesAllowed: true, intervalSeconds: 1, backoffRate: 2, maxAttempts: 10 };
  const step = DBOS.registerStep(async (jobId: string) => localStep(pool, jobId, DBOS.workflowID), {
    name: 'semantic.erasure.local.step',
    ...retry,
  });
  const custody = DBOS.registerStep(
    async (jobId: string) => advanceSemanticErasureCustody(pool, jobId, DBOS.workflowID),
    {
      name: 'semantic.erasure.custody.step',
      ...retry,
    },
  );
  const defer = DBOS.registerStep(
    async (jobId: string, schedule: 'ready' | 'custody' = 'custody') => {
      if (!DBOS.workflowID) throw new TypeError('Missing Semantic custody predecessor');
      await locateWork(pool, jobId, DBOS.workflowID, schedule);
    },
    { name: 'semantic.erasure.custody.defer', ...retry },
  );
  DBOS.registerWorkflow(
    async ({ jobId }: { jobId: string }) => {
      // A successor starts by checking the exact recorded owner and custody.
      // Only an authenticated rewind can reopen its local page loop.
      let local = !DBOS.workflowID?.includes(':custody:') && !DBOS.workflowID?.includes(':ready:');
      // Charge even a terminal local page. Reopening a local pass cannot
      // reset the budget, and a pending producer releases this seat sooner.
      const activePages = 8;
      let remaining = activePages;
      const yieldActive = async () => {
        if (--remaining > 0) return false;
        remaining = activePages;
        // On replay an older receipt at this ordinal must run in its original order.
        if (!(await DBOS.patch('semantic-erasure-active-turn'))) return false;
        await defer(jobId, 'ready');
        return true;
      };
      for (;;) {
        while (local) {
          const page = await step(jobId);
          if (!page) return;
          local = !page.localComplete;
          if (await yieldActive()) return;
        }
        const observation = await custody(jobId);
        if (observation.state !== 'pending') return;
        local = observation.reason === 'local-cleanup' && observation.resumeLocal === true;
        if (local) continue;
        if (observation.reason === 'source-progress') {
          if (await yieldActive()) return;
          continue;
        }
        // Replay consumes any sleep already persisted at this operation ordinal.
        // A fresh wait records a durable delayed handoff and releases this seat.
        if (await DBOS.patch('semantic-erasure-custody-due')) {
          await defer(jobId);
          return;
        }
        await DBOS.sleep(custodyDelaySeconds * 1000);
      }
    },
    { name: workflowName },
  );

  return async (jobId: string) => {
    const owner = await locateWork(pool, jobId);
    if (!owner) return;
    await client.enqueue(
      {
        queueName: 'effects',
        workflowName,
        workflowID: owner.workflowID,
        workflowIDReusePolicy: 'return-existing',
        queuePartitionKey: semanticErasureWorkKey(owner.route),
        ...(owner.turn > 0 && owner.workflowID.includes(':custody:') && { delaySeconds: custodyDelaySeconds }),
      },
      { jobId },
    );
  };
}
