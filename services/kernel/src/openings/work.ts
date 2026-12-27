import { DBOS } from '@dbos-inc/dbos-sdk';
import { isOpeningDefinition, type OpeningActivity } from '@rezics/openings';
import { readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import { authoritativeTimeValue, mintReadTime, noEffect, runCommand } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';
import { advanceAutomatic } from './automatic.ts';
import { schedule } from './schedule.ts';
import { activeAccounts, hasOwner, publicIds, subjectIds, type OpeningConfig, type StoredVenue } from './store.ts';
import dueSql from './due.sql';
import lockSql from './lock-due.sql';

type Due = { id: string; version: number; due: number; activities: OpeningActivity[] };
export type OpeningWork = Pick<OpeningConfig, 'pool' | 'clock' | 'publicSubjects'>;

async function evaluate(config: OpeningWork, target: Due, eligible: boolean, defer = false) {
  const { pool, clock } = config;
  const deadline = Date.now() + 10_000;
  return runCommand(pool, { maintenance: true, partition: 0, clock, deadline }, async (db, { time }) => {
    const { id, version, due } = target;
    const now = Date.parse(authoritativeTimeValue(time));
    if (now < due) return noEffect(false);
    // Losing a race to a participant, another executor or a manual decision is harmless.
    const head = (
      await db.query<StoredVenue>(lockSql.sql, nativeQueryValues(lockSql, { id, version, due: BigInt(due) }))
    ).rows[0];
    if (!head || !hasOwner(head)) return noEffect(false);
    if (defer) {
      await schedule(db, head, now + 60_000);
    } else {
      if (!isOpeningDefinition(head.definition)) throw new Error('Invalid opening terms');
      const canAdvance =
        eligible &&
        (await activeAccounts(db, [head.owner_id])).has(head.owner_id) &&
        (await readExplicitExposureGrant(db, 'openings', head.owner_id, authoritativeTimeValue(time)));
      const next = await advanceAutomatic(db, head, now, canAdvance);
      await schedule(db, head, next);
    }
    return { value: true, events: [{ type: 'com.rezics.opening.changed.v1', subject: id, data: {} }] };
  });
}

/** One bounded maintenance page. No cross-domain checkout is held during a venue transaction. */
export async function evaluateOpenings(config: OpeningWork) {
  const deadline = Date.now() + 10_000;
  const due = await withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    await partitionReadClient(db, 0);
    const now = Date.parse(authoritativeTimeValue(await mintReadTime(db, config.clock)));
    return (await db.query<Due>(dueSql.sql, nativeQueryValues(dueSql, { now: BigInt(now) }))).rows;
  });
  if (!due.length) return;
  const visible = await publicIds(config, due.flatMap(subjectIds), deadline);
  let failures = 0;
  for (const row of due) {
    try {
      await evaluate(
        config,
        row,
        subjectIds(row).every((id) => visible.has(id)),
      );
    } catch {
      // A single failing venue must not block the oldest page indefinitely.
      failures++;
      await evaluate(config, row, false, true);
    }
  }
  if (failures) throw new Error('Some automatic opening decisions were deferred');
}

export function openingWorkModule(publicSubjects: (context: WorkContext) => OpeningWork['publicSubjects']): WorkModule {
  const name = 'openings.evaluate';
  return {
    name,
    async register(context) {
      const step = DBOS.registerStep(
        () => evaluateOpenings({ pool: context.pool, clock: context.clock, publicSubjects: publicSubjects(context) }),
        { name: name + '.page' },
      );
      DBOS.registerWorkflow(async (_scheduledAt: Date) => step(), { name });
      if (context.drainOriginals) return;
      await context.client.applySchedules([
        {
          scheduleName: name + '.every-minute',
          workflowName: name,
          schedule: '* * * * *',
          queueName: 'maintenance',
          cronTimezone: 'UTC',
          automaticBackfill: false,
        },
      ]);
    },
  };
}
