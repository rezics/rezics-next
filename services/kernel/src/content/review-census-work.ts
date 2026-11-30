import { DBOS } from '@dbos-inc/dbos-sdk';
import { readMembershipWorkConfig } from '../access/membership-work-config.ts';
import type { Access } from '../request/access.ts';
import type { WorkContext } from '../work/registry.ts';
import type { ReviewCensusStep } from './review-census.ts';
import {
  createReviewDiscoverySource,
  pendingReviewCensusHomes,
  refreshEmptyReviewCensusHomes,
  REVIEW_DISCOVERY_EMPTY_POSITION_LIMIT,
} from './review-discovery.ts';

export const REVIEW_CENSUS_WORKFLOW = 'content.review-census.sweep';
export const REVIEW_CENSUS_SCHEDULE = 'content.review-census.hourly';
export const REVIEW_CENSUS_BATCH_PAGES = 8;
const partitionWorkflow = 'content.review-census.partition';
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
export function registerReviewCensusWork(
  context: Pick<WorkContext, 'pool' | 'env' | 'clock'>,
  access: Access,
  partitions: readonly number[],
): void {
  const nativeSource = () =>
    createReviewDiscoverySource(
      {
        pool: context.pool,
        access,
        tokens: readMembershipWorkConfig(context.env).referenceKeys,
        clock: context.clock,
      },
      () => ({ actor: { kind: 'anonymous' }, deadline: Date.now() + 30_000 }),
    );
  const retry = { retriesAllowed: true, intervalSeconds: 1, backoffRate: 2, maxAttempts: 10 };
  const page = DBOS.registerStep((partition: number) => nativeSource().maintainCensus(partition), {
    name: 'content.review-census.page',
    ...retry,
  });
  const maintain = DBOS.registerWorkflow((partition: number) => maintainReviewCensusBatch(partition, page), {
    name: partitionWorkflow,
  });
  const due = DBOS.registerStep(
    (homes: readonly number[]) => pendingReviewCensusHomes(context.pool, homes, Date.now() + 30_000),
    { name: 'content.review-census.homes', ...retry },
  );
  const groupPage = DBOS.registerStep(
    async (homes: readonly number[], initial: boolean) => {
      const pending = initial ? await refreshEmptyReviewCensusHomes(context.pool, homes, Date.now() + 30_000) : homes;
      if (!pending.length) return [];
      const source = nativeSource();
      const results = await Promise.allSettled(pending.map((home) => source.maintainCensus(home)));
      // Finish every native transaction before DBOS retries a partially committed group.
      return pending.filter((_, index) => {
        const result = results[index]!;
        if (result.status === 'rejected') throw result.reason;
        return result.value.state === 'progress' || result.value.state === 'changed';
      });
    },
    { name: 'content.review-census.group-page', ...retry },
  );
  DBOS.registerWorkflow(
    async (_scheduledDate: Date, _context: unknown) => {
      const sweep = DBOS.workflowID!;
      const selectDue = await DBOS.patch('content.review-census.select-homes');
      const grouped = selectDue && (await DBOS.patch('content.review-census.group-pages'));
      const width = selectDue ? REVIEW_DISCOVERY_EMPTY_POSITION_LIMIT : concurrency;
      for (let offset = 0; offset < partitions.length; offset += width) {
        const window = partitions.slice(offset, offset + width);
        const homes = selectDue ? await due(window) : window;
        for (let n = 0; n < homes.length; n += concurrency) {
          let group = homes.slice(n, n + concurrency);
          if (grouped) {
            for (let round = 0; round < REVIEW_CENSUS_BATCH_PAGES && group.length; round++)
              group = await groupPage(group, round === 0);
            continue;
          }
          // Children execute directly so overlapping parent sweeps can finish.
          const handles = await Promise.all(
            group.map((partition) =>
              DBOS.startWorkflow(maintain, { workflowID: `${sweep}:partition:${partition}` })(partition),
            ),
          );
          await Promise.all(handles.map((handle) => handle.getResult()));
        }
      }
    },
    { name: REVIEW_CENSUS_WORKFLOW },
  );
}
