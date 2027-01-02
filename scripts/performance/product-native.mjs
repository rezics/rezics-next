// The mounted Kernel fixture owns the isolated population. Keep all credentials in memory.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { parentPort, Worker, workerData } from 'node:worker_threads';
import { cut } from './mixed-create-receipts.mjs';
import { prepareBlock, productCommandKey, readAcrossPublication } from './product-journeys.mjs';
import { audit } from './product-publication.mjs';
import * as consumers from '../../services/kernel/src/search/consumer-name.ts';

// Sample in the listener process. A blocked loop can miss entire waits, so report
// the largest observation gap and the independent client's elapsed time as well.
function listenerTimes() {
  // Linux reports running and runnable (waiting for a CPU) time separately.
  // Read synchronously on this thread. A disabled scheduler clock can return zero wait.
  if (process.platform !== 'linux') return;
  try {
    const [run, wait] = readFileSync('/proc/thread-self/schedstat', 'utf8').trim().split(/\s+/).map(Number);
    if (Number.isSafeInteger(run) && run > 0 && Number.isSafeInteger(wait) && wait >= 0) return { run, wait };
  } catch {
    // A restricted procfs must leave the measurement missing.
  }
}

function sampleListener(load) {
  const counts = new Map();
  const initial = listenerTimes();
  const cpu = process.cpuUsage();
  const started = performance.now();
  let previous = started;
  let maxGapMs = 0;
  let samples = 0;
  const sample = () => {
    const now = performance.now();
    maxGapMs = Math.max(maxGapMs, now - previous);
    previous = now;
    samples++;
    for (const [name, value] of Object.entries(load())) {
      const stats = counts.get(name) ?? { sum: 0, peak: 0, positive: 0 };
      stats.sum += value;
      stats.peak = Math.max(stats.peak, value);
      if (value > 0) stats.positive++;
      counts.set(name, stats);
    }
  };
  sample();
  const timer = setInterval(sample, 10);
  return {
    cancel: () => clearInterval(timer),
    finish(clientMs) {
      clearInterval(timer);
      sample();
      const readings = Object.fromEntries(
        [...counts].map(([name, { sum, peak, positive }]) => [name, { mean: sum / samples, peak, positive }]),
      );
      const used = process.cpuUsage(cpu);
      const final = listenerTimes();
      const sched =
        initial && final && final.run >= initial.run && final.wait >= initial.wait
          ? { cpuMs: (final.run - initial.run) / 1e6, runnableMs: (final.wait - initial.wait) / 1e6 }
          : null;
      return {
        clientMs,
        observedMs: previous - started,
        processCpuMs: (used.user + used.system) / 1000,
        sched,
        maxGapMs,
        samples,
        readings,
      };
    },
  };
}

// Aggregate on the host. Stack frames, paths, code and function names stay private.
function sampleOwners({ stackTraces }) {
  const owners = new Map();
  const callers = new Map();
  const add = (counts, key) => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const { frames } of stackTraces.traces) {
    let owner, caller;
    for (const { sourceURL } of frames) {
      if (!sourceURL) continue;
      const module =
        /\/services\/kernel\/src\/(access|command|content|database|http|presentation|search|semantic|rating|route|request|account|community|composition)\//.exec(
          sourceURL,
        )?.[1];
      if (module) caller ??= module;
      if (!owner) {
        if (module) owner = module;
        else if (/\/node_modules\/(?:pg|pg-pool|pg-protocol|pg-types|postgres-array)\//.test(sourceURL)) owner = 'pg';
        else if (/\/node_modules\/(?:elysia|@sinclair|typebox)\//.test(sourceURL)) owner = 'httpLibrary';
        else if (sourceURL.includes('/node_modules/')) owner = 'otherDependency';
        else if (sourceURL.startsWith('node:') || sourceURL.startsWith('bun:')) owner = 'runtime';
        else if (sourceURL.includes('/packages/')) owner = 'package';
        else owner = 'other';
      }
      if (caller) break;
    }
    add(owners, owner ?? 'unknown');
    add(callers, caller ?? 'unknown');
  }
  return {
    samples: stackTraces.traces.length,
    owners: Object.fromEntries(owners),
    callers: Object.fromEntries(callers),
  };
}

