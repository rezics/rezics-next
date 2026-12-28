import { expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Pool } from 'pg';
import { newId } from '../../src/route/route.ts';
import { readHttpPoolPolicy } from '../../src/database/pool-settings.ts';
import { planHttpListeners, readHttpBudgets } from '../../src/http/listeners.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createSemanticDriver, type SemanticOutcomeDriver } from '../semantic/outcome-driver.ts';
import { discoveryKey, discoveryStatement } from '../support/released-discovery.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { ListenerLeases } from './support/listener-leases.ts';
import { waitForBookView } from './support/product-restoration.ts';
import {
  seedSignedBookPopulation,
  seedLiveBookPopulation,
  verifySignedBookPublication,
} from './support/signed-book-population.ts';

const root = resolve(import.meta.dir, '../../../..');
const rates = (process.env.REZICS_CAPACITY_RATE ?? '').split(',').map(Number);
const arms =
  process.env.REZICS_CAPACITY_ARMS?.split(',') ??
  rates.map(() => (process.env.REZICS_CAPACITY_WRITES === '1' ? 'write' : 'mixed'));
const seconds = Number(process.env.REZICS_CAPACITY_SECONDS ?? 20);
const listeners = Number(process.env.REZICS_CAPACITY_LISTENERS ?? 1);
const placement = process.env.REZICS_CAPACITY_PLACEMENT ?? 'shared';
const sessions = Number(process.env.REZICS_CAPACITY_SESSIONS ?? 40);
const subjectQueues = process.env.REZICS_CAPACITY_SUBJECT_QUEUES;
const writers = Number(process.env.REZICS_CAPACITY_WRITERS ?? 100);
const workerSessions = Number(process.env.KERNEL_WORKER_POOL_SIZE ?? 10);
const relationSessions = Number(process.env.KERNEL_WORKER_RELATION_SESSIONS ?? 0);
const label = process.env.REZICS_CAPACITY_RUN;
const population = Number(process.env.REZICS_CAPACITY_POPULATION ?? 0);
const liveWidth = Number(process.env.REZICS_CAPACITY_LIVE_WIDTH ?? 0);
const preparationMs = population ? 4500000 : 720000;

// A disposable clone can compare writer collisions at constant reader cost.
// Retain all sixteen revisions and every increment, including during a switch.
// Only change the modulo after the preceding physical census and drain.
const routing = process.env.REZICS_CAPACITY_REPAIR_ORDER;
async function routeSubjectWrites(pool: Pool, width: 4 | 16) {
  if (width !== 4 && width !== 16) throw new RangeError('Invalid Subject writer width');
  const { rows } = await pool.query(
    "SELECT search.public_filter_repair_lanes('subjects-g1') AS subject, search.public_filter_repair_lanes('discovery-g1') AS discovery",
  );
  expect(rows).toEqual([{ subject: 16, discovery: 4 }]);
  await pool.query(`CREATE OR REPLACE FUNCTION search.advance_public_filter_repair_authority(target text, home integer) RETURNS void
    LANGUAGE sql AS $$
      INSERT INTO search.public_filter_repair_authority AS a(physical_target,lane,revision)
      VALUES (target,home%least(${width},search.public_filter_repair_lanes(target)),1)
      ON CONFLICT (physical_target,lane) DO UPDATE SET revision=a.revision+1
    $$`);
}

const costHost = new URL('./support/native-listener-host.mjs', import.meta.url);

async function readyListener(cli: Bun.Subprocess, out: string) {
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline && cli.exitCode === null) {
    const output = await Bun.file(out)
      .text()
      .catch(() => '');
    const origin = /^http:\/\/127\.0\.0\.1:\d+\/$/m.exec(output)?.[0];
    if (origin) return origin;
    await Bun.sleep(100);
  }
  throw new Error('No listener ready, exit ' + cli.exitCode);
}

