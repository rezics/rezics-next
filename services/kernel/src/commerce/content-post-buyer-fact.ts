import type { Pool } from 'pg';
import { createContentPostBuyerFact } from '../access/authenticated-benefit.ts';
import {
  contentPostBenefitBinding,
  copyContentPostBenefit,
  type ContentPostBuyerFactReader,
} from '../access/content-benefit.ts';
import { usesPostListingBuyerPlan } from '../access/post-listing-plan.ts';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../access/unavailable.ts';
import type { KernelClock } from '../clock.ts';
import { authoritativeTimeValue } from '../command/command.ts';
import { withBoundedReadLifetime } from '../database/bounded-read-lifetime.ts';
import { preparedStatementClient } from '../database/native-source-query.ts';
import { hasQueryAccounting, retireConnection, withConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem.ts';
import { routeOf } from '../route/route.ts';
import { decodeCapturedContentPost } from './benefit.ts';
import lookup from './content-post-buyer-fact.sql';

export type { ContentPostBuyerFactReader };

/** Native current buyer-home reader for one stable Post; it never asks Content to authorize bytes. */
export function createContentPostBuyerFactReader(config: {
  pool: Pool;
  clock?: KernelClock;
}): ContentPostBuyerFactReader {
  return async (input) => {
    const { buyerAccountId, time, deadline } = input;
    const at = authoritativeTimeValue(time);
    if (!Number.isFinite(deadline)) throw new TypeError('Invalid buyer fact deadline');
    requireAccessDeadline(deadline);
    const route = routeOf(buyerAccountId);
    if (route === null) throw new TypeError('Invalid buyer account');
    const benefit = copyContentPostBenefit(input.benefit);
    try {
      // Each exact Post still has its own buyer-home transaction and release.
      // Metered owners admit each setup statement separately.
      const batchSetup = !hasQueryAccounting(config.pool);
      const entitlement = await withBoundedReadLifetime(
        (work) => withConnection(config.pool, work),
        retireConnection,
        deadline,
        async (bounded) => {
          if (!batchSetup)
            await bounded.query(`SET LOCAL statement_timeout = '${Math.max(1, Math.floor(deadline - Date.now()))}ms'`);
          // Reuse only the plan on this connection. Every Post still binds
          // its own input and observes a fresh, independently bounded snapshot.
          const client =
            batchSetup && usesPostListingBuyerPlan(time)
              ? preparedStatementClient(bounded, lookup['~standard'].query.text, 'commerce_post_buyer_listing_v1')
              : bounded;
          const rows = await lookup.run(client, {
            route,
            account_id: buyerAccountId,
            at_ms: Date.parse(at),
            benefit: JSON.stringify(benefit),
            post_route: String(benefit.resource.route),
            post_id: benefit.resource.id,
          });
          const row = rows[0];
          if (!row || row.homeState !== 'active') throw new ProblemError('partition_unavailable');
          if (rows.length !== 1 || row.buyerId !== buyerAccountId || row.buyerRoute !== route)
            throw new ProblemError('dependency_unavailable');
          // Only a missing entitlement on an admitted home and account proves no purchase.
          let current: { id: string; revision: number } | null = null;
          if (row.id !== null) {
            const capture = decodeCapturedContentPost(row.contentPost);
            if (
              row.accountId !== buyerAccountId ||
              row.route !== route ||
              routeOf(row.id) !== route ||
              row.orderId === null ||
              routeOf(row.orderId) !== route ||
              row.offerId === null ||
              routeOf(row.offerId) === null ||
              row.revision === null ||
              !Number.isSafeInteger(row.revision) ||
              row.revision < 1 ||
              row.revokedAt !== null ||
              row.revokeReason !== null ||
              row.grantedAt === null ||
              !Number.isFinite(Date.parse(row.grantedAt)) ||
              Date.parse(row.grantedAt) > Date.parse(at) ||
              !capture ||
              capture.targetSubjectId !== row.targetSubjectId ||
              contentPostBenefitBinding(capture.benefit) !== contentPostBenefitBinding(benefit)
            )
              throw new ProblemError('dependency_unavailable');
            current = { id: row.id, revision: row.revision };
          }
          authoritativeTimeValue(time);
          requireAccessDeadline(deadline);
          return current;
        },
        {
          transaction: batchSetup ? 'repeatable-read-with-local-timeout' : 'repeatable-read-read-only',
          deadlineError: () => new AccessUnavailableError('deadline'),
          mapError(error) {
            throwAccessUnavailable(error);
            return error;
          },
          isUncertainSettledQueryError: () => true,
        },
      );
      authoritativeTimeValue(time);
      requireAccessDeadline(deadline);
      if (!entitlement) return null;
      return createContentPostBuyerFact({
        benefit,
        buyerAccountId,
        entitlementId: entitlement.id,
        entitlementRevision: entitlement.revision,
        time,
        deadline,
      });
    } catch (error) {
      throwAccessUnavailable(error, deadline);
      if (error instanceof ProblemError) throw error;
      throw new ProblemError('dependency_unavailable');
    }
  };
}
