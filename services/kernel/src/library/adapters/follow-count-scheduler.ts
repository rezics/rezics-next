import { COMMAND_STEP_RETRIES } from '../../work/retries.ts';
import { planFollowCountBatches } from '../application/index.ts';

const CONCURRENCY = 4;
const BATCH_SIZE = 8;
const PAGE_SIZE = CONCURRENCY * BATCH_SIZE;
const SWEEP_MS = 10_000;
export const FOLLOW_COUNT_POLL_MS = 250;

type Scheduler = {
  idle(): Promise<boolean>;
  homes(after: number, size: number): Promise<number[]>;
  sample(homes: number[]): Promise<number[]>;
  accountHome(after: number): Promise<number | null>;
  maintain(home: number): Promise<boolean>;
};

/** Only partition numbers survive a turn. The native pending indexes and
 * bootstrap cursors can rebuild every hint after a crash or lease change. */
export function createFollowCountPager(ports: Scheduler, now = Date.now) {
  const ready = new Set<number>();
  const failures = new Map<number, { attempts: number; due: number }>();
  let nextRetryPoll = 0;
  let nextSweep = 0;
  let after: number | null = null;
  let accountAfter = -1;
  let nextAccountPoll = 0;
  let preferSweep = true;

  async function sweep(at: number, errors: unknown[]) {
    if (after === null) {
      nextSweep = at + SWEEP_MS;
      try {
        if (await ports.idle()) return [];
      } catch (error) {
        errors.push(error);
      }
      after = -1;
    }
    const homes = await ports.homes(after, PAGE_SIZE);
    after = homes.length < PAGE_SIZE ? null : homes.at(-1)!;
    if (!homes.length) return [];
    const groups: number[][] = [];
    for (let index = 0; index < homes.length; index += BATCH_SIZE) groups.push(homes.slice(index, index + BATCH_SIZE));
    const plan = await planFollowCountBatches(groups, ports.sample);
    if (plan.failure) errors.push(plan.failure.reason);
    return plan.batches;
  }

  async function urgent(at: number, errors: unknown[]) {
    const homes = new Set<number>();
    if (at >= nextAccountPoll) {
      try {
        const home = await ports.accountHome(accountAfter);
        accountAfter = home ?? -1;
        if (home !== null) homes.add(home);
        else nextAccountPoll = at + FOLLOW_COUNT_POLL_MS;
      } catch (error) {
        errors.push(error);
        nextAccountPoll = at + FOLLOW_COUNT_POLL_MS;
      }
    }
    // Inspect only failed homes once per retry interval, never account rows.
    if (failures.size && at >= nextRetryPoll) {
      nextRetryPoll = at + COMMAND_STEP_RETRIES.intervalSeconds * 1000;
      for (const [home, failure] of failures)
        if (failure.due <= at) {
          if (failure.attempts > 0) ready.add(home);
          else failures.delete(home);
        }
    }
    for (const home of ready) {
      homes.add(home);
      if (homes.size === CONCURRENCY) break;
    }
    return Array.from(homes, (home) => [home]);
  }

  return async function step() {
    const at = now();
    const errors: unknown[] = [];
    const due = after !== null || at >= nextSweep;
    // Alternate hot partitions with the next installed page. Neither a
    // continuously growing owner nor a failed probe can starve the other.
    let batches = due && preferSweep ? [] : await urgent(at, errors);
    preferSweep = batches.length > 0;
    if (due && !batches.length) batches = await sweep(at, errors);
    await Promise.all(
      batches.map(async (batch) => {
        for (const home of batch) {
          const prior = failures.get(home);
          if (prior && prior.due > at) continue;
          ready.delete(home);
          try {
            if (await ports.maintain(home)) ready.add(home);
            failures.delete(home);
          } catch (error) {
            errors.push(error);
            const policy = COMMAND_STEP_RETRIES;
            const attempts = (prior?.attempts ?? 0) + 1;
            const retry = attempts < policy.maxAttempts && policy.shouldRetry(error);
            const delay = retry ? policy.intervalSeconds * 1000 * policy.backoffRate ** (attempts - 1) : SWEEP_MS;
            failures.set(home, { attempts: retry ? attempts : 0, due: now() + delay });
          }
        }
      }),
    );
    if (errors.length) throw errors[0];
    return after !== null || ready.size > 0 || (accountAfter >= 0 && at >= nextAccountPoll);
  };
}
