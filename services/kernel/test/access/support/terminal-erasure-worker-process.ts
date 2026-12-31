import { spyOn } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { Pool } from 'pg';
import * as pages from '../../../src/work/polling.ts';
import * as history from '../../../src/history/adapters/poll-work.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required for the terminal erasure worker');

const barrier = new Pool({ connectionString: databaseUrl, max: 2 });

async function admitted<T>(step: string, action: () => Promise<T>): Promise<T> {
  for (;;) {
    const entered = await barrier.query(
      `UPDATE access.terminal_erasure_test_barrier
       SET active=active+1,
           steps=jsonb_set(steps,ARRAY[$1::text],to_jsonb(COALESCE((steps->>$1)::integer,0)+1))
       WHERE singleton=true AND held=false RETURNING active`,
      [step],
    );
    if (entered.rowCount) break;
    await Bun.sleep(25);
  }
  try {
    return await action();
  } finally {
    await barrier.query(
      `UPDATE access.terminal_erasure_test_barrier
       SET active=active-1,
           steps=CASE WHEN (steps->>$1)::integer=1 THEN steps-$1::text
             ELSE jsonb_set(steps,ARRAY[$1::text],to_jsonb((steps->>$1)::integer-1)) END
       WHERE singleton=true`,
      [step],
    );
  }
}

const registerStep = DBOS.registerStep.bind(DBOS);
DBOS.registerStep = ((action: (...args: any[]) => any, configuration?: { name?: string; [key: string]: unknown }) => {
  const step = configuration?.name ?? action.name;
  const gated = (...args: any[]) => admitted(step, () => action(...args));
  return registerStep(gated, configuration as never);
}) as typeof DBOS.registerStep;

// Hold the complete native page, including the gap between a claim and its
// separate settlement transaction. Never wait inside a worker checkout.
const startPage = pages.startPageService;
const pollHistory = history.pollHistoryWork;
const consumers = new Set<string>();
spyOn(pages, 'startPageService').mockImplementation((pool, options, step) => {
  consumers.add(options.consumer);
  return startPage(pool, options, () => admitted('page.' + options.consumer, step));
});
spyOn(history, 'pollHistoryWork').mockImplementation((advance, failure) =>
  pollHistory(() => admitted('history.' + failure, advance), failure),
);

const { readWorkerConfig, startWorker } = await import('../../../src/worker.ts');
await startWorker(readWorkerConfig(process.env));
if (!consumers.has('account_agent')) throw new Error('Terminal erasure must gate the native account agent');
console.info('TERMINAL_ERASURE_WORKER_READY');
