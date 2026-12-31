import { expect, test } from 'bun:test';
import { workerTestEnv } from '../support/worker-env.ts';

test('work services start after launch and stop before shutdown, in reverse order', async () => {
  const program = `
    import assert from 'node:assert/strict';
    import { DBOS } from '@dbos-inc/dbos-sdk';
    import pg from 'pg';
    import { createWorkClient } from './src/work/client.ts';
    import { composeWork } from './src/composition/work.ts';

    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const client = await createWorkClient(process.env.DATABASE_URL, pool);
    const events = [];
    let context;
    const modules = ['first', 'second'].map((name) => ({
      name,
      register(registration) {
        context = registration;
        registration.addService(async () => {
          events.push(name + ' started ' + DBOS.isInitialized());
          return { async stop() { events.push(name + ' stopped ' + DBOS.isInitialized()); } };
        });
      },
    }));
    const work = await composeWork(modules, { databaseUrl: process.env.DATABASE_URL, pool, client });
    assert.deepEqual(events, []);
    assert.throws(() => context.addService(() => ({ async stop() {} })), /after composition/);
    await work.launch();
    assert.deepEqual(events, ['first started true', 'second started true']);
    await work.shutdown();
    assert.deepEqual(events, ['first started true', 'second started true', 'second stopped true', 'first stopped true']);
    await client.close();
    await pool.end();
    console.log('services-ok');
  `;
  const child = Bun.spawn([process.execPath, '-e', program], {
    cwd: new URL('../..', import.meta.url).pathname,
    env: process.env,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [exitCode, output, errors] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(exitCode, errors).toBe(0);
  expect(output).toContain('services-ok');
}, 30_000);

test('a native page and accepted step drain, a pending original recovers, and new queue admission waits', async () => {
  const prefix = crypto.randomUUID();
  for (const phase of ['drain', 'recover']) {
    const child = Bun.spawn([process.execPath, `${import.meta.dir}/support/service-drain.ts`, phase, prefix], {
      env: { ...process.env, ...workerTestEnv() },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    try {
      const [status, output, errors] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      expect(status, output + errors).toBe(0);
      expect(output).toContain('Work service ' + phase + ' verified');
    } finally {
      child.kill();
    }
  }
}, 60_000);
