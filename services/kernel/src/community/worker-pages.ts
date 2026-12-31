import type { Pool } from 'pg';
import type { Effect } from '../events/effects.ts';
import { PARTITIONS, partitionOf } from '../route/route.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { expireRealmDiscovery } from './discovery-expiry.ts';
import { projectRealmDiscovery } from './discovery-projection.ts';
import { advanceCommunityEffect } from './effect-source.ts';
import { CommunityEffectWait } from './effect-wait.ts';
import { maintainRealmMemberCounts, nextRealmMemberCountHome } from './member-count.ts';
import {
  initializeRealmDiscoveryDependencies,
  nextRealmDiscoveryDependencyInstall,
} from './realm-discovery-dependencies.ts';
import { drainRealmDiscoveryFrontier } from './realm-discovery-frontier.ts';
import { publishNativeRealmDiscoveryWitness } from './realm-discovery-publisher.ts';
import {
  nextRealmDiscoveryTupleWitnessWork,
  repairRealmDiscoveryTupleWitness,
} from './realm-discovery-source-fences.ts';
import claim from './worker-claim.sql';
import finish from './worker-finish.sql';
import recoverFrontiers from './worker-recover-frontiers.sql';
import release from './worker-release.sql';

type CommunityWorker = {
  pool: Pool;
  clock: () => Date;
  deadlineNow: () => number;
  effects: ReadonlyMap<string, Effect>;
  drain: boolean;
};

type Page = {
  task: string;
  partition_no: number;
  locator: string;
  lease: string;
  member_home: number;
  attempt: number;
};
type Continuation = {
  finished?: boolean;
  periodMinutes?: number;
  memberHome?: number;
  delaySeconds?: number;
  attempt?: number;
};

/** Resume from the indexed outstanding home. Realm/source progress is committed
 * by the native command, so repeating a lost page acknowledgement is safe. */
export async function advanceRealmMemberCountSegment(pool: Pool, start: number): Promise<number> {
  const home = await nextRealmMemberCountHome(pool, start);
  if (home === PARTITIONS) return home;
  return (await maintainRealmMemberCounts(pool, home)) ? home : home + 1;
}

async function dependencyPage(pool: Pool, lease: string): Promise<Continuation> {
  const locator = await nextRealmDiscoveryTupleWitnessWork(pool);
  if (locator) {
    await repairRealmDiscoveryTupleWitness(pool, partitionOf(locator.route), locator.realmId);
    return {};
  }
  const partition = await nextRealmDiscoveryDependencyInstall(pool);
  if (partition !== null) {
    await initializeRealmDiscoveryDependencies(pool, partition);
    return {};
  }
  if (await publishNativeRealmDiscoveryWitness(pool)) return {};
  await recoverFrontiers.run(pool, { lease });
  return { periodMinutes: 1 };
}

async function processPage(worker: CommunityWorker, page: Page): Promise<Continuation> {
  const { pool, effects, clock, deadlineNow } = worker;
  switch (page.task) {
    case 'members': {
      const home = await advanceRealmMemberCountSegment(pool, page.member_home);
      return home === PARTITIONS ? { periodMinutes: 10 } : { memberHome: home };
    }
    case 'dependencies':
      return dependencyPage(pool, page.lease);
    case 'expiry':
      await expireRealmDiscovery(pool, { clock, deadlineNow });
      return { periodMinutes: 1 };
    case 'project':
      return { finished: !(await projectRealmDiscovery(pool, page.locator, { clock, deadlineNow })) };
    case 'frontier': {
      const state = await drainRealmDiscoveryFrontier(pool, {
        partition: page.partition_no,
        obligation: page.locator,
      });
      if (state === 'settled') return { finished: true };
      return state === 'draining' ? {} : { periodMinutes: 1 };
    }
    case 'effect': {
      const effect = effects.get(page.locator);
      if (!effect) throw new Error('Unknown Community effect');
      return { finished: !(await advanceCommunityEffect(pool, effect, page.partition_no, page.lease)) };
    }
    default:
      throw new Error('Unknown Community page');
  }
}

function retryPage(page: Page, error: unknown): Continuation {
  if (error instanceof CommunityEffectWait) return { delaySeconds: error.seconds };
  const generic = page.task === 'effect';
  const policy = COMMAND_STEP_RETRIES;
  if ((generic || policy.shouldRetry(error)) && page.attempt + 1 < (generic ? 10 : policy.maxAttempts)) {
    return {
      memberHome: page.member_home,
      attempt: page.attempt + 1,
      delaySeconds: policy.intervalSeconds * policy.backoffRate ** page.attempt,
    };
  }
  // The owner retains the unfinished page after the bounded retry series.
  return { memberHome: page.member_home, delaySeconds: page.task === 'members' ? 600 : 60 };
}

/** One indexed claim and one bounded owner page. Never hold a connection
 * across domain operations or a retry wait. An expired lease can be reclaimed
 * without letting its predecessor close a newer wake. */
export async function advanceCommunityWork(worker: CommunityWorker): Promise<boolean> {
  const { pool, drain } = worker;
  const page = await claim.run(pool, { drain });
  if (!page) return false;
  if (!page.lease) throw new Error('Missing Community worker lease');
  const key = { task: page.task, partition_no: page.partition_no, locator: page.locator, lease: page.lease };
  const leased = { ...page, lease: page.lease };
  let next: Continuation;
  let failed = false;
  try {
    next = await processPage(worker, leased);
  } catch (error) {
    failed = !(error instanceof CommunityEffectWait);
    next = retryPage(leased, error);
  }
  // If an admission raced the last empty read, finish keeps the key. A
  // replacement row cannot match our lease even when it has the same locator.
  if (next.finished) await finish.run(pool, key);
  await release.run(pool, {
    ...key,
    member_home: next.memberHome ?? 0,
    delay_seconds: next.delaySeconds ?? 0,
    period_minutes: next.periodMinutes ?? 0,
    attempt: next.attempt ?? 0,
  });
  if (failed) throw new Error('Community worker page failed');
  return true;
}
