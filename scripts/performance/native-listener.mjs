// Instrument one real serving isolate. No SQL, headers, identities, keys
// or bodies leave this process. The acceptance run uses server.ts.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { channel } from 'node:diagnostics_channel';
import { closeSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { AdmissionRefusal } from '../../services/kernel/src/http/problem-error.ts';
import { Admission } from '../../services/kernel/src/http/admission.ts';
import { commandTimingSnapshot, withCommandTiming } from '../../services/kernel/src/command/timing.ts';
import { readConfig, startServer } from '../../services/kernel/src/server-host.ts';
import { startKernelTelemetry } from '../../services/kernel/src/telemetry.ts';
import { ListenerLeases } from '../../services/kernel/test/performance/support/listener-leases.ts';
import { QueryIntervals } from '../../services/kernel/test/performance/support/product-reads.ts';

const visits = new AsyncLocalStorage();
const workers = Number(process.env.KERNEL_HTTP_WORKERS);
const prefix = process.env.REZICS_CAPACITY_COST_FILE;
const leases = new WeakMap();
const sessions = new WeakMap();
const backend = { opened: 0, closed: 0 };
let overflow;
let arrival = 0;

// Cleanup can inherit the request context after the response was recorded.
// Its operations are outside the measured interval, including its bounds.
function currentVisit() {
  const row = visits.getStore();
  return row?.closed ? undefined : row;
}

// Categorical events only. A collapsed seat may have no events. Keep the
// sequence so a recovered attempt cannot be mistaken for a terminal refusal.
function observeDiscoveryServing({ stage, result, rankRole, rankGroupSize }) {
  const row = currentVisit();
  if (!row) return;
  const event = [stage, rankRole, result].filter(Boolean).join('/');
  const decisions = (row.decisions ??= []);
  if (decisions.length >= 256) overflow ??= 'decisions';
  else {
    decisions.push(event);
    if (result === 'session_reused') (row.rankRoster ??= []).push(rankGroupSize ?? 1);
  }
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

// A serialization failure can surface well after the conflicting access.
// Count the detection site and the connection time paid up to that point.
// Retain neither the server context nor the statement, its values or keys.
function birthConflict(input, error) {
  const query = typeof input === 'string' ? input : input?.text;
  const context = error.where ?? '';
  const reason = /read\/write dependencies/.test(error.message)
    ? 'dependency'
    : /concurrent (?:update|delete)/.test(error.message)
      ? 'concurrent'
      : 'unknown';
  let site = 'other';
  if (/search\.(?:maintain_freshness_home|capture_freshness_position)/.test(context)) site = 'freshness';
  else if (/access\./.test(context)) site = 'access';
  else if (/identity_(?:epoch|basis|birth)/.test(context)) site = 'identity';
  else if (/source_set|history_source/.test(context)) site = 'sources';
  else if (/semantic\./.test(context)) site = 'semantic';
  else if (/^\s*COMMIT\b/i.test(query)) site = 'commit';
  else if (/semantic\.create_subject_and_revision/.test(query)) site = 'opening';
  else if (/semantic\.initialize_identity_birth/.test(query)) site = 'identity';
  else if (/semantic\.write_initial_book_body/.test(query)) site = 'facts';
  else if (/source_set|history_source/.test(query)) site = 'sources';
  else if (/access\.(?:resource_role|resource_initialization)/.test(query)) site = 'roles';
  else if (/UPDATE\s+core\.partition\b/i.test(query)) site = 'fence';
  return reason + '/' + site;
}

function attach(pool, listener, record) {
  pool.on('remove', () => backend.closed++);
  // A queued pg checkout can be fulfilled on the previous borrower's call
  // stack. Capture its owner before enqueue, including Pool.query callbacks.
  const connect = pool.connect.bind(pool);
  pool.connect = function (callback) {
    const row = currentVisit();
    if (!row) return connect(callback);
    const acquired = (client) => {
      if (row.closed) return client;
      leases.set(client, row);
      row.active++;
      row.data -= performance.now();
      overflow ??= row.backends.add(sessions.get(client));
      return client;
    };
    if (!callback) return connect().then(acquired);
    return connect(function (error, client, release) {
      if (!error) acquired(client);
      return visits.run(row, () => callback.call(this, error, client, release));
    });
  };
  pool.on('release', (_error, client) => {
    const owner = leases.get(client);
    if (!owner) return;
    leases.delete(client);
    if (owner.closed) return;
    owner.active--;
    owner.data += performance.now();
  });
  pool.on('connect', (client) => {
    // Interleaved ordinals stay unique even when one listener reconnects.
    sessions.set(client, backend.opened++ * workers + listener);
    const query = client.query;
    client.query = function (...args) {
      const row = currentVisit();
      if (!row) return Reflect.apply(query, this, args);
      const started = performance.now();
      const end = row.intervals.begin(started);
      const statement = args[0]?.name;
      const settle = (error, result) => {
        if (row.closed) return;
        const finished = performance.now();
        end(finished);
        // The rank query already returns a disclosure clock. Sample it in
        // the disposable listener without changing the plan or the payload.
        if (!error && statement === 'search_public_book_session_v4') {
          const at = result?.rows?.[0]?.atMs;
          if (Number.isSafeInteger(at)) {
            const span = (row.rankClock ??= { calls: 0, elapsed: 0, afterSample: 0 });
            span.calls++;
            span.elapsed = ms(span.elapsed + finished - started);
            span.afterSample += Date.now() - at;
          }
        }
        if (error?.code === '40001') {
          row.retries++;
          if (row.kind === 'birth') {
            const paid = row.data + row.active * performance.now();
            const sites = (row.conflicts ??= {});
            const site = birthConflict(args[0], error);
            const charge = (sites[site] ??= { count: 0, data: 0 });
            charge.count++;
            charge.data = ms(charge.data + paid - (row.priorPaid ?? 0));
            row.priorPaid = paid;
          }
        }
        if (error?.code === '40P01') row.deadlocks++;
      };
      try {
        const callback = args.at(-1);
        if (typeof callback === 'function') {
          args[args.length - 1] = function (...result) {
            settle(result[0], result[1]);
            return Reflect.apply(callback, this, result);
          };
          return Reflect.apply(query, this, args);
        }
        const pending = Reflect.apply(query, this, args);
        if (typeof pending?.then === 'function') pending.then((result) => settle(undefined, result), settle);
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
      arrival: ++arrival,
      closed: false,
      grants: {},
      refusals: {},
      at: Date.now(),
      normal: 0,
      bearer: 0,
      queued: 0,
      data: 0,
      active: 0,
      backends: new ListenerLeases(),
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
        row.closed = true;
        row.intervals.close(end);
        // Clip unfinished leases at return, like unfinished queries.
        row.data += row.active * end;
        row.elapsed = end - start;
        record(row);
      }
    });
  };
}

// The queue reports relative proximity only. Never record the writer's route.
channel('rezics.http.subject.placement').subscribe(({ width, queued, skipped, passed, nearHead, near }) => {
  const row = currentVisit();
  if (row && row.kind === 'birth') row.placement = { width, queued, skipped, passed, nearHead, near };
});

// A writer can be rejected before requesting a permit. Keep the terminal
// HTTP decision distinct from scheduler failures a caller might recover.
channel('rezics.http.admission.rejection').subscribe(({ lane, stage, reason }) => {
  const row = currentVisit();
  if (row) row.rejection = [lane, stage, reason].join('/');
});

// Observe the waiting room at the actual capacity decision. An async rejection
// can surface after peers have already returned permits. Keep one sample only
// when its failing operation matches the eventual public refusal.
const occupants = new WeakMap();
function track(owner, row, counter) {
  let counts = occupants.get(owner);
  if (!counts) {
    counts = { active: {}, followers: {}, search: new Set() };
    occupants.set(owner, counts);
  }
  const kind = row.kind;
  const bucket = counts[counter];
  count(bucket, kind);
  if (counter !== 'active' || !['first', 'next', 'rank', 'probe'].includes(kind)) return () => bucket[kind]--;
  // A roster can still hold the permit after its first member has
  // returned. One token per live grant, including a funded re-entry.
  const grant = { row };
  counts.search.add(grant);
  return () => {
    bucket[kind]--;
    counts.search.delete(grant);
  };
}
function snapshot(owner, source) {
  const counts = occupants.get(owner);
  return {
    source,
    permits: owner.normalConcurrency,
    capacity: owner.limits.queue,
    normalCapacity: owner.limits.normalQueue ?? owner.limits.queue,
    active: owner.active.normal,
    held: { ...counts?.active },
    // Listener-local ordinals only. Join to the eventual outcome after
    // sealing, retaining the response state at this capacity decision.
    search: counts ? Array.from(counts.search, ({ row }) => [row.arrival, row.closed]) : [],
    followers: owner.normalFollowersWaiting,
    following: { ...counts?.followers },
    waiting: owner.queues.normal.size,
    continuing: owner.continuations.size,
    other: owner.queues.bearer.size + owner.queues.reserved.size,
    returning: owner.reservedNormalReturns,
  };
}
const reserve = Admission.prototype.reserveNormalFollower;
Admission.prototype.reserveNormalFollower = function (context) {
  const release = reserve.call(this, context);
  const row = currentVisit();
  if (!row) return release;
  if (!release) {
    if (row.kind === 'birth') row.room = { reason: 'normal/entry/lane_queue_full', ...snapshot(this, 'reserve') };
    return;
  }
  const leave = track(this, row, 'followers');
  let active = true;
  return () => {
    if (active) leave();
    active = false;
    release();
  };
};

// Measure held intervals including yield and re-entry. Only one leader owns shared work.
function count(bucket, key) {
  bucket[key] = (bucket[key] ?? 0) + 1;
}
function refused(row, error, lane, stage, room) {
  const reason = error instanceof AdmissionRefusal ? error.admission.reason : 'other';
  const key = [lane, stage, reason].join('/');
  count(row.refusals, key);
  if (room && (reason === 'lane_queue_full' || reason === 'shared_queue_full')) row.room = { reason: key, ...room };
}
const check = Admission.prototype.requireNormalCapacity;
Admission.prototype.requireNormalCapacity = function (context) {
  try {
    return check.call(this, context);
  } catch (error) {
    const row = currentVisit();
    if (row) refused(row, error, 'normal', 'capacity_check', snapshot(this, 'check'));
    throw error;
  }
};
const acquire = Admission.prototype.acquire;
Admission.prototype.acquire = function (lane, context, stage) {
  const row = currentVisit();
  if (!row) return acquire.call(this, lane, context, stage);
  const start = performance.now();
  const room =
    !this.available(lane) && (this.queueFull() || (lane === 'normal' && this.normalQueueFull()))
      ? snapshot(this, 'acquire')
      : undefined;
  return acquire.call(this, lane, context, stage).then(
    (release) => {
      if (row.closed) return release;
      const held = performance.now();
      count(row.grants, lane + '/' + stage);
      if (lane === 'reserved') return release;
      row.queued += held - start;
      const leave = lane === 'normal' ? track(this, row, 'active') : undefined;
      let active = true;
      return () => {
        if (active) leave?.();
        if (active && !row.closed) row[lane] += performance.now() - held;
        active = false;
        release();
      };
    },
    (error) => {
      if (row.closed) throw error;
      refused(row, error, lane, stage, room);
      if (lane !== 'reserved') row.queued += performance.now() - start;
      throw error;
    },
  );
};

const fields = [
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
  'listener',
  'grants',
  'refusals',
  'rejection',
  'conflicts',
  'rankClock',
  'rankRoster',
  'placement',
  'room',
  'arrival',
];
const ms = (v) => Math.round(v * 1000) / 1000;

// The process total includes every sibling and runtime thread. Measure the
// event loop that actually serves each cohort, without polling per request.
function schedulerClock() {
  const samples = [];
  let unavailable = process.platform !== 'linux';
  const sample = () => {
    if (unavailable) return;
    try {
      const counts = readFileSync('/proc/thread-self/schedstat', 'utf8').trim().split(/\s+/).map(Number);
      if (counts.length !== 3 || counts.some((n) => !Number.isSafeInteger(n) || n < 0) || samples.length >= 16384)
        unavailable = true;
      else samples.push([Date.now(), ...counts]);
    } catch {
      unavailable = true;
    }
  };
  sample();
  const timer = setInterval(sample, 500);
  return () => {
    clearInterval(timer);
    sample();
    return unavailable ? null : samples;
  };
}

export async function serve(plan, listener, signal, ready) {
  if (!prefix || ![1, 2, 4].includes(workers) || !Number.isSafeInteger(listener) || listener < 1 || listener > workers)
    throw new Error('Invalid capacity listener');
  const path = prefix + '.' + listener;
  const hash = createHash('sha256');
  const fd = openSync(path, 'wx', 0o600);
  let rows = 0;
  let scheduler;
  // Never copy worker stderr. Keep bounded progress even for a failed seal.
  function stage(name) {
    writeFileSync(path + '.stage', [name, rows, backend.opened, backend.closed, overflow ?? 'ok'].join('/'), {
      mode: 0o600,
    });
  }
  let buffer = '';
  const flush = () => {
    hash.update(buffer);
    writeFileSync(fd, buffer);
    buffer = '';
  };
  function record(row) {
    const i = row.intervals;
    if (rows++) buffer += ',';
    buffer +=
      JSON.stringify([
        row.at,
        row.kind,
        row.status,
        row.retries,
        row.deadlocks,
        ms(row.normal),
        ms(row.bearer),
        ms(row.data),
        ms(row.queued),
        ms(row.elapsed),
        i.count,
        i.outstanding,
        ms(i.busy),
        ms(i.sum),
        row.decisions,
        row.command,
        row.backends,
        listener,
        row.grants,
        row.refusals,
        row.status === 503 ? row.rejection : undefined,
        row.conflicts,
        row.rankClock,
        row.rankRoster,
        row.placement,
        row.status === 503 && row.room?.reason === row.rejection ? row.room : undefined,
        row.arrival,
      ]) + '\n';
    if (buffer.length >= 256 * 1024) flush();
  }
  try {
    stage('starting');
    const config = readConfig(process.env);
    const stop = await startKernelTelemetry();
    try {
      const server = startServer(
        {
          ...config,
          observeHttp: (pool) => attach(pool, listener, record),
          observeDiscoveryServing,
        },
        plan,
      );
      try {
        await server;
        if (signal.aborted) throw new Error('Stopped before listener readiness');
        stage('serving');
        const finish = schedulerClock();
        try {
          ready(server.url.href);
          await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
        } finally {
          scheduler = finish();
        }
        stage('draining');
      } finally {
        await server.stop();
      }
      stage('telemetry');
    } finally {
      await stop?.();
    }
    stage('sealing');
    if (overflow) throw new Error('Capacity listener exceeded attribution bounds');
    flush();
  } finally {
    closeSync(fd);
  }
  writeFileSync(
    path + '.json',
    JSON.stringify({
      backend,
      fields,
      listener,
      workers,
      scheduler,
      rows,
      digest: hash.digest('hex'),
    }),
    { mode: 0o600, flag: 'wx' },
  );
  stage('sealed');
}
