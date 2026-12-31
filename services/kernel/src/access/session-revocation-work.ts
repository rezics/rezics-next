import type { Pool } from 'pg';
import { cappedDeadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { createAccessDelivery, registerAccessDelivery } from './effect-delivery.ts';
import { sessionRevocationContinuation } from './lifecycle-review-source.ts';
import type { SuspensionValue } from './suspension.ts';

const SESSION_REVOCATION_ROOT_READ_BUDGET_MS = 10_000;

/** The trusted native Auth host, supplied by the Work composition. */
export type CommittedSessionRevocationWorkflow = {
  resumeCommittedSessionRevocation(input: { accountId: string; operationKey: string }): Promise<void>;
};

/** Recovery must still prove the original suspension before calling Auth.
 * A delivery lease conveys no authority to revoke a session. */
export function createSessionRevocationDelivery(pool: Pool, auth: CommittedSessionRevocationWorkflow) {
  return createAccessDelivery({
    name: 'suspension_auth',
    types: ['com.rezics.access.account.suspended.v1'],
    async run(event) {
      const { accountId, receiptId, minimumAuthnEpoch, continuationOperationKey } = event.data as SuspensionValue;
      if (continuationOperationKey === undefined) return;
      const route = routeOf(accountId);
      if (
        route === null ||
        event.subject !== accountId ||
        !event.source.startsWith(`urn:rezics:log:${partitionOf(route)}.`)
      )
        throw new Error('Invalid suspension event envelope');
      const deadline = cappedDeadlineFor(SESSION_REVOCATION_ROOT_READ_BUDGET_MS);
      const root = await sessionRevocationContinuation(pool, deadline, {
        accountId,
        operationKey: continuationOperationKey,
      });
      if (!root || root.barrierReceiptId !== receiptId || root.minimumAuthnEpoch !== minimumAuthnEpoch)
        throw new Error('Committed suspension continuation unavailable');
      await auth.resumeCommittedSessionRevocation({ accountId, operationKey: continuationOperationKey });
    },
  });
}

export function registerSessionRevocationWork(context: WorkContext, auth: CommittedSessionRevocationWorkflow): void {
  registerAccessDelivery(context, createSessionRevocationDelivery(context.pool, auth));
}
