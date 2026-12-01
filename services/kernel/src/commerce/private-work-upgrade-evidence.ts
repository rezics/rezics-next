import { GrantDeniedError } from '../access/grant-commands.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { authoritativeTimeValue } from '../command/command.ts';
import { createHostedChapterPurchaseReader } from '../content/hosted-chapter-purchase-evidence.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import type { StripePort } from './model.ts';
import { readOrder, readOrderEntitlement } from './store.ts';
import { isLoopbackCheckoutPort, isLoopbackCheckoutSnapshot } from './stripe.ts';
import { createNativeWorkProgrammeReader } from './work-programme-assignment.ts';
import { WorkUpgradeSourceConflictError, type ReadWorkUpgradeEvidence } from './work-upgrade-checkout.ts';
import { chapterCreditEvidence } from './work-upgrade-evidence.ts';
import type { ChapterCreditEvidence } from './work-upgrade-quote.ts';

const MAX_TRIAL_BUYER_ORDERS = 32;

/** Explicit private installation. Its caller admits the buyer and exact Work offer before any read. */
export function createPrivateWorkUpgradeEvidenceReader(
  deps: Parameters<typeof createHostedChapterPurchaseReader>[0],
  stripe: StripePort,
): ReadWorkUpgradeEvidence {
  if (!isLoopbackCheckoutPort(stripe) || stripe.managedPayments) throw new GrantDeniedError();
  const { pool } = deps;
  const readMembership = createHostedChapterPurchaseReader(deps, createNativeWorkProgrammeReader(pool));

  return async ({ buyerAccountId, creatorAccountId, workId, programmeId, sourceOrderIds, time, deadline }) => {
    const route = routeOf(buyerAccountId);
    const workRoute = routeOf(workId);
    if (
      route === null ||
      routeOf(creatorAccountId) === null ||
      workRoute === null ||
      routeOf(programmeId) !== workRoute ||
      (sourceOrderIds !== undefined &&
        (sourceOrderIds.length > MAX_TRIAL_BUYER_ORDERS ||
          new Set(sourceOrderIds).size !== sourceOrderIds.length ||
          sourceOrderIds.some((id) => routeOf(id) !== route)))
    )
      throw new WorkUpgradeSourceConflictError();
    const checkLifetime = () => {
      authoritativeTimeValue(time);
      requireAccessDeadline(deadline);
    };
    checkLifetime();
    const sources = await withBoundedReadOnlyTransaction(pool, deadline, async (client) => {
      const partition = await readPartition(client, partitionOf(route));
      if (!partition || partition.writeState !== 'active' || partition.movedTo !== null)
        throw new WorkUpgradeSourceConflictError();
      // Cap the indexed buyer-home scan before inspecting any candidate. A partial history could hide a duplicate.
      const ids =
        sourceOrderIds ??
        (
          await client.query<{ id: string }>(
            `SELECT order_id AS id FROM commerce.purchase_order
               WHERE route=$1 AND buyer_account_id=$2 ORDER BY order_id LIMIT $3`,
            [route, buyerAccountId, MAX_TRIAL_BUYER_ORDERS + 1],
          )
        ).rows.map(({ id }) => id);
      if (ids.length > MAX_TRIAL_BUYER_ORDERS) throw new WorkUpgradeSourceConflictError();
      const purchases = [];
      for (const id of ids) {
        const order = await readOrder(client, route, id);
        if (
          !order ||
          order.buyerAccountId !== buyerAccountId ||
          order.creatorAccountId !== creatorAccountId ||
          order.settlement !== 'paid' ||
          order.workBuyout ||
          !order.checkoutSessionId
        )
          continue;
        const capture = order.contentPost ?? order.contentEdition;
        if (!capture) continue;
        const entitlement = await readOrderEntitlement(client, route, id);
        if (entitlement?.accountId !== buyerAccountId || entitlement.revokedAt !== null) continue;
        purchases.push({ order, capture, entitlement, sessionId: order.checkoutSessionId });
      }
      return purchases;
    });

    const evidence: ChapterCreditEvidence[] = [];
    for (const { order, capture, entitlement, sessionId } of sources) {
      checkLifetime();
      const membership = await readMembership({
        benefit: capture.benefit,
        targetSubjectId: capture.targetSubjectId,
        creatorAccountId,
        workId,
        programmeId,
        time,
        deadline,
      });
      if (!membership) continue;
      checkLifetime();
      const snapshot = await withRequestDeadline(deadline, () => stripe.readCheckout(sessionId));
      if (!isLoopbackCheckoutSnapshot(snapshot)) throw new WorkUpgradeSourceConflictError();
      const contribution = chapterCreditEvidence(order, entitlement, membership, snapshot);
      if (contribution) evidence.push(contribution);
    }
    checkLifetime();
    return evidence;
  };
}