async function listenerStage(prefix: string, ordinal: number) {
  const stage = await Bun.file(prefix + '.' + ordinal + '.stage')
    .text()
    .catch(() => '');
  return /^(starting|serving|draining|telemetry|sealing|sealed)(\/\d{1,12}){3}\/(ok|session|backends|decisions)$/.test(
    stage,
  )
    ? stage
    : 'unavailable';
}

async function stopListener(cli: Bun.Subprocess, costs?: { prefix: string; count: number; destination: string }) {
  const early = cli.exitCode !== null || cli.signalCode !== null;
  if (!early) cli.kill('SIGTERM');
  const timeout = setTimeout(() => cli.kill('SIGKILL'), 30000);
  try {
    const status = await cli.exited;
    if (!costs) return;
    if (early || status !== 0 || cli.signalCode !== null) {
      const stages = await Promise.all(
        Array.from({ length: costs.count }, (_, i) => listenerStage(costs.prefix, i + 1)),
      );
      const detail = JSON.stringify({ early, status, signal: cli.signalCode, stages });
      writeFileSync(costs.destination + '.failure', detail, { mode: 0o600 });
      throw new Error('Incomplete listener shutdown ' + detail);
    }
  } finally {
    clearTimeout(timeout);
  }
  const { combineCosts } = await import(costHost.href);
  await combineCosts(costs.prefix, costs.count, costs.destination);
}

// The rank oracle precedes publication. The same title has three different reasons for exclusion.
async function seed(driver: SemanticOutcomeDriver) {
  const subject = async (type: string, en: string, statements = {}) => {
    const response = await driver.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type, labels: { en }, statements },
      discoveryKey(),
    );
    if (response.status !== 201) throw new Error('Capacity seed returned HTTP ' + response.status);
    return (response.body.subject as { id: string }).id;
  };
  const tag = await subject('skos:Concept', 'Sea stories');
  const other = await subject('skos:Concept', 'Mountain stories');
  const text = '海風航誌';
  const book = (name: string, concept: string, words?: number) =>
    subject('schema:Book', name, {
      'schema:keywords': [discoveryStatement('schema:keywords', concept)],
      ...(words === undefined
        ? {}
        : {
            'schema:wordCount': [discoveryStatement('schema:wordCount', { amount: '+' + words, unit: '1' })],
          }),
    });
  const winners = [await book(text, tag, 100000), await book(text, tag, 100001)].sort();
  const detailIds = [
    ...winners,
    await book(text, other, 120000),
    await book(text, tag, 99999),
    await book(text, tag),
    await book('山中紀行', tag, 150000),
  ];
  for (let i = 0; i < 18; i++) detailIds.push(await book('港灣筆記 ' + (i + 1), other, 100000 + i));
  return {
    detailIds: detailIds.sort(),
    cases: [
      {
        text,
        tag,
        minimumWordCount: 100000,
        first: winners.slice(0, 1),
        second: winners.slice(1),
        detailEnglishTitle: text,
      },
    ],
  };
}

