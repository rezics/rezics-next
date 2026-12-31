import { expect, test } from 'bun:test';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { createPool } from '../../src/database/pool.ts';
import { installNativeHistory } from '../../src/composition/history.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { readWorkerConfig, startWorker } from '../../src/worker.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import { commerceWorkModule } from '../../src/commerce/work-module.ts';
import { KERNEL_WORK_MODULES } from '../support/default-work-modules.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { fixture } from './support/process.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const workerEnvironment = workerTestEnv();
const elapsedSeconds = (started: number) => Math.round(((performance.now() - started) / 1000) * 10_000) / 10_000;
const reportFixturePhases = (phases: Record<string, number>) =>
  process.stdout.write(`REZICS_KERNEL_FIXTURE_PHASES=${JSON.stringify(phases)}\n`);

test('only an explicitly funded native worker can place Subject on the relation executor', async () => {
  const env = {
    ...workerEnvironment,
    DATABASE_URL: databaseUrl,
    OPENSEARCH_URL: 'http://search.example.test',
    KERNEL_WORKER_POOL_SIZE: '18',
    KERNEL_WORKER_RELATION_SESSIONS: '10',
  };
  expect(readWorkerConfig(env).subjectPlacement).toBeUndefined();
  const active = { ...env, KERNEL_WORKER_SUBJECT_PLACEMENT: 'relations' };
  const config = readWorkerConfig(active);
  expect(config).toMatchObject({ poolSize: 18, relationSessions: 10, subjectPlacement: 'relations' });
  const key = 'KERNEL_WORKER_SUBJECT_PLACEMENT';
  for (const overrides of [
    { [key]: '' },
    { [key]: 'split' },
    { KERNEL_WORKER_POOL_SIZE: '17' },
    { KERNEL_WORKER_RELATION_SESSIONS: '7' },
    { OPENSEARCH_URL: '' },
  ])
    expect(() => readWorkerConfig({ ...active, ...overrides })).toThrow(key);
  // The runtime validates direct callers too, before touching either pool.
  await expect(startWorker({ ...config, relationSessions: 9 }, undefined, active)).rejects.toThrow(key);
  await expect(startWorker(config, undefined, active)).rejects.toThrow(key);
  expect(readWorkerConfig({ ...active, KERNEL_WORKER_MODE: 'drain-originals', OPENSEARCH_URL: '' })).toMatchObject({
    drainOriginals: true,
    poolSize: 18,
  });
});

test('projection sessions come out of the worker budget and cannot discard injected dependencies', async () => {
  const read = (size: string, reserved: string) =>
    readWorkerConfig({
      ...workerEnvironment,
      DATABASE_URL: databaseUrl,
      KERNEL_WORKER_POOL_SIZE: size,
      KERNEL_WORKER_RELATION_SESSIONS: reserved,
    });
  expect(read('3', '0').relationSessions).toBeUndefined();
  const configured = read('5', '2');
  expect(configured).toMatchObject({ poolSize: 5, relationSessions: 2 });
  for (const value of ['1', '-1', '2.5', '3', 'Infinity', '']) {
    expect(() => read('5', value)).toThrow('KERNEL_WORKER_RELATION_SESSIONS');
  }
  for (const relationSessions of [1, 3, NaN, 2.5])
    await expect(startWorker({ ...configured, relationSessions })).rejects.toThrow('KERNEL_WORKER_RELATION_SESSIONS');
  await expect(startWorker({ ...configured, clock: () => new Date() })).rejects.toThrow(
    'KERNEL_WORKER_RELATION_SESSIONS',
  );
  await expect(startWorker(configured, [])).rejects.toThrow('KERNEL_WORKER_RELATION_SESSIONS');
  await expect(
    startWorker({
      ...configured,
      kernelPool() {
        throw new Error('Unexpected pool construction');
      },
    }),
  ).rejects.toThrow('KERNEL_WORKER_RELATION_SESSIONS');
});

