import { DBOS } from '@dbos-inc/dbos-sdk';
import { registerContentPage } from './scheduled-page.ts';
import { readMembershipWorkConfig } from '../access/membership-work-config.ts';
import type { Access } from '../request/access.ts';
import type { WorkContext } from '../work/registry.ts';
import type { ReviewCensusStep } from './review-census.ts';
import {
  createReviewDiscoverySource,
  pendingReviewCensusHomes,
  REVIEW_DISCOVERY_EMPTY_POSITION_LIMIT,
} from './review-discovery.ts';

export const REVIEW_CENSUS_WORKFLOW = 'content.review-census.sweep';
export const REVIEW_CENSUS_SCHEDULE = 'content.review-census.hourly';
export const REVIEW_CENSUS_BATCH_PAGES = 8;
const concurrency = 8;

/** Bound one partition's maintenance turn. The next turn resumes the installation's
 * committed signed frontier; no workflow-local cursor supplies population evidence. */
export async function maintainReviewCensusBatch(
  partition: number,
  step: (partition: number) => Promise<ReviewCensusStep>,
): Promise<ReviewCensusStep> {
  let result: ReviewCensusStep;
  for (let page = 0; page < REVIEW_CENSUS_BATCH_PAGES; page++) {
    result = await step(partition);
    if (result.state !== 'progress' && result.state !== 'changed') return result;
  }
  return result!;
}

/** Registered by Content's default supervisor. Every owner read gets its own
 * deadline and releases its connections before the next durable step. */
export function registerReviewCensusWork(context: WorkContext, access: Access, partitions: readonly number[]): void {
  const maintainWindow = registerContentPage(
    async (window: readonly number[]) => {
      const due = await pendingReviewCensusHomes(context.pool, window, Date.now() + 30_000);
      if (!due.length) return;
      const source = createReviewDiscoverySource(
        {
          pool: context.pool,
          access,
          tokens: readMembershipWorkConfig(context.env).referenceKeys,
          clock: context.clock,
        },
        () => ({ actor: { kind: 'anonymous' }, deadline: Date.now() + 30_000 }),
      );
      for (let offset = 0; offset < due.length; offset += concurrency) {
        await Promise.all(
          due
            .slice(offset, offset + concurrency)
            .map((partition) => maintainReviewCensusBatch(partition, (home) => source.maintainCensus(home))),
        );
      }
    },
    { name: 'content.review-census.window', retriesAllowed: true, intervalSeconds: 1, backoffRate: 2, maxAttempts: 10 },
  );
  DBOS.registerWorkflow(
    async () => {
      const width = REVIEW_DISCOVERY_EMPTY_POSITION_LIMIT;
      for (let offset = 0; offset < partitions.length; offset += width)
        await maintainWindow(partitions.slice(offset, offset + width));
    },
    { name: REVIEW_CENSUS_WORKFLOW },
  );
}
