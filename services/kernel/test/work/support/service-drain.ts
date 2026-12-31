// Separate SDK processes force recovery of the original pending step.
import assert from 'node:assert/strict';
import { DBOS } from '@dbos-inc/dbos-sdk';
import pg from 'pg';
import { createWorkClient } from '../../../src/work/client.ts';
import { startPageService, type WorkModule } from '../../../src/work/registry.ts';
import { readWorkerConfig, startWorker } from '../../../src/worker.ts';

const [phase, prefix] = process.argv.slice(2);
assert(phase === 'drain' || phase === 'recover');
assert(prefix && /^[0-9a-f-]{36}$/.test(prefix));
const databaseUrl = process.env.DATABASE_URL!;
const pool = new pg.Pool({ connectionString: databaseUrl });
const client = await createWorkClient(databaseUrl, pool);
const short = prefix + ':short';
const interrupted = prefix + ':interrupted';
const observed = prefix + ':observed';
const queued = prefix + ':queued';
const ids = [short, interrupted, observed, queued];
const table = 'public.drain_' + prefix.replaceAll('-', '');
const entered = new Set<string>();
const ready = Promise.withResolvers<void>();
const sealed = Promise.withResolvers<void>();
let released = false;
let observerFinished = false;
const enqueue = (id: string) =>
  client.enqueue({ workflowID: id, workflowName: 'fixture.drain', queueName: 'maintenance' }, id);

const module: WorkModule = {
  name: 'drain-fixture',
  register(context) {
    const run = DBOS.registerStep(
      async (id: string) => {
        assert.equal(DBOS.workflowID, id);
        if (phase === 'drain') {
          entered.add(id);
          await sealed.promise;
        }
        // Recovery can start before the worker offers its service.
        await ready.promise;
        assert(!released);
        if (id === interrupted && phase === 'drain') await new Promise<void>(() => {});
        await context.pool.query('INSERT INTO ' + table + ' VALUES ($1)', [id]);
      },
      { name: 'fixture.drain.step' },
    );
    DBOS.registerWorkflow(async (id: string) => run(id), { name: 'fixture.drain' });
    context.addService(() => {
      ready.resolve();
      return {
        async stopAdmission() {
          if (phase === 'drain') {
            await enqueue(queued);
            sealed.resolve();
          }
        },
        async stop() {
          released = true;
        },
      };
    });
    if (phase === 'drain')
      context.addService(() =>
        startPageService(context.pool, { consumer: 'drain_observer', activeMs: 60_000, idleMs: 25 }, async () => {
          if (!entered.has(short) || !entered.has(interrupted)) return false;
          // The two busy maintenance slots leave this original queued. The native
          // page must finish its bounded wait before the worker releases services.
          await enqueue(observed);
          observerFinished = (await DBOS.getResult(observed, { timeoutSeconds: 1 })) === null;
          return true;
        }),
      );
  },
};

if (phase === 'drain') await pool.query('CREATE TABLE ' + table + ' (id text PRIMARY KEY)');
const worker = await startWorker({ ...readWorkerConfig(process.env), executorId: prefix, effectsRelay: false }, [
  module,
]);
try {
  if (phase === 'drain') {
    await Promise.all([enqueue(short), enqueue(interrupted)]);
    const deadline = Date.now() + 15_000;
    while ((await client.getWorkflow(observed))?.status !== 'ENQUEUED') {
      assert(Date.now() < deadline, 'Native observer has no queued original');
      await Bun.sleep(25);
    }
    const started = performance.now();
    process.kill(process.pid, 'SIGTERM');
    await sealed.promise;
    await worker.stop();
    assert(performance.now() - started < 20_000);
    assert(observerFinished && released);
    assert.equal((await client.getWorkflow(observed))?.status, 'ENQUEUED');
    assert.equal((await client.getWorkflow(short))?.status, 'SUCCESS');
    assert.equal((await client.getWorkflow(interrupted))?.status, 'PENDING');
    assert.equal((await client.getWorkflow(queued))?.status, 'ENQUEUED');
    assert.equal((await client.listWorkflowSteps(interrupted))?.length, 0);
  } else {
    const limit = Date.now() + 15_000;
    for (const id of ids) {
      while ((await client.getWorkflow(id))?.status !== 'SUCCESS') {
        assert(Date.now() < limit, 'Original work has not recovered');
        await Bun.sleep(25);
      }
      const steps = await client.listWorkflowSteps(id);
      assert.deepEqual(
        steps?.map((entry) => [entry.functionID, entry.name, entry.error]),
        [[0, 'fixture.drain.step', null]],
      );
    }
    assert.deepEqual(
      (await pool.query('SELECT id FROM ' + table + ' ORDER BY id')).rows.map((row) => row.id),
      [...ids].sort(),
    );
    await pool.query('DROP TABLE ' + table);
  }
  console.log('Work service ' + phase + ' verified');
} finally {
  await worker.stop();
  await client.close();
  await pool.end();
}