test.skipIf(!process.env.REZICS_CAPACITY_RATE)(
  'durable HTTP Book mix with both active publishers',
  async () => {
    if (
      (label !== undefined && !/^[a-z0-9]{1,24}$/.test(label)) ||
      !Number.isSafeInteger(population) ||
      !Number.isSafeInteger(liveWidth) ||
      liveWidth < 0 ||
      liveWidth > Math.min(6, writers, population) ||
      !Number.isSafeInteger(sessions) ||
      sessions < listeners ||
      sessions > 40 ||
      !Number.isSafeInteger(writers) ||
      writers < 1 ||
      writers > 400 ||
      population < 0 ||
      population > 10000 ||
      rates.length > 5 ||
      arms.length !== rates.length ||
      arms.some((arm) => !['read', 'detail', 'ranking', 'write', 'mixed'].includes(arm)) ||
      (process.env.REZICS_CAPACITY_WRITES === '1' && process.env.REZICS_CAPACITY_ARMS !== undefined) ||
      rates.some((rate) => !Number.isSafeInteger(rate) || rate < 1 || rate > 2500) ||
      !Number.isSafeInteger(seconds) ||
      seconds < 5 ||
      seconds > 120 ||
      ![1, 2, 4].includes(listeners)
    )
      throw new Error('Invalid capacity schedule');
    if (
      routing !== undefined &&
      (!['ABBA', 'BAAB'].includes(routing) ||
        rates.length !== 5 ||
        rates.slice(1).some((rate) => rate !== rates[1]) ||
        !['mixed', 'write'].includes(arms[1]!) ||
        arms.slice(1).some((arm) => arm !== arms[1]) ||
        process.env.REZICS_CAPACITY_WORKER !== '1' ||
        relationSessions !== 0)
    )
      throw new Error('The Subject routing diagnostic requires a warm-up and four matching observed arms');
    const endpoint = process.env.OPENSEARCH_URL;
    const poolPolicy = readHttpPoolPolicy(process.env.KERNEL_HTTP_POOL_POLICY, sessions, listeners);
    if (placement !== 'shared' && (placement !== 'subjects' || listeners !== 4 || poolPolicy !== 'shared'))
      throw new Error('Subject placement requires four workers with shared local pools');
    if (!endpoint || process.env.KERNEL_CHECK_DURABLE_DATABASE !== '1')
      throw new Error('Need durable Kernel check and native OpenSearch');
    const driver = await createSemanticDriver(undefined, {
      isolatedAuth: true,
      linkProjection: 'external',
      strictCleanup: true,
    });
    const { fixtures } = driver;
    const { runtime, pool } = fixtures;
    const scratch = mkdtempSync(join(root, '.temp/book-schedule-'));
    let cli: Bun.Subprocess | undefined;
    let trace: Parameters<typeof stopListener>[1];
    const seriesFailure: unknown[] = [];
    try {
      const supplied = Bun.file(join(import.meta.dir, 'issuer.k6.gz'));
      const installed = process.env.REZICS_CAPACITY_ISSUER ?? Bun.which('k6');
      const binary = (await supplied.exists())
        ? Bun.gunzipSync(await supplied.bytes())
        : installed
          ? await Bun.file(installed).bytes()
          : undefined;
      if (!binary) throw new Error('Supply the pinned Linux/amd64 k6 v1.6.1 issuer');
      if (
        createHash('sha256').update(binary).digest('hex') !==
        '0f56b231f3c335f656473a113c8229359eca646fddbcd521e3a0ccd60355fb1f'
      )
        throw new Error('Wrong k6 issuer');
      writeFileSync(join(scratch, 'k6'), binary, { mode: 0o700 });
      const {
        rows: [settings],
      } = await pool.query(
        `SELECT current_setting('fsync') AS fsync,current_setting('synchronous_commit') AS synchronous_commit,
          current_setting('full_page_writes') AS full_page_writes,current_setting('shared_buffers') AS shared_buffers,
          current_setting('max_wal_size') AS max_wal_size,current_setting('work_mem') AS work_mem`,
      );
      expect(settings).toEqual({
        fsync: 'on',
        synchronous_commit: 'on',
        full_page_writes: 'on',
        shared_buffers: process.env.KERNEL_CHECK_CAPACITY_BUFFERS === '1' ? '256MB' : '32MB',
        max_wal_size: process.env.REZICS_CAPACITY_MAX_WAL_SIZE ?? '256MB',
        work_mem: '8MB',
      });
      const compression = process.env.REZICS_CAPACITY_WAL_COMPRESSION;
      if (compression !== undefined) {
        const {
          rows: [wal],
        } = await pool.query(`SELECT current_setting('wal_compression') AS wal_compression,
          current_setting('server_version_num') AS engine_version, current_setting('block_size') AS block_size,
          current_setting('wal_segment_size') AS wal_segment_size,
          current_setting('wal_level') AS wal_level, current_setting('wal_buffers') AS wal_buffers,
          current_setting('checkpoint_timeout') AS checkpoint_timeout,
          current_setting('checkpoint_completion_target') AS checkpoint_completion_target`);
        expect(wal?.wal_compression).toBe(compression);
        Object.assign(settings!, wal);
      }
      await fixtures.openFeatures(['search', 'search_advanced']);
      const expected = await seed(driver);
      console.info('Capacity seed', expected.detailIds.length);
      const actors: Awaited<ReturnType<typeof fixtures.person>>[] = [];
      for (let first = 0; first < writers; first += 6) {
        actors.push(
          ...(await Promise.all(
            Array.from({ length: Math.min(6, writers - first) }, async (_, i) => {
              const actor = await fixtures.person('capacitywriter' + (first + i));
              await fixtures.grantAccount(actor, ['subject:create'], GLOBAL_CONTEXT);
              return actor;
            }),
          )),
        );
      }
      console.info('Capacity writers', actors.length);
      const started = performance.now();
      const background = { writers: actors, count: population, keyPrefix: 'background' };
      const extra = population && !liveWidth ? await seedSignedBookPopulation(driver, background) : undefined;
      if (extra) console.info('Capacity background originals', population, extra.writeMs, extra.analyzeMs);
      await fixtures.startIdentityWorker();
      const search = createOpenSearch(endpoint);
      await waitForBookView(runtime.databaseUrl, pool, search, runtime.searchPrefix, preparationMs);
      const out = join(scratch, 'listener.out');
      const profile = process.env.REZICS_CAPACITY_PROFILE === '1';
      const costs = process.env.REZICS_CAPACITY_COSTS === '1';
      if (costs && profile) throw new Error('Separate CPU profiling from request attribution');
      const output = join(root, '.temp', label ? 'book-capacity-' + label : 'book-capacity');
      mkdirSync(output, { recursive: true, mode: 0o700 });
      if (costs) {
        trace = { prefix: join(scratch, 'costs'), count: listeners, destination: join(output, 'visits.json') };
        rmSync(trace.destination, { force: true });
        rmSync(trace.destination + '.failure', { force: true });
      }
      let populationRegistration: unknown;
      async function confirmPopulation(
        load: Awaited<ReturnType<typeof seedSignedBookPopulation>> & {
          receipts?: { count: number; p95Ms: number; maxMs: number };
        },
        activeMs?: number,
      ) {
        const { ids, writeMs, analyzeMs, stats, receipts } = load;
        const { registration, proof } = await verifySignedBookPublication(pool, search, runtime.searchPrefix, ids);
        populationRegistration = registration;
        const rollout = {
          schedule: liveWidth ? 'live' : 'before-worker',
          width: liveWidth || 1,
          activeMs,
          readyMs: Math.round(performance.now() - started),
          writeMs,
          analyzeMs,
          receipts,
          confirmed: proof.confirmed,
        };
        console.info('Capacity indexed originals', JSON.stringify(rollout));
        writeFileSync(
          join(output, 'population.json'),
          JSON.stringify({ population, writeMs, analyzeMs, stats, proof, rollout }),
          { mode: 0o600 },
        );
      }
      if (extra) await confirmPopulation(extra);
      const profiles = join(output, 'profiles');
      if (profile) mkdirSync(profiles, { recursive: true, mode: 0o700 });
      const http = {
        KERNEL_HTTP_WORKERS: String(listeners),
        KERNEL_HTTP_PLACEMENT: placement,
        KERNEL_HTTP_PERMITS: process.env.REZICS_CAPACITY_HTTP_PERMITS ?? '32',
        KERNEL_HTTP_POOL_SIZE: String(sessions),
        KERNEL_HTTP_POOL_POLICY: poolPolicy,
        KERNEL_HTTP_BEARER_PERMITS: '4',
        KERNEL_HTTP_HEALTH_PERMITS: '4',
        KERNEL_HTTP_SUBJECT_WRITERS: process.env.REZICS_CAPACITY_SUBJECT_WRITERS,
        KERNEL_HTTP_SUBJECT_QUEUES: subjectQueues,
        KERNEL_NORMAL_QUEUE_LIMIT: subjectQueues === undefined ? '32' : undefined,
        KERNEL_HTTP_SEARCH_PERMITS: undefined,
      };
      const budgets = readHttpBudgets(http);
      const admission = planHttpListeners(http, {
        permits: budgets.httpPermits,
        connections: sessions,
        reserved: budgets.httpHealthPermits,
        bearer: budgets.httpBearerPermits,
        ...(subjectQueues === undefined && { normalQueue: 32 }),
      }).map(({ placement, limits, ingressBody, subjectTransfers }) => ({
        placement,
        ...limits,
        ingressSlots: ingressBody.permits + ingressBody.queue,
        ...(placement === 'entry' && { transfers: subjectTransfers ?? 32 }),
      }));
      cli = Bun.spawn(
        [
          process.execPath,
          ...(profile ? ['--cpu-prof', '--cpu-prof-dir=' + profiles] : []),
          costs ? costHost.pathname : 'src/server.ts',
        ],
        {
          cwd: resolve(import.meta.dir, '../..'),
          env: workerTestEnv({
            ...process.env,
            DATABASE_URL: runtime.databaseUrl,
            KERNEL_ROUTE_KEY: runtime.routeKey,
            KERNEL_SESSION_KEYS: runtime.sessionKeys,
            KERNEL_RECEIPT_KEYS: runtime.receiptKeys,
            AUTH_ISSUER: runtime.authIssuer,
            AUTH_AUDIENCE: runtime.authAudience,
            AUTH_JWKS_URL: runtime.authJwksUrl,
            KERNEL_SEARCH_PREFIX: runtime.searchPrefix,
            KERNEL_WRITE_RATE_SECRET: randomUUID(),
            KERNEL_HOSTNAME: '127.0.0.1',
            KERNEL_PORT: '0',
            ...http,
            KERNEL_POOL_ACQUIRE_TIMEOUT_MS: '200',
            ...(trace && { REZICS_CAPACITY_COST_FILE: trace.prefix }),
          }),
          stdin: 'ignore',
          stdout: Bun.file(out),
          stderr: Bun.file(join(scratch, 'listener.err')),
        },
      );
      const origin = await readyListener(cli, out);
      if (liveWidth) {
        // Time the live intake and all required recovery separately from the fixed offer.
        const activeMs = Math.round(performance.now() - started);
        const intake = await seedLiveBookPopulation(driver, origin, background, liveWidth);
        await waitForBookView(runtime.databaseUrl, pool, search, runtime.searchPrefix, preparationMs);
        await confirmPopulation(intake, activeMs);
      }
      const mod = new URL('../../../../scripts/performance/native-capacity.mjs', import.meta.url);
      const { nativeCapacity } = await import(mod.href);
      const failures: number[] = [];
      let reference: string | undefined;
      for (const [index, rate] of rates.entries()) {
        const repairLanes = routing && index > 0 ? (routing[index - 1] === 'A' ? 4 : 16) : undefined;
        if (repairLanes) await routeSubjectWrites(pool, repairLanes);
        // A series is one evolving population. Retain the original reader oracle and mint
        // disjoint command keys even if the same rate appears twice.
        for (const actor of actors) await fixtures.renewCredential(actor, Math.min((seconds + 100) * 1000, 240000));
        writeFileSync(
          join(scratch, 'actors.json'),
          JSON.stringify({ accounts: actors.map(({ accountId, bearer }) => ({ id: accountId, bearer })) }),
          { mode: 0o600 },
        );
        if (population && !populationRegistration) throw new Error('Missing verified population registration');
        const result = await nativeCapacity({
          populationRegistration,
          ...(routing && { repairTrial: { order: routing, index, width: repairLanes ?? null } }),
          arm: arms[index],
          root,
          output,
          scratch,
          pool,
          search,
          reference,
          run: (0x675a381ced87cc6fn + BigInt(index)).toString(16),
          origin,
          prefix: runtime.searchPrefix,
          expected,
          rate,
          seconds,
          listeners,
          sessions,
          httpPermits: budgets.httpPermits,
          admission,
          poolPolicy,
          workerSessions,
          relationSessions,
          pid: cli.pid,
          settings,
        });
        reference = result.reference;
        if (routing && !result.drained) throw new Error('Cannot switch routing with an unfinished physical census');
        if (!result.correct) failures.push(index);
      }
      expect(failures).toEqual([]);
    } catch (error) {
      seriesFailure.push(error);
      throw error;
    } finally {
      try {
        if (cli) await stopListener(cli, trace);
      } catch (error) {
        if (seriesFailure.length)
          throw new AggregateError([...seriesFailure, error], 'Capacity series and listener shutdown both failed');
        throw error;
      } finally {
        try {
          rmSync(scratch, { recursive: true, force: true });
        } finally {
          await driver.close();
        }
      }
    }
  },
  preparationMs + 330000 + Math.max(0, rates.length - 1) * 280000 + arms.filter((a) => a === 'write').length * 120000,
);

