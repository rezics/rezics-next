// Diagnostic entry for the single-listener capacity experiment. No SQL, headers,
// identities, keys or bodies leave this process. The acceptance run uses server.ts.
import { AsyncLocalStorage } from 'node:async_hooks';
import { writeFileSync } from 'node:fs';
import { Admission } from '../../services/kernel/src/http/admission.ts';
import { commandTimingSnapshot, withCommandTiming } from '../../services/kernel/src/command/timing.ts';
import { readConfig, startServer } from '../../services/kernel/src/server.ts';
import { startKernelTelemetry } from '../../services/kernel/src/telemetry.ts';
import { QueryIntervals } from '../../services/kernel/test/performance/support/product-reads.ts';

const path = process.env.REZICS_CAPACITY_COST_FILE;
if (!path || process.env.KERNEL_HTTP_WORKERS !== '1') throw new Error('Expected an isolated single listener');
const visits = new AsyncLocalStorage();
const records = [];
const leases = new WeakMap();
const sessions = new WeakMap();
const backend = { opened: 0, closed: 0 };

// Categorical events only. A collapsed seat may have no events. Keep the
// sequence so a recovered attempt cannot be mistaken for a terminal refusal.
function observeDiscoveryServing({ stage, result, rankRole }) {
  const row = visits.getStore();
  if (!row) return;
  const event = [stage, rankRole, result].filter(Boolean).join('/');
  (row.decisions ??= []).push(event);
}

function rankVisit(request) {
  switch (request.headers.get('X-Diagnostic-Step')) {
    case 'first':
      return 'first';
    case 'next':
      return 'next';
    case 'probe':
      return 'probe';
    default:
      return 'rank';
  }
}

function attach(pool) {
  pool.on('remove', () => backend.closed++);
  pool.on('acquire', (client) => {
    const row = visits.getStore();
    if (row) {
      leases.set(client, { row, start: performance.now() });
      // Only listener-local ordinals. Do not retain backend or actor identities.
      if (row.kind === 'birth') (row.backends ??= []).push(sessions.get(client));
    }
  });
  pool.on('release', (_error, client) => {
    const lease = leases.get(client);
    if (!lease) return;
    leases.delete(client);
    lease.row.data += performance.now() - lease.start;
  });
  pool.on('connect', (client) => {
    sessions.set(client, ++backend.opened);
    const query = client.query;
    client.query = function (...args) {
      const row = visits.getStore();
      if (!row) return Reflect.apply(query, this, args);
      const end = row.intervals.begin(performance.now());
      const settle = (error) => {
        end(performance.now());
        if (error?.code === '40001') row.retries++;
        if (error?.code === '40P01') row.deadlocks++;
      };
      try {
        const callback = args.at(-1);
        if (typeof callback === 'function') {
          args[args.length - 1] = function (...result) {
            settle(result[0]);
            return Reflect.apply(callback, this, result);
          };
          return Reflect.apply(query, this, args);
        }
        const pending = Reflect.apply(query, this, args);
        if (typeof pending?.then === 'function') pending.then(() => settle(), settle);
        else settle();
        return pending;
      } catch (error) {
        settle(error);
        throw error;
      }
    };
  });
  return (request, handle) => {
    const route = new URL(request.url).pathname;
    const kind =
      route === '/v1/subjects:search'
        ? rankVisit(request)
        : route === '/v1/subjects' && request.method === 'POST'
          ? 'birth'
          : route.startsWith('/v1/subjects/')
            ? request.headers.has('X-Rezics-Book-Detail-Admission')
              ? 'linked'
              : 'detail'
            : 'other';
    const row = {
      kind,
      at: Date.now(),
      normal: 0,
      bearer: 0,
      queued: 0,
      data: 0,
      retries: 0,
      deadlocks: 0,
      status: 0,
      intervals: new QueryIntervals(),
    };
    return visits.run(row, async () => {
      const start = performance.now();
      try {
        const response =
          kind === 'birth'
            ? await withCommandTiming(async () => {
                try {
                  return await handle();
                } finally {
                  row.command = commandTimingSnapshot();
                }
              })
            : await handle();
        row.status = response.status;
        return response;
      } finally {
        const end = performance.now();
        row.intervals.close(end);
        row.elapsed = end - start;
        records.push(row);
      }
    });
  };
}

// Measure held intervals including yield and re-entry. Only one leader owns shared work.
const acquire = Admission.prototype.acquire;
Admission.prototype.acquire = function (lane, ...args) {
  const row = visits.getStore();
  if (!row || lane === 'reserved') return acquire.call(this, lane, ...args);
  const start = performance.now();
  return acquire.call(this, lane, ...args).then(
    (release) => {
      const held = performance.now();
      row.queued += held - start;
      let active = true;
      return () => {
        if (active) row[lane] += performance.now() - held;
        active = false;
        release();
      };
    },
    (error) => {
      row.queued += performance.now() - start;
      throw error;
    },
  );
};

const shutdown = Promise.withResolvers();
process.once('SIGTERM', () => shutdown.resolve());
process.once('SIGINT', () => shutdown.resolve());
const stop = await startKernelTelemetry();
try {
  const server = startServer({ ...readConfig(process.env), observeHttp: attach, observeDiscoveryServing });
  try {
    await server;
    console.info(server.url.href);
    await shutdown.promise;
  } finally {
    await server.stop();
    const ms = (v) => Math.round(v * 1000) / 1000;
    const rows = records.map(
      ({
        intervals: i,
        at,
        kind,
        status,
        retries,
        deadlocks,
        normal,
        bearer,
        data,
        queued,
        elapsed,
        decisions,
        command,
        backends,
      }) => [
        at,
        kind,
        status,
        retries,
        deadlocks,
        ms(normal),
        ms(bearer),
        ms(data),
        ms(queued),
        ms(elapsed),
        i.count,
        i.outstanding,
        ms(i.busy),
        ms(i.sum),
        decisions,
        command,
        backends,
      ],
    );
    writeFileSync(
      path,
      JSON.stringify({
        backend,
        fields: [
          'at',
          'kind',
          'status',
          'retries',
          'deadlocks',
          'normal',
          'bearer',
          'data',
          'queued',
          'elapsed',
          'calls',
          'unsettled',
          'sqlBusy',
          'sqlSum',
          'decisions',
          'command',
          'backends',
        ],
        rows,
      }),
      { mode: 0o600 },
    );
  }
} finally {
  await stop?.();
}