test('worker configuration names invalid variables without revealing values', () => {
  expect(KERNEL_WORK_MODULES.filter((module) => module === commerceWorkModule)).toHaveLength(1);
  expect(KERNEL_WORK_MODULES.map((module) => module.name)).toEqual([
    'accounts',
    'account_erasure',
    'achievement-erasure',
    'messaging-retention',
    'contribution_erasure',
    'check-in-erasure',
    'shared_history',
    'rating',
    'commerce',
    'economy',
    'economy-test-funding',
    'library',
    'geo',
    'community',
    'semantic',
    'search',
    'imports',
    'openings.evaluate',
    'content',
    'retention',
  ]);
  expect(Object.keys(WORK_QUEUES)).toEqual([
    'governance',
    'effects',
    'locator-effects',
    'media',
    'workflows',
    'delivery',
    'import',
    'maintenance',
    'moderation-assessment',
  ]);
  expect(readWorkerConfig({ ...workerEnvironment, DATABASE_URL: databaseUrl })).toMatchObject({
    databaseUrl,
    poolSize: 10,
  });
  expect(
    readWorkerConfig({
      ...workerEnvironment,
      DATABASE_URL: databaseUrl,
      NOMAD_JOB_NAME: 'kernel',
      NOMAD_ALLOC_INDEX: '3',
    }),
  ).toMatchObject({ executorId: 'kernel-3' });
  expect(
    readWorkerConfig({
      ...workerEnvironment,
      DATABASE_URL: databaseUrl,
      KERNEL_EXECUTOR_ID: 'dedicated',
      NOMAD_JOB_NAME: 'kernel',
      NOMAD_ALLOC_INDEX: '3',
      KERNEL_WORKER_POOL_SIZE: '3',
    }),
  ).toMatchObject({ executorId: 'dedicated', poolSize: 3 });
  for (const [variable, value] of [
    ['DATABASE_URL', undefined],
    ['DATABASE_URL', 'https://secret.invalid'],
    ['KERNEL_EXECUTOR_ID', ''],
    ['NOMAD_JOB_NAME', ''],
    ['NOMAD_ALLOC_INDEX', 'private-invalid-index'],
    ['KERNEL_WORKER_POOL_SIZE', '0'],
    ['KERNEL_WORKER_POOL_SIZE', '1'],
    ['KERNEL_WORKER_POOL_SIZE', '2'],
    ['KERNEL_WORKER_POOL_SIZE', '101'],
    ['KERNEL_WORKER_POOL_SIZE', '2.5'],
  ] as const) {
    let error: unknown;
    try {
      readWorkerConfig({ ...workerEnvironment, DATABASE_URL: databaseUrl, [variable]: value });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain(variable);
    if (value) expect((error as Error).message).not.toContain(value);
  }
  expect(() => readWorkerConfig({ ...workerEnvironment, DATABASE_URL: databaseUrl, NOMAD_JOB_NAME: 'kernel' })).toThrow(
    'NOMAD_ALLOC_INDEX',
  );
});

const valid: Record<string, string> = {
  ...workerEnvironment,
  DATABASE_URL: databaseUrl,
  STRIPE_SECRET_KEY: 'sk_test_worker_configuration_secret',
  STRIPE_MANAGED_PAYMENTS: 'false',
  CHECKOUT_SUCCESS_URL: 'https://web.example.test/success',
  CHECKOUT_CANCEL_URL: 'https://web.example.test/cancel',
  // The check's one analysis database; without it each child re-describes every statement against the file's own.
  ...(process.env.REYLO_CONFIG ? { REYLO_CONFIG: process.env.REYLO_CONFIG } : {}),
};

test("worker configuration children read Reylo analyses from the check's analysis database", async () => {
  const reyloConfig = process.env.REYLO_CONFIG;
  if (!reyloConfig) return;
  const child = Bun.spawn([process.execPath, '-e', 'console.log(process.env.REYLO_CONFIG ?? "")'], {
    env: { ...valid },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [exitCode, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()]);
  expect(exitCode).toBe(0);
  expect(stdout.trim()).toBe(reyloConfig);
});

test('a worker missing or rejecting commerce configuration names the variable and hides secret values', async () => {
  const cases = [
    ['STRIPE_SECRET_KEY', undefined, 'STRIPE_SECRET_KEY'],
    ['STRIPE_SECRET_KEY', 'sk_test_do_not_print_secret!', 'STRIPE_SECRET_KEY'],
    ['STRIPE_MANAGED_PAYMENTS', undefined, 'STRIPE_MANAGED_PAYMENTS'],
    ['STRIPE_MANAGED_PAYMENTS', 'sometimes', 'STRIPE_MANAGED_PAYMENTS'],
    ['CHECKOUT_SUCCESS_URL', undefined, 'CHECKOUT_SUCCESS_URL'],
    ['CHECKOUT_SUCCESS_URL', 'http://web.example.test/success', 'CHECKOUT_SUCCESS_URL'],
    ['CHECKOUT_CANCEL_URL', undefined, 'CHECKOUT_CANCEL_URL'],
    ['CHECKOUT_CANCEL_URL', 'javascript:secret-value', 'CHECKOUT_CANCEL_URL'],
    ['STRIPE_API_HOST', 'ftp://secret-host.invalid', 'STRIPE_API_HOST'],
  ] as const;
  const program = `
    import { ConfigError } from './src/commerce/config.ts';
    import { readWorkerConfig, startWorker } from './src/worker.ts';
    import { createDiscoveryProducerEntry } from './src/composition/discovery.ts';
    import { createKernelRuntimeDefaults } from './src/composition/runtime-defaults.ts';
    import { createKernelWorkModules } from './src/composition/work-modules.ts';
    import { composeSemanticIdentityParticipants } from './src/composition/semantic.ts';
    const KERNEL_WORK_MODULES = createKernelWorkModules(
      createDiscoveryProducerEntry,
      createKernelRuntimeDefaults,
      composeSemanticIdentityParticipants,
    );

    const env = { ...process.env };
    const { variable, value } = JSON.parse(process.env.WORKER_CONFIG_CASE);
    if (value === undefined) delete env[variable];
    else env[variable] = value;
    try {
      const worker = await startWorker(readWorkerConfig(env), KERNEL_WORK_MODULES, env);
      await worker.stop();
      console.log('Worker ready');
    } catch (error) {
      console.error(error instanceof ConfigError ? error.message : 'Worker startup failed');
      process.exitCode = 1;
    }
  `;
  for (const [variable, value, expected] of cases) {
    const env: Record<string, string> = { ...valid };
    env.WORKER_CONFIG_CASE = JSON.stringify({ variable, ...(value === undefined ? {} : { value }) });
    const child = Bun.spawn([process.execPath, '-e', program], {
      env,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const timeout = setTimeout(() => child.kill('SIGKILL'), 30_000);
    const [exitCode, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    clearTimeout(timeout);
    const output = `${stdout}${stderr}`;
    expect(exitCode, `${variable}: ${output}`).not.toBe(0);
    expect(output, variable).toContain(expected);
    expect(output).not.toContain('do_not_print_secret');
    expect(output).not.toContain('secret-value');
    expect(output).not.toContain('secret-host.invalid');
  }
}, 300_000);

test('API enqueue before startup survives, duplicate IDs execute once, and SIGTERM drains in-flight work', async () => {
  const client = await createWorkClient(databaseUrl);
  const workflowID = crypto.randomUUID();
  const options = { workflowID, workflowName: 'fixture.work', queueName: 'workflows' };
  let runtime: ReturnType<typeof fixture> | undefined;
  try {
    const handle = await client.enqueue(options, workflowID);
    await client.enqueue(options, workflowID);
    expect((await handle.getStatus())?.status).toBe('ENQUEUED');
    const workerBootStarted = performance.now();
    runtime = fixture('worker');
    await runtime.until('worker-ready');
    reportFixturePhases({ workerBoot: elapsedSeconds(workerBootStarted) });
    await runtime.until(`started:${workflowID}`);
    const workerDrainStarted = performance.now();
    runtime.child.kill('SIGTERM');
    const output = await runtime.finish();
    reportFixturePhases({ workerDrain: elapsedSeconds(workerDrainStarted) });
    expect(output.match(/started:/g)).toHaveLength(1);
    expect(output).toContain(`finished:${workflowID}`);
    expect(await handle.getResult()).toBe(workflowID);
    expect((await handle.getStatus())?.status).toBe('SUCCESS');
  } finally {
    runtime?.child.kill();
    await client.close();
    await client.close();
  }
}, 30_000);

test.each([0, 2])(
  'stop is idempotent and the entrypoint drains SIGINT with %i relation sessions',
  async (relations) => {
    // Bring up the same active definition that Discovery reads at startup.
    installNativeHistory();
    const seed = createPool(databaseUrl);
    try {
      expect(await bootstrapRelease(seed, bundledRelease)).toBe(bundledDigest);
    } finally {
      await seed.end();
    }
    // These hosts have independent runtimes. Start both cold imports together within the original deadline;
    // each still proves its own readiness and full settlement before this test returns.
    const runtime = fixture('stop');
    const stopped = runtime.finish();
    const direct = Bun.spawn([process.execPath, `${import.meta.dir}/../../src/worker.ts`], {
      env: {
        ...process.env,
        ...workerEnvironment,
        KERNEL_WORKER_POOL_SIZE: String(3 + relations),
        KERNEL_WORKER_RELATION_SESSIONS: String(relations),
        STRIPE_SECRET_KEY: 'sk_test_worker_entrypoint',
        STRIPE_MANAGED_PAYMENTS: 'false',
        CHECKOUT_SUCCESS_URL: 'https://web.example.test/success',
        CHECKOUT_CANCEL_URL: 'https://web.example.test/cancel',
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const errors = (async () => {
      let output = '';
      for await (const chunk of direct.stderr) {
        const text = new TextDecoder().decode(chunk);
        output += text;
        process.stderr.write(text);
      }
      return output;
    })();
    try {
      const reader = direct.stdout.getReader();
      let output = '';
      while (!output.includes('Worker ready')) {
        const next = await reader.read();
        if (next.done) break;
        output += new TextDecoder().decode(next.value);
      }
      expect(output).toContain('Worker ready');
      expect(await stopped).toContain('stop-ok');
      direct.kill('SIGINT');
      expect(await direct.exited).toBe(0);
      const phases = (await errors)
        .split('\n')
        .filter((line) => line.startsWith('worker: startup '))
        .map((line) => JSON.parse(line.slice('worker: startup '.length)) as { phase: string; state: string });
      expect(phases.filter(({ state }) => state === 'failed')).toEqual([]);
      const semantic = phases.filter(({ state, phase }) => state === 'ready' && phase.startsWith('service.semantic.'));
      // Subject repair, three scheduled maintenance pages, review/relations,
      // optional separate relations and the canonical source drain in reverse.
      const serviceCount = relations ? 7 : 6;
      expect(semantic.map(({ phase }) => phase)).toEqual(
        Array.from({ length: serviceCount }, (_, index) => `service.semantic.${serviceCount - index - 1}.stop`),
      );
      expect(
        phases
          .filter(({ state, phase }) => state === 'ready' && phase.startsWith('shutdown.'))
          .map(({ phase }) => phase),
      ).toEqual(['shutdown.relays', 'shutdown.work', 'shutdown.client', 'shutdown.content', 'shutdown.pool']);
    } finally {
      runtime.child.kill('SIGKILL');
      direct.kill('SIGKILL');
      await runtime.child.exited;
      await stopped.catch(() => {});
      await direct.exited;
      await errors;
    }
  },
  30_000,
);
