import { DBOS } from '@dbos-inc/dbos-sdk';
import { noEffect, runCommand } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { stepSemanticErasure, SEMANTIC_ERASURE_PROGRESS, SEMANTIC_ERASURE_SCHEDULED } from './account-erasure.ts';
import { readSemanticErasureCustody } from './account-erasure-custody.ts';
import { erasureWorkId, erasureWorkTurn, semanticErasureWorkKey } from './account-erasure-owner.ts';

const workflowName = 'semantic.erasure.local';
const custodyDelaySeconds = 60;
const serviceIdentity = {
  principal: { kind: 'account', id: '00000000-0000-8000-8000-000000000001' },
  basis: { clientId: 'internal-semantic-erasure', requestedBy: null },
} as const;

/** A committed successor and its wake are one account-home decision. Redelivery
 * of a wake always targets the current owner, including after DBOS retention. */
async function locateWork(
  pool: WorkContext['pool'],
  accountId: string,
  parent?: string,
  schedule: 'ready' | 'custody' = 'custody',
) {
  const route = routeOf(accountId)!;
  return (
    await runCommand(pool, { partition: partitionOf(route), ...serviceIdentity }, async (tx) => {
      await tx.query('SET LOCAL enable_seqscan=off');
      const result = await tx.query<{ at: string; workflow_id: string | null }>(
        `SELECT p.at::text,p.workflow_id FROM semantic.erasure_progress p
       JOIN access.erasure e USING(route,account_id,at)
       JOIN semantic.erasure_fence f USING(route,account_id,at)
       WHERE p.route=$1 AND p.account_id=$2 AND e.version=1 FOR UPDATE OF p`,
        [route, accountId],
      );
      const current = result.rows[0];
      if (!current) throw new TypeError('Missing Semantic account erasure obligation');
      const { at, workflow_id: owner } = current;
      const turn = owner === null ? 0 : erasureWorkTurn(accountId, at, owner);
      if (turn === undefined) throw new TypeError('Invalid Semantic erasure work owner');
      if (parent !== undefined) {
        const previous = erasureWorkTurn(accountId, at, parent);
        if (owner === null || previous === undefined || previous > turn || (previous === turn && parent !== owner))
          throw new TypeError('Invalid Semantic custody predecessor');
        // A lost reply or replay of an older step cannot supersede the committed tail.
        if (previous < turn) return noEffect({ workflowID: owner, turn });
      } else if (owner !== null) return noEffect({ workflowID: owner, turn });
      const next = parent === undefined ? 0 : turn + 1;
      const workflowID = erasureWorkId(accountId, at, next, schedule);
      const update = await tx.query(
        `UPDATE semantic.erasure_progress SET workflow_id=$3
       WHERE route=$1 AND account_id=$2 AND workflow_id IS NOT DISTINCT FROM $4`,
        [route, accountId, workflowID, owner],
      );
      if (update.rowCount !== 1) throw new Error('Semantic erasure owner changed');
      return {
        value: { workflowID, turn: next },
        events: [
          {
            type: parent === undefined ? SEMANTIC_ERASURE_PROGRESS : SEMANTIC_ERASURE_SCHEDULED,
            subject: accountId,
            data: { accountId },
          },
        ],
      };
    })
  ).value;
}

/** Every page is its own persisted step. Unknown receiving evidence is pending
 * even when the workflow that committed its next wake has finished. */
export function registerSemanticErasureWork({ pool, client }: WorkContext) {
  const retry = { retriesAllowed: true, intervalSeconds: 1, backoffRate: 2, maxAttempts: 10 };
  const step = DBOS.registerStep(async (accountId: string) => stepSemanticErasure(pool, accountId, 'workflow'), {
    name: 'semantic.erasure.local.step',
    ...retry,
  });
  const custody = DBOS.registerStep(
    async (accountId: string) => readSemanticErasureCustody(pool, accountId, DBOS.workflowID),
    {
      name: 'semantic.erasure.custody.step',
      ...retry,
    },
  );
  const defer = DBOS.registerStep(
    async (accountId: string, schedule: 'ready' | 'custody' = 'custody') => {
      if (!DBOS.workflowID) throw new TypeError('Missing Semantic custody predecessor');
      await locateWork(pool, accountId, DBOS.workflowID, schedule);
    },
    { name: 'semantic.erasure.custody.defer', ...retry },
  );
  DBOS.registerWorkflow(
    async ({ accountId }: { accountId: string }) => {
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
        await defer(accountId, 'ready');
        return true;
      };
      for (;;) {
        while (local) {
          local = !(await step(accountId)).localComplete;
          if (await yieldActive()) return;
        }
        const observation = await custody(accountId);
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
          await defer(accountId);
          return;
        }
        await DBOS.sleep(custodyDelaySeconds * 1000);
      }
    },
    { name: workflowName },
  );

  return async (accountId: string) => {
    const owner = await locateWork(pool, accountId);
    await client.enqueue(
      {
        queueName: 'effects',
        workflowName,
        workflowID: owner.workflowID,
        workflowIDReusePolicy: 'return-existing',
        queuePartitionKey: semanticErasureWorkKey(routeOf(accountId)!),
        ...(owner.turn > 0 && owner.workflowID.includes(':custody:') && { delaySeconds: custodyDelaySeconds }),
      },
      { accountId },
    );
  };
}
