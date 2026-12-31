import { requestLibrarySweep } from '../../../src/library/native-maintenance.ts';
import type { WorkContext } from '../../../src/work/registry.ts';

type ClockAndPool = Pick<WorkContext, 'pool' | 'clock'>;

export async function waitLibrarySweep(context: ClockAndPool, schedule: string) {
  const end = Date.now() + 120_000;
  do {
    const result = await context.pool.query<{ due: Date }>(
      'SELECT due_at AS due FROM library.maintenance_schedule WHERE schedule=$1 AND ticket IS NULL AND due_at>$2',
      [schedule, context.clock()],
    );
    if (result.rows.length) return result.rows[0]!.due;
    await Bun.sleep(30);
  } while (Date.now() < end);
  throw new Error(`Native Library maintenance did not settle ${schedule}`);
}

export async function runLibrarySweep(context: ClockAndPool, schedule: string) {
  await requestLibrarySweep(context, schedule);
  return waitLibrarySweep(context, schedule);
}
