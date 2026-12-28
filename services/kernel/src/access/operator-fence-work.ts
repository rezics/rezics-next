import { DBOS } from '@dbos-inc/dbos-sdk';
import type { KeyRing } from '../tokens/seal.ts';
import type { WorkContext } from '../work/registry.ts';
import { installAccessClock } from './access-clock.ts';
import { createCommittedContinuations } from './committed-continuations.ts';
import { allow, keyOf } from './operator-fence-runner.ts';
import { createAccess } from './permission.ts';

const workflowName = 'accounts.operator-fence-page';

/** The suspension's durable event starts the first page even if its HTTP/Auth
 * process died immediately after commit. Each workflow performs one page step,
 * releases every connection, then enqueues a separate workflow for its child. */
export function registerOperatorFenceWork(context: WorkContext, referenceKeys: KeyRing): void {
  const actions = new Map([['account:manage', { anonymous: false }]]);
  const access = createAccess({ actions, accountEvidence: () => null });
  installAccessClock(access, context.clock);
  const continuations = createCommittedContinuations({
    pool: context.pool,
    referenceKeys,
    access,
    clock: context.clock,
  });
  const effect = DBOS.registerStep(
    (reference: string, cursor?: string, previous?: string) =>
      continuations.continueCommittedPage(reference, cursor, previous),
    { name: 'accounts.operator-fence-page.run', retriesAllowed: true, maxAttempts: 10, intervalSeconds: 1 },
  );
  const enqueue = async (reference: string, root: string, cursor?: string, previous?: string) => {
    await context.client.enqueue(
      {
        workflowName,
        queueName: 'workflows',
        workflowID: `${workflowName}:${root}:${keyOf(cursor)}`,
        workflowIDReusePolicy: 'return-existing',
      },
      reference,
      root,
      cursor,
      previous,
    );
  };
  DBOS.registerWorkflow(
    async (reference: string, root: string, cursor?: string, previous?: string) => {
      const result = await effect(reference, cursor, previous);
      if (result.next) await enqueue(reference, root, result.next, result.pageKey);
    },
    { name: workflowName },
  );
  context.addEffects([
    {
      name: 'operator_fence',
      types: ['com.rezics.access.account.suspended.v1', 'com.rezics.access.account.reinstated.v1'],
      async run(event) {
        const data = event.data as { accountId: string; receiptId: string; continuationOperationKey?: string };
        if (!data.continuationOperationKey) return;
        const root = await continuations.read(data.continuationOperationKey, data.accountId);
        allow(root && root.barrierReceiptId === data.receiptId);
        await enqueue(root.reference, data.receiptId);
      },
    },
  ]);
}
