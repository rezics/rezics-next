import { randomUUID } from 'node:crypto';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { retireWorkSchedule, startPageService, type WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { workStepDeadline } from './collection-command-work.ts';
import install from './maintenance-schedule-install.sql';
import claim from './maintenance-schedule-claim.sql';
import finish from './maintenance-schedule-finish.sql';
import release from './maintenance-schedule-release.sql';
import request from './maintenance-schedule-request.sql';

type Sweep<T> = {
  schedule: string;
  workflow: string;
  intervalMinutes: 1 | 10;
  offsetMinutes?: 3;
  start(at: Date): T;
  page(cursor: T): Promise<T | null>;
  /** Keep a failed item pending at its source and allow later keys to run. */
  onFailure?(cursor: T): T | null;
};

/** Request an early pass without passing a caller-selected cursor, owner or cutoff. */
export async function requestLibrarySweep(context: Pick<WorkContext, 'pool' | 'clock'>, schedule: string) {
  const row = await withBoundedCommandConnection(context.pool, workStepDeadline(), (connection) =>
    request.run(connection, { schedule, now_at: context.clock().toISOString() }),
  );
  if (!row) throw new Error('Library maintenance schedule is not installed');
}

/** Only the UTC slot and lease are shared. All sensitive sweep coordinates live in the active
 * executor. A replacement reopens the same pass from its first indexed page. Domain checkpoints
 * and writer fences remain authoritative even if an old executor finishes a page after lease loss. */
export async function registerLibrarySweep<T>(context: WorkContext, config: Sweep<T>) {
  const { schedule, intervalMinutes, offsetMinutes = 0 } = config;
  const cron = intervalMinutes === 1 ? '*' : offsetMinutes === 3 ? '3,13,23,33,43,53' : '*/10';
  await retireWorkSchedule(context, {
    scheduleName: schedule,
    workflowName: config.workflow,
    queueName: 'maintenance',
    schedule: `${cron} * * * *`,
  });
  if (context.drainOriginals || context.client.preserveSchedules) return;
  const interval = config.intervalMinutes * 60_000;
  const offset = (config.offsetMinutes ?? 0) * 60_000;
  const slot = (at: number) => Math.floor((at - offset) / interval) * interval + offset;

  await withBoundedCommandConnection(context.pool, workStepDeadline(), (connection) =>
    install.run(connection, { schedule, next_at: new Date(slot(context.clock().getTime()) + interval).toISOString() }),
  );
  context.addService(() => {
    let ticket = randomUUID();
    let current: { cursor: T | null; started: string } | undefined;
    let failures = 0;
    let retryAt = 0;
    const service = startPageService(
      context.pool,
      { consumer: schedule.replace(/[.-]/g, '_').toLowerCase(), activeMs: 0, idleMs: 1000 },
      async () => {
        if (Date.now() < retryAt) return false;
        const now = context.clock();
        const at = slot(now.getTime());
        const lease = await withBoundedCommandConnection(context.pool, workStepDeadline(), (connection) =>
          claim.run(connection, {
            schedule,
            ticket,
            now_at: now.toISOString(),
            slot_at: new Date(at).toISOString(),
          }),
        );
        if (lease?.ticket !== ticket || !lease.started) {
          if (current) ticket = randomUUID();
          current = undefined;
          failures = 0;
          return false;
        }
        if (!current || current.started !== lease.started)
          current = { started: lease.started, cursor: config.start(new Date(lease.started)) };
        if (current.cursor !== null) {
          const cursor = current.cursor;
          try {
            current.cursor = await config.page(cursor);
            failures = 0;
            if (current.cursor !== null) return true;
          } catch (error) {
            const retry = COMMAND_STEP_RETRIES;
            if (retry.shouldRetry(error) && ++failures < retry.maxAttempts) {
              retryAt = Date.now() + 1000 * retry.intervalSeconds * retry.backoffRate ** (failures - 1);
            } else {
              current.cursor = config.onFailure?.(cursor) ?? null;
              failures = 0;
            }
            throw error;
          }
        }
        await withBoundedCommandConnection(context.pool, workStepDeadline(), (connection) =>
          finish.run(connection, {
            schedule,
            ticket,
            next_at: new Date(slot(context.clock().getTime()) + interval).toISOString(),
          }),
        );
        ticket = randomUUID();
        current = undefined;
        failures = 0;
        return false;
      },
    );
    return {
      async stop() {
        await service.stop();
        if (current)
          await withBoundedCommandConnection(context.pool, workStepDeadline(), (connection) =>
            release.run(connection, { schedule, ticket }),
          );
      },
    };
  });
}