test.skipIf(Boolean(process.env.REZICS_CAPACITY_RATE))(
  'long attributed visits retain every anonymous lease or refuse the seal',
  () => {
    const leases = new ListenerLeases();
    const expected = [];
    for (let index = 0; index < 8192; index++) {
      const session = index % 17 === 0 ? 65537 : 2 * (index % 4) + 1;
      expected.push(session);
      expect(leases.add(session)).toBeUndefined();
      if ([255, 256, 5953, 8191].includes(index)) expect(JSON.stringify(leases)).toBe(JSON.stringify(expected));
    }
    expect(leases.add(3)).toBe('backends');
    expect(JSON.stringify(leases)).toBe(JSON.stringify(expected));
    for (const invalid of [undefined, -1, 0, 1.5, 0x100000000])
      expect(new ListenerLeases().add(invalid)).toBe('session');
  },
);

for (const [count, policy] of [
  [1, 'shared'],
  [2, 'separate'],
] as const)
  test.skipIf(Boolean(process.env.REZICS_CAPACITY_RATE) || (count > 1 && process.platform !== 'linux'))(
    'attributed listeners retain all ' + count + ' isolates and reject a truncated visit stream',
    async () => {
      const observer = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
      const opened = async () =>
        (
          await observer.query<{ n: number }>(`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname=current_database() AND backend_type='client backend' AND pid<>pg_backend_pid()
      `)
        ).rows[0]!.n;
      const scratch = mkdtempSync(join(root, '.temp/book-cost-'));
      const out = join(scratch, 'listener.out');
      const trace = { prefix: join(scratch, 'costs'), count, destination: join(scratch, 'visits.json') };
      let cli: Bun.Subprocess | undefined;
      try {
        const before = await opened();
        cli = Bun.spawn(
          [
            process.execPath,
            ...(count > 1 ? ['--preload', resolve(import.meta.dir, '../support/http-supervisor.ts')] : []),
            costHost.pathname,
          ],
          {
            cwd: resolve(import.meta.dir, '../..'),
            env: workerTestEnv({
              ...process.env,
              KERNEL_WRITE_RATE_SECRET: randomUUID(),
              KERNEL_HOSTNAME: '127.0.0.1',
              KERNEL_PORT: '0',
              KERNEL_HTTP_WORKERS: String(count),
              KERNEL_HTTP_PERMITS: '9',
              KERNEL_HTTP_BEARER_PERMITS: '4',
              KERNEL_HTTP_HEALTH_PERMITS: '3',
              KERNEL_HTTP_POOL_POLICY: policy,
              KERNEL_HTTP_POOL_SIZE: '9',
              REZICS_CAPACITY_COST_FILE: trace.prefix,
            }),
            stdout: Bun.file(out),
            stderr: 'inherit',
          },
        );
        const origin = await readyListener(cli, out);
        expect(await opened()).toBe(before + 9 + 3);
        const privateValue = randomUUID();
        const missing = newId(0x0042);
        const responses = await Promise.all([
          fetch(new URL('/health', origin)),
          fetch(new URL('/v1/subjects/' + missing, origin)),
          fetch(new URL('/v1/subjects', origin), {
            method: 'POST',
            headers: { ...discoveryKey(), 'Content-Type': 'application/json', Authorization: 'Bearer ' + privateValue },
            body: JSON.stringify({ type: 'schema:Book', labels: { en: privateValue }, statements: {} }),
          }),
        ]);
        for (const response of responses) await response.body?.cancel();
        await stopListener(cli, trace);
        expect(responses.map((response) => response.status)).toEqual([200, 404, 401]);
        expect(await opened()).toBe(before);
        const raw = await Bun.file(trace.destination).text();
        expect(raw).not.toContain(privateValue);
        expect(raw).not.toContain(missing);
        const report = JSON.parse(raw);
        expect(report.backend.opened).toBe(9);
        expect(report.listeners).toMatchObject(
          count === 2
            ? [
                { listener: 1, backend: { opened: 5 } },
                { listener: 2, backend: { opened: 4 } },
              ]
            : [{ listener: 1, backend: { opened: 9 } }],
        );
        expect(report.rows).toHaveLength(3);
        const visits = report.rows.map((row: unknown[]) =>
          Object.fromEntries(report.fields.map((field: string, i: number) => [field, row[i]])),
        );
        for (const listener of report.listeners)
          expect(visits.filter((row: { listener: number }) => row.listener === listener.listener)).toHaveLength(
            listener.rows,
          );
        expect(visits).toContainEqual(expect.objectContaining({ status: 200, grants: { 'reserved/entry': 1 } }));
        expect(visits).toContainEqual(
          expect.objectContaining({
            kind: 'birth',
            status: 401,
            grants: { 'bearer/entry': 1 },
            refusals: {},
            rejection: null,
            command: expect.objectContaining({ phases_ms: expect.any(Object) }),
          }),
        );
        const detail = visits.find((row: { kind: string }) => row.kind === 'detail');
        expect(detail.calls).toBeGreaterThan(0);
        expect(detail.grants['normal/entry']).toBeGreaterThan(0);
        expect(detail.data).toBeGreaterThan(0);
        expect(detail.backends.length).toBeGreaterThan(0);
        for (const session of detail.backends) {
          expect(session).toBeGreaterThan(0);
          expect(session).toBeLessThanOrEqual(9);
          expect(((session - 1) % count) + 1).toBe(detail.listener);
        }
        const { combineCosts } = await import(costHost.href);
        const partial = join(scratch, 'partial.json');
        // A complete seal never excuses an exit before the harness requested drain.
        await expect(stopListener(cli, { ...trace, destination: partial })).rejects.toThrow(
          /Incomplete listener shutdown .*"early":true.*"sealed\/\d+\/\d+\/\d+\/ok"/,
        );
        expect(await Bun.file(partial).exists()).toBe(false);
        const stopped = await Bun.file(partial + '.failure').json();
        expect(stopped).toMatchObject({ early: true, status: 0, signal: null });
        expect(stopped.stages).toHaveLength(count);
        writeFileSync(trace.prefix + '.' + detail.listener, '');
        await expect(combineCosts(trace.prefix, count, partial)).rejects.toThrow('Incomplete listener costs');
        expect(await Bun.file(partial).exists()).toBe(false);
        rmSync(trace.prefix + '.1.json');
        await expect(combineCosts(trace.prefix, count, partial)).rejects.toThrow();
        expect(await Bun.file(partial).exists()).toBe(false);
      } finally {
        if (cli && cli.exitCode === null) await stopListener(cli);
        await observer.end();
        rmSync(scratch, { recursive: true, force: true });
      }
    },
    130_000,
  );