// Keep the client's clock independent. Mark only the foreground replay, excluding
// reference preparation and the subsequent publication audit.
export async function nativeProductBlock(databaseUrl, prefix, origin, fixture, rate, load, reads) {
  const profile = process.env.REZICS_PRODUCT_PROFILE === '1' ? (await import('bun:jsc')).profile : undefined;
  if (profile && reads) throw new Error('Observe CPU stacks and SQL intervals in separate blocks');
  let stop, report;
  const client = new Worker(new URL(import.meta.url), {
    workerData: { kind: 'product-client', databaseUrl, prefix, origin, fixture, rate },
  });
  let sampler;
  try {
    return await new Promise((resolve, reject) => {
      client.on('message', (message) => {
        if (message.phase === 'start') {
          reads?.start();
          if (profile)
            report = profile(
              () =>
                new Promise((resolve) => {
                  stop = resolve;
                }),
              1000,
            ).then(sampleOwners);
          sampler = sampleListener(load);
        } else if (message.phase === 'finish') {
          console.info('Product listener', JSON.stringify({ rate, ...sampler.finish(message.elapsedMs) }));
          stop?.();
          if (reads) console.info('Product reads', JSON.stringify({ rate, ...reads.finish() }));
          sampler = undefined;
        } else resolve(message);
      });
      client.once('error', reject);
      client.once('exit', () => reject(new Error('Product client exited without a score')));
    });
  } finally {
    sampler?.cancel();
    stop?.();
    await client.terminate();
    if (report) console.info('Product samples', JSON.stringify({ rate, ...(await report) }));
  }
}

if (parentPort && workerData?.kind === 'product-client') {
  const { Pool } = createRequire(new URL('../../services/kernel/package.json', import.meta.url))('pg');
  const { databaseUrl, prefix, origin, fixture, rate } = workerData;
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const score = await measure(pool, prefix, origin, fixture, rate).finally(() => pool.end());
  parentPort.postMessage(score);
}

async function measure(pool, prefix, origin, fixture, rate) {
  const block = await prepareBlock(origin, fixture, rate);
  const before = await readCut(pool, fixture.blockId);
  let report;
  const window = await readAcrossPublication(block.openBook, async () => {
    parentPort.postMessage({ phase: 'start' });
    const started = performance.now();
    report = await block.run();
    parentPort.postMessage({ phase: 'finish', elapsedMs: performance.now() - started });
    // Keep the foreground measurements even if the separate database or Search probes fail.
    const failures = report.rows.flatMap(({ name, error, dispatchedMs, unissued }, index) =>
      error || dispatchedMs === null ? [{ index, name, error: error ?? 'unissued', unissued }] : [],
    );
    console.info(
      'Product arrivals',
      JSON.stringify({
        rate,
        required: report.required,
        incomplete: report.incomplete,
        ordered: report.ordered,
        complete: report.complete,
        occupancy: report.occupancy,
        milestones: report.milestones,
        scopes: report.wikiViews,
        failures,
        wikiFailures: report.wikiVisits.filter(({ index }) => report.rows[index].error).slice(0, 3),
      }),
    );
    // One observation before the 15 s deadline. Never retry a foreground request or missing hit.
    if (report.bookWrite) await Bun.sleep(Math.max(0, report.bookWrite.startedAtMs + 8000 - Date.now()));
    const db = await pool.connect();
    try {
      return await audit(db, before, report, {
        origin,
        prefix,
        consumers,
        key: productCommandKey(fixture.blockId, 'create', 0),
        actorId: fixture.accounts[0].id,
      });
    } finally {
      db.release(true);
    }
  });
  console.info('Product publication', JSON.stringify(window));
  return {
    scheduleComplete: report.ordered && !report.incomplete.length,
    issued: report.rows.filter((row) => row.dispatchedMs !== null).length,
    correct: report.rows.filter((row) => row.completedMs !== null && row.error === undefined).length,
    timely: Object.values(report.complete).reduce((count, lane) => count + lane.timely, 0),
    published: window.publication.complete,
    continued: window.searchWindow.complete,
  };
}

async function readCut(pool, capture) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const before = await cut(db, capture);
    await db.query('COMMIT');
    return before;
  } finally {
    db.release(true);
  }
}
