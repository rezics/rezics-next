import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { captureBookJourneyFixture } from './book-journey-fixture.mjs';
import { cut, proveFreshBirths, readMixedAcks } from './mixed-create-receipts.mjs';
import { capturePublicationBirths } from './mixed-publication-births.mjs';
import { targets } from './product-publication.mjs';
import { publicationObserver, timelyOriginals } from './book-publication-observer.mjs';

const sql = (name) => readFileSync(new URL('./' + name + '.sql', import.meta.url), 'utf8');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

// The run has a memory limit. CPU bandwidth is shared one level higher.
// Read only accounting for that known parent and the two owned executors.
// A kernel without local accounting supplies no evidence of zero throttle.
function sharedCpu(read, application, postgres) {
  const local = (unit) => {
    try {
      const row = /^throttled_usec (\d+)$/m.exec(read(join(unit, 'cpu.stat.local')));
      return row ? Number(row[1]) : null;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }
  };
  const bandwidth = read('../cpu.max')
    .trim()
    .match(/^(max|\d+) (\d+)$/);
  if (!bandwidth) throw new Error('Missing shared CPU bandwidth');
  const parent = Object.fromEntries(
    [...read('../cpu.stat').matchAll(/^(usage_usec|nr_periods|nr_throttled|throttled_usec) (\d+)$/gm)].map(
      ([, k, n]) => [k, Number(n)],
    ),
  );
  return {
    quotaUs: bandwidth[1] === 'max' ? null : Number(bandwidth[1]),
    periodUs: Number(bandwidth[2]),
    parent,
    localThrottledUs: { application: local(application), postgres: local(postgres) },
  };
}

// The worker shares the application scope. Charge its process once and use the
// actual search container counter instead of assigning all remaining CPU to it.
function placedService(databaseUnit, read, usage, listener) {
  const {
    REZICS_CAPACITY_CPU_PROFILE: mode,
    REZICS_CAPACITY_WORKER_PID: pid,
    REZICS_CAPACITY_SEARCH_CONTAINER: search,
    REZICS_CAPACITY_CLOCK_HZ: hz,
  } = process.env;
  if (!mode) return;
  if (
    !Number.isSafeInteger(listener) ||
    listener <= 0 ||
    !/^[1-9][0-9]*$/.test(pid ?? '') ||
    !/^[1-9][0-9]*$/.test(hz ?? '') ||
    !/^[a-f0-9]{64}$/.test(search ?? '')
  )
    throw new Error('Missing publisher accounting');
  const engine = 'docker-' + search + '.scope';
  function mask(list) {
    const out = [];
    for (const part of list.trim().split(',')) {
      const [, a, b] = /^(\d+)(?:-(\d+))?$/.exec(part) ?? [];
      if (!a || Number(b ?? a) < Number(a) || Number(b ?? a) > 65535) throw new Error('Invalid processor set');
      for (let i = Number(a); i <= Number(b ?? a); i++) out.push(i);
    }
    return out.join(',');
  }
  const affinity = (proc) =>
    mask(/^Cpus_allowed_list:\s*(\S+)$/m.exec(readFileSync('/proc/' + proc + '/status', 'utf8'))?.[1] ?? '');
  const stat = () =>
    readFileSync('/proc/' + pid + '/stat', 'utf8')
      .split(') ')
      .at(-1)
      .split(' ');
  const birth = stat()[19];
  if (!birth) throw new Error('Publisher identity is unavailable');
  return () => {
    // Record the effective placement at this sample, including during drain.
    const primary = affinity(listener);
    const publisher = affinity(pid);
    const overlap = primary.split(',').some((cpu) => publisher.split(',').includes(cpu));
    if (
      (mode === 'shared' ? primary !== publisher : mode !== 'split' || overlap) ||
      affinity('self') !== primary ||
      primary !== process.env.REZICS_CAPACITY_PRIMARY_CPUS ||
      publisher !== process.env.REZICS_CAPACITY_PUBLISHER_CPUS ||
      mask(read(join(databaseUnit, 'cpuset.cpus.effective'))) !== primary ||
      mask(read(join(engine, 'cpuset.cpus.effective'))) !== publisher
    )
      throw new Error('Incorrect execution placement');
    const snap = stat();
    if (snap[19] !== birth || snap[0] === 'Z') throw new Error('Missing original publisher');
    return {
      mode,
      primary,
      publisher,
      hz: Number(hz),
      workerTicks: Number(snap[11]) + Number(snap[12]),
      engineUs: usage(engine),
    };
  };
}

// Multiple io.stat rows can describe stacked devices. Keep one stable row per arm
// and retain only its block I/O charges, never the device or the raw accounting.
function postgresIoReader(read, unit) {
  let device;
  return () => {
    let row;
    try {
      row = read(join(unit, 'io.stat')).trim();
    } catch {
      return null;
    }
    if (/[\r\n]/.test(row)) return null;
    const [id, ...fields] = row.split(/\s+/);
    if (!/^\d+:\d+$/.test(id) || (device !== undefined && device !== id)) return null;
    const counters = {};
    for (const field of fields) {
      const pair = /^(\w+)=(\d+)$/.exec(field);
      if (!pair) return null;
      const [, key, value] = pair;
      if (!['rbytes', 'wbytes', 'rios', 'wios'].includes(key)) continue;
      if (Object.hasOwn(counters, key) || !Number.isSafeInteger(Number(value))) return null;
      counters[key] = Number(value);
    }
    if (Object.keys(counters).length !== 4) return null;
    device = id;
    return counters;
  };
}

// Read the verified run's cumulative service, including exited children.
// A listener's process ticks omit the issuer, workers and both databases.
export function capacityService(listener, observePostgresIo = false) {
  const database = process.env.KERNEL_DATABASE_CONTAINER;
  if (!/^[a-f0-9]{64}$/.test(database ?? '')) return;
  const current = readFileSync('/proc/self/cgroup', 'utf8').trim();
  const match = /^0::(\/[\w./-]+)\/(rezics-check-([a-z0-9-]+)\.scope)$/.exec(current);
  if (!match || !match[1].endsWith('/rezics-check-' + match[3].replaceAll('-', '_') + '.slice')) return;
  const slice = join('/sys/fs/cgroup', match[1]);
  const usage = (unit) => {
    const stat = readFileSync(join(slice, unit, 'cpu.stat'), 'utf8');
    const value = Number(/^usage_usec (\d+)$/m.exec(stat)?.[1]);
    if (!Number.isSafeInteger(value)) throw new Error('Missing CPU accounting');
    return value;
  };
  const postgres = 'docker-' + database + '.scope';
  const read = (file) => readFileSync(join(slice, file), 'utf8');
  const inCheckGroup =
    match[1] === '/rezics.slice/rezics-check.slice/rezics-check-' + match[3].replaceAll('-', '_') + '.slice';
  const memory = (unit) => {
    const stat = read(join(unit, 'memory.stat'));
    return Object.fromEntries(
      [...stat.matchAll(/^(anon|file|kernel|pgmajfault|pgscan|workingset_refault_file) (\d+)$/gm)].map(([, k, n]) => [
        k,
        Number(n),
      ]),
    );
  };
  const pressure = (name) =>
    Object.fromEntries(
      [...read(name + '.pressure').matchAll(/^(some|full) .*total=(\d+)$/gm)].map(([, k, n]) => [k, Number(n)]),
    );
  const scheduling = () =>
    Object.fromEntries(
      [...read('cpu.stat').matchAll(/^(nr_periods|nr_throttled|throttled_usec) (\d+)$/gm)].map(([, k, n]) => [
        k,
        Number(n),
      ]),
    );
  const placement = placedService(postgres, read, usage, listener);
  const readPostgresIo = observePostgresIo ? postgresIoReader(read, postgres) : undefined;
  return () => {
    const cpuUs = { total: usage('.'), application: usage(match[2]), postgres: usage(postgres) };
    // The whole check competes for the same 8 GiB. A high-water reading alone
    // cannot distinguish reclaimed file cache from time lost to reclaim.
    const resources = {
      current: Number(read('memory.current')),
      total: memory('.'),
      application: memory(match[2]),
      postgres: memory(postgres),
      stallUs: { cpu: pressure('cpu'), memory: pressure('memory'), io: pressure('io') },
      scheduling: scheduling(),
      ...(inCheckGroup && { sharedCpu: sharedCpu(read, match[2], postgres) }),
    };
    const sample = { cpuUs, resources, ...(placement && { placement: placement() }) };
    if (readPostgresIo) resources.postgresIo = readPostgresIo();
    return sample;
  };
}

// Keep normalized SQL, raw parameters and bodies inside the disposable database. A profile
// exports only counters, query identifiers and references to catalogued objects.
async function statementCosts(pool) {
  const relations = new Set(
    (
      await pool.query(
        "SELECT schemaname||'.'||relname AS name FROM pg_stat_user_tables WHERE schemaname NOT LIKE 'pg_%'",
      )
    ).rows.map(({ name }) => name),
  );
  const {
    rows: [info],
  } = await pool.query('SELECT dealloc, stats_reset FROM pg_stat_statements_info');
  const { rows: procedures } = await pool.query(
    `SELECT schemaname||'.'||funcname AS name,funcid,calls::float8,total_time,self_time
       FROM pg_stat_user_functions WHERE calls>0`,
  );
  const known = new Set(procedures.map(({ name }) => name));
  const { rows } = await pool.query(`SELECT queryid::text AS id, userid, toplevel, plans::float8,
    total_plan_time AS planning, calls::float8, total_exec_time AS execution, rows::float8,
    shared_blks_hit::float8 AS hits, shared_blks_read::float8 AS reads,
    shared_blks_dirtied::float8 AS dirtied, shared_blk_read_time,shared_blk_write_time,
    wal_bytes::float8 AS wal,jit_functions::float8 AS jit,
    generic_plan_calls::float8 AS generic, custom_plan_calls::float8 AS custom, query
    FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database())`);
  return {
    info,
    procedures,
    queries: rows.map(({ query, ...row }) => {
      const names = (query ?? '').replaceAll('"', '').match(/\b[a-z_]+\.[a-z0-9_]+\b/g) ?? [];
      const verb = /^\s*(SELECT|UPDATE|INSERT|DELETE|WITH|COMMIT|BEGIN|ROLLBACK|SET|COPY|SAVEPOINT|RELEASE)\b/i
        .exec(query)?.[1]
        .toUpperCase();
      return {
        ...row,
        verb: verb ?? 'OTHER',
        ...(query?.includes('/* search:public-book-session */') && { operation: 'book-rank' }),
        relations: [...new Set(names.filter((name) => relations.has(name)))].slice(0, 8),
        procedures: [...new Set(names.filter((name) => known.has(name)))].slice(0, 8),
      };
    }),
  };
}

async function backlog(pool, lanes) {
  const { rows } = await pool.query(
    `WITH owners AS (
    SELECT lane, consumer FROM unnest($1::text[], $2::text[]) AS x(lane,consumer)
  ), pending AS MATERIALIZED (
    SELECT o.lane, h.partition_no, h.position, coalesce(c.position,0) AS through
    FROM owners o CROSS JOIN core.partition h
    LEFT JOIN core.consumer_checkpoint c ON c.consumer=o.consumer AND c.partition_no=h.partition_no
      AND (c.epoch=h.epoch OR c.position=0)
    WHERE h.position>coalesce(c.position,0)
  )
  SELECT x.lane,count(p.partition_no)::integer AS homes, coalesce(sum(p.position-p.through),0)::float8 AS pending,
    (count(p.partition_no)-count(e.recorded_at))::integer AS missing,
    (1000*extract(epoch FROM statement_timestamp()-min(e.recorded_at)))::float8 AS oldest
  FROM owners x LEFT JOIN pending p USING(lane)
  LEFT JOIN core.outbox e ON (e.partition_no,e.position,e.event_seq)=(p.partition_no,p.through+1,0)
  GROUP BY x.lane ORDER BY x.lane`,
    [Object.keys(lanes), Object.values(lanes).map((l) => l.consumer)],
  );
  return rows;
}

async function snapshot(pool, capture, fn) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const point = await cut(db, capture);
    const result = fn ? await fn(db, point) : point;
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

// The cold listener can expire during compilation. Keep the refusal in the diagnostics and
// restart the entire oracle once, before the baseline cut. No offered visit gets a retry.
export async function prepareCapacityReference(origin, expected, record, request) {
  const attempts = [];
  for (;;) {
    const start = Date.now();
    try {
      const reference = await captureBookJourneyFixture(origin, expected, request);
      attempts.push({ status: 200, elapsedMs: Date.now() - start });
      record('reference', attempts);
      return JSON.stringify(reference);
    } catch (error) {
      attempts.push({ status: error.referenceStatus ?? 0, elapsedMs: Date.now() - start });
      record('reference', attempts);
      if (error.referenceStatus !== 503 || attempts.length !== 1) throw error;
    }
  }
}

// Reduce the completed issuer log. Attribute a request to the intervals it
// actually occupied, including work finishing after the offer closed.
export function capacitySteps(log, windowStartMs) {
  const steps = new Map();
  const tag = 'Mixed Scheduled Outcome ';
  for (const line of log.split('\n')) {
    if (!line.includes(tag)) continue;
    const message = JSON.parse(line).msg;
    if (!message.startsWith(tag)) continue;
    const turn = JSON.parse(message.slice(tag.length));
    for (const { step, status, code, correct, startedAtMs, finishedAtMs } of turn.steps) {
      const key = [step, status, code, correct].join('/');
      const entry = steps.get(key) ?? { count: 0, totalMs: 0, worstMs: 0, intervals100ms: {} };
      entry.count++;
      entry.totalMs += finishedAtMs - startedAtMs;
      entry.worstMs = Math.max(entry.worstMs, finishedAtMs - startedAtMs);
      const start = startedAtMs - windowStartMs;
      const finish = finishedAtMs - windowStartMs;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(finish) || finish < start)
        throw new Error('Invalid capacity step clock');
      const first = Math.floor(start / 100);
      const last = Math.floor(finish / 100);
      for (let i = first; i <= last; i++) {
        const bin = (entry.intervals100ms[i] ??= { started: 0, finished: 0, busyMs: 0 });
        if (i === first) bin.started++;
        if (i === last) bin.finished++;
        bin.busyMs += Math.min(finish, (i + 1) * 100) - Math.max(start, i * 100);
      }
      steps.set(key, entry);
    }
  }
  return Object.fromEntries(steps);
}

export async function nativeCapacity({
  root,
  output,
  search,
  scratch,
  pool,
  origin,
  reference: priorReference,
  arm,
  prefix,
  expected,
  rate,
  seconds,
  listeners,
  sessions,
  httpPermits,
  admission,
  poolPolicy,
  workerSessions,
  relationSessions,
  run,
  pid,
  settings,
  repairTrial,
  populationRegistration,
}) {
  const consumers = await import('../../services/kernel/src/search/consumer-name.ts');
  const capture = 'book-' + randomUUID();
  const path = join(output, capture);
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const record = (name, data) => writeFileSync(join(path, name + '.json'), JSON.stringify(data), { mode: 0o600 });
  const reference = priorReference ?? (await prepareCapacityReference(origin, expected, record));
  const file = join(scratch, 'books.json');
  writeFileSync(file, reference);
  const reportFile = join(scratch, run + '-issuer.json');
  const logFile = join(scratch, run + '-issuer.log');
  const lanes = await targets(pool, prefix, consumers);
  if (!lanes.subject || !lanes.discovery) throw new Error('Missing active publication');
  // The physical observer checks these registrations and actual UUIDs throughout
  // this offer. A change before or between offers also invalidates the seed.
  if (populationRegistration !== undefined && !isDeepStrictEqual(lanes, populationRegistration))
    throw new Error('Verified catalogue changed before the offer');
  const monitored = {
    ...lanes,
    effects: { consumer: 'effects' },
    links: { consumer: 'semantic_links' },
    page: { consumer: 'semantic_subject_page_publication' },
  };
  const samples = [];
  const service = capacityService(pid, process.env.REZICS_CAPACITY_PG_IO === '1');
  if (process.env.REZICS_CAPACITY_CPU_PROFILE && !service) throw new Error('Missing placed CPU counters');
  let observer;
  const statements = process.env.KERNEL_CHECK_STATEMENTS === '1';
  const writeOnly = arm === 'write';
  const readProfile = { read: 'book-reads', detail: 'book-detail', ranking: 'book-ranking' }[arm];
  const readOnly = Boolean(readProfile);
  if (statements) await pool.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
  // Measure all paid phases independently. A database block miss can still
  // hit the OS page cache. It cannot identify the cause of a WAL image.
  async function relationActivity() {
    const started = Date.now();
    const activity = await pool.query(`
      SELECT relid AS owner, relid AS object, schemaname, relname, NULL::name AS indexrelname,
        heap_blks_read AS reads, heap_blks_hit AS hits, toast_blks_read AS toast_reads,
        tidx_blks_read AS toast_index_reads
      FROM pg_statio_user_tables
      UNION ALL
      SELECT relid, indexrelid, schemaname, relname, indexrelname,
        idx_blks_read, idx_blks_hit, NULL, NULL
      FROM pg_statio_user_indexes
      ORDER BY owner, object LIMIT 8193`);
    if (activity.rows.length > 8192) throw new Error('Book relation inventory exceeds the comparison limit');
    const io = await pool.query(`SELECT backend_type, object, context, reads, writes, fsyncs, stats_reset::text
      FROM pg_stat_io ORDER BY backend_type, object, context`);
    // Keep the recovery distance visible when a larger log postpones a
    // checkpoint. Do not acquire writer leases or request a checkpoint.
    const state =
      await pool.query(`SELECT stats_reset::text, pg_wal_lsn_diff(pg_current_wal_insert_lsn(),'0/0')::bigint AS inserted,
      CASE WHEN has_function_privilege('pg_catalog.pg_control_checkpoint()','EXECUTE')
        THEN pg_wal_lsn_diff(pg_current_wal_insert_lsn(),(pg_control_checkpoint()).redo_lsn)::bigint
      END AS redo_distance,
      (SELECT to_jsonb(w) FROM pg_stat_wal w) AS wal,
      (SELECT to_jsonb(c) FROM pg_stat_checkpointer c) AS checkpoints
      FROM pg_stat_database WHERE datname=current_database()`);
    return { started, finished: Date.now(), state: state.rows[0], io: io.rows, relations: activity.rows };
  }
  async function prices(name) {
    const sql = statements ? await statementCosts(pool) : undefined;
    const { rows } =
      await pool.query(`SELECT schemaname,relname,seq_scan,seq_tup_read,idx_scan,idx_tup_fetch,n_tup_ins,n_tup_upd,n_tup_del,n_tup_hot_upd
      FROM pg_stat_user_tables
      WHERE coalesce(idx_scan,0) + seq_scan + n_tup_ins + n_tup_upd + n_tup_del > 0`);
    const effects = await pool.query(`SELECT h.consumer, e.type, h.state, count(*)::integer AS count
      FROM core.history_event_consumer h JOIN core.outbox e USING(partition_no,position,event_seq)
      GROUP BY h.consumer, e.type, h.state`);
    const workflows =
      await pool.query(`SELECT coalesce(h.consumer, s.name) AS owner, s.status, count(*)::integer AS count
      FROM dbos.workflow_status s LEFT JOIN core.history_event_consumer h ON h.workflow_id=s.workflow_uuid
      GROUP BY coalesce(h.consumer, s.name), s.status`);
    const health = await pool.query(`SELECT ready,members,
      (1000*extract(epoch FROM statement_timestamp()-sampled_at))::float8 AS age,
      (1000*extract(epoch FROM statement_timestamp()-oldest_pending_at))::float8 AS oldest,
      (SELECT count(*)::int FROM library.follow_count_partition) AS installed,
      (SELECT count(*)::int FROM library.follow_count_health WHERE node>=273 AND sampled_at IS NOT NULL) AS sampled
      FROM library.follow_count_health WHERE node=0`);
    const changes =
      await pool.query(`SELECT type,count(*)::integer AS events,count(*) FILTER(WHERE event_seq=0)::integer AS originals
      FROM core.outbox GROUP BY type`);
    const checkpoints = await pool.query(
      `SELECT consumer,sum(position)::text AS positions FROM core.consumer_checkpoint GROUP BY consumer`,
    );
    // Do not acquire any writer leases to force a statistics flush. The
    // drained boundary exposes late publications of these same counters.
    const wal =
      process.env.REZICS_CAPACITY_COSTS === '1'
        ? (
            await pool.query(`SELECT backend_type,context,stats_reset::text,
              current_setting('track_wal_io_timing') AS timing,
              writes,write_time,fsyncs,fsync_time FROM pg_stat_io WHERE object='wal'
              ORDER BY backend_type,context`)
          ).rows
        : undefined;
    record(name, {
      wal,
      activity: process.env.REZICS_CAPACITY_MAX_WAL_SIZE === undefined ? undefined : await relationActivity(),
      tables: rows,
      changes: changes.rows,
      checkpoints: checkpoints.rows,
      effects: effects.rows,
      jobs: workflows.rows,
      statements: sql,
      followCounts: health.rows,
    });
  }
  // Keep cluster and checkpoint counters on the existing one-second query.
  // Insert position includes WAL page headers and can lead the statistics view.
  const walActivity = settings?.wal_compression
    ? `(SELECT to_jsonb(w) FROM pg_stat_wal AS w) AS cluster_wal,
      (SELECT to_jsonb(c) FROM pg_stat_checkpointer AS c) AS cluster_checkpoints,
      pg_wal_lsn_diff(pg_current_wal_insert_lsn(),'0/0')::bigint AS wal_insert_bytes,`
    : '';
  async function sample() {
    const time = Date.now();
    const usage = service?.();
    const stat = readFileSync('/proc/' + pid + '/stat', 'utf8')
      .split(') ')[1]
      .split(' ');
    const ticks = Number(stat[11]) + Number(stat[12]);
    const queues = await backlog(pool, monitored);
    const {
      rows: [engine],
    } = await pool.query(`SELECT xact_commit, xact_rollback, blks_read, blks_hit, tup_returned, tup_fetched,
      tup_inserted,tup_updated,tup_deleted, temp_bytes, deadlocks,
      (SELECT wal_bytes FROM pg_stat_wal) AS cluster_wal_bytes,${walActivity}
      (SELECT count(*)::int FROM dbos.workflow_status WHERE name='effect' AND status IN ('PENDING','ENQUEUED','DELAYED')) AS unfinished,
      (SELECT count(*)::int FROM dbos.workflow_status WHERE name='effect' AND status NOT IN ('PENDING','ENQUEUED','DELAYED','SUCCESS')) AS failed,
      (SELECT count(*)::int FROM semantic.partition_subjects WHERE canonical_announcement_pending) AS canonical,
      (SELECT count(*)::int FROM semantic.partition_subjects WHERE canonical_delivery_pending) AS undelivered,
      (SELECT count(*)::int FROM pg_stat_activity WHERE datname=current_database() AND state='active') AS active
      FROM pg_stat_database WHERE datname=current_database()`);
    const publication = await observer?.sample();
    samples.push({ time, ticks, ...usage, queues, engine, publication, cost: Date.now() - time });
  }
  await prices('tables-before');
  await sample();
  const before = await snapshot(pool, capture);
  observer = await publicationObserver({ pool, search, prefix, consumers, before, lanes });
  console.info('Capacity offer', { rate, seconds, listeners, sessions, poolPolicy, workerSessions, relationSessions });
  let sampling;
  let error;
  const timer = setInterval(() => {
    if (!sampling && !error)
      sampling = sample()
        .catch((e) => {
          error = e;
        })
        .finally(() => {
          sampling = undefined;
        });
  }, 1000);
  let status;
  try {
    const issuer = Bun.spawn(
      [
        join(scratch, 'k6'),
        'run',
        '--quiet',
        '--no-usage-report',
        '--log-format=json',
        join(root, 'scripts/performance/mixed-api.js'),
      ],
      {
        env: {
          PATH: process.env.PATH,
          KERNEL_URL: origin,
          MIXED_FIXTURE: join(scratch, 'actors.json'),
          MIXED_PROFILE: writeOnly ? 'create-only' : (readProfile ?? 'book-journey'),
          MIXED_BOOK_JOURNEY_FIXTURE: file,
          MIXED_BOOK_JOURNEY_SHA256: digest(reference),
          MIXED_READY_MS: '60000',
          MIXED_FRESHNESS_MS: '15000',
          MIXED_SCHEDULE_TRACE: '1',
          ...(process.env.REZICS_CAPACITY_COSTS === '1' && { MIXED_DIAGNOSTIC_STEPS: '1' }),
          MIXED_RATE: String(rate),
          MIXED_SECONDS: String(seconds),
          MIXED_VUS: '400',
          MIXED_RUN_ID: run,
          ...(!readOnly && { MIXED_ACK_CAPTURE_ID: capture }),
          MIXED_REPORT: reportFile,
          ...(arm === 'mixed' && rate >= 1000 && { MIXED_MIN_RPS: '1000' }),
        },
        stdin: 'ignore',
        stdout: Bun.file(join(scratch, 'issuer.out')),
        stderr: Bun.file(logFile),
      },
    );
    status = await issuer.exited;
  } finally {
    clearInterval(timer);
    await sampling;
  }
  await sample();
  record('samples', samples);
  await prices('tables-closed');
  const report = await Bun.file(reportFile)
    .json()
    .catch(() => null);
  const log = readFileSync(logFile, 'utf8');
  if (!report?.windowStartMs) {
    const failure = log.includes('Setup Book visibility failed')
      ? 'publication'
      : log.includes('Setup subject creation failed')
        ? 'create'
        : 'initialization';
    throw new Error('Capacity issuer failed ' + failure + ' at ' + status);
  }
  record('report', report);
  record('steps', capacitySteps(log, report.windowStartMs));
  const brief = {
    ...(repairTrial && { repairTrial }),
    profile: report.profile,
    status,
    rate,
    seconds,
    listeners,
    placement: process.env.REZICS_CAPACITY_PLACEMENT ?? 'shared',
    sessions,
    httpPermits,
    admission,
    poolPolicy,
    workerSessions,
    relationSessions,
    statements,
    run,
    scheduled: report.planned,
    missed: report.missedArrivals,
    errors: report.failures,
    throughput: report.successfulRps,
    arrivalClock: report.arrivalClock,
    incompleteOperations: report.incompleteOperations,
    searchSteps: report.bookJourney?.searchSteps,
    arrivals: Object.fromEntries(Object.entries(report.operations).map(([name, r]) => [name, r.arrivals])),
    operations: Object.fromEntries(
      Object.entries(report.operations).map(([name, r]) => [
        name,
        [r.successfulRps, r.failed, r.successfulLatencyMs?.['p(95)'], r.successfulLatencyMs?.['p(99)']],
      ]),
    ),
    published: report.indexVisibility.observed,
    probesLost: report.indexVisibility.failed,
  };
  console.info('Capacity score', JSON.stringify(brief));
  if (error) throw error;
  const proof = readOnly
    ? undefined
    : await snapshot(pool, capture, async (db, after) => {
        const acks = readMixedAcks(log, report);
        const { rows } = await db.query(sql('mixed-create-births'), [JSON.stringify(acks)]);
        return proveFreshBirths(acks, rows, before, after, report);
      });
  const db = await pool.connect();
  let census;
  try {
    census = await capturePublicationBirths(db, before, undefined, sql('mixed-publication-births'));
  } finally {
    db.release();
  }
  const ids = new Set(census.births.map((b) => b.subjectId));
  if (
    readOnly &&
    (ids.size ||
      report.operations.create ||
      report.profile !== readProfile ||
      report.bookJourney?.fixtureSha256 !== digest(reference) ||
      !report.detailBodyChecked ||
      report.searchOrderChecked !== (arm !== 'detail') ||
      report.searchExhaustionChecked !== (arm !== 'detail') ||
      Boolean(report.operations.search) !== (arm !== 'detail') ||
      Boolean(report.operations.subject) !== (arm !== 'ranking') ||
      Object.keys(report.operations).some((op) => op !== 'subject' && op !== 'search'))
  )
    throw new Error('Invalid Book read control');
  const timely = timelyOriginals(census.births, proof?.births ?? []);
  if (timely.size !== (proof?.durableAckCount ?? 0)) throw new Error('Timely Book cohort differs');
  const deadline = Date.now() + (writeOnly ? 180000 : 60000);
  // Child effects can enqueue more native positions after both Search queues hit zero.
  const settled = (s) =>
    s.queues.every((q) => q.pending === 0) &&
    s.engine.unfinished === 0 &&
    s.engine.undelivered === 0 &&
    !s.publication?.waiting;
  let quiet = 0;
  while (quiet < 2 && Date.now() < deadline) {
    await Bun.sleep(1000);
    await sample();
    quiet = settled(samples.at(-1)) ? quiet + 1 : 0;
  }
  const final = await targets(pool, prefix, consumers);
  const publication = observer?.close(census, 15000, timely);
  if (publication) record('publication', publication.evidence);
  const outcome = {
    ...brief,
    referenceSha256: digest(reference),
    settings,
    durable: proof?.durableAckCount,
    fresh: proof?.totalSuccessfulThroughDrain,
    allBooks: census.bookBirthCount,
    publication: publication?.grades,
    withinPublicationDeadline: readOnly ? null : (publication?.complete ?? null),
    stable: isDeepStrictEqual(lanes, final),
    drained: quiet === 2 && samples.at(-1).engine.failed === 0,
    unfinished: samples.at(-1).engine.unfinished,
    failed: samples.at(-1).engine.failed,
    closing: samples.at(-1).queues,
    durableDigest: proof?.durableAckCohortSha256,
    censusDigest: census.bookCohortSha256,
  };
  record('samples', samples);
  record('proof', outcome);
  await prices('tables-drained');
  // Count retained private receipts for exactly this cohort, after the
  // timed drain. A successor can replace one. Neither count proves a hit.
  if (process.env.REZICS_CAPACITY_COSTS === '1' && !readOnly && outcome.drained && outcome.stable) {
    const cohort = census.births
      .filter((b) => b.subjectType === 'schema:Book')
      .map(({ partitionNo, epoch, position, eventId, transactionId, subjectId }) => ({
        home: partitionNo,
        epoch,
        pos: position,
        event: eventId,
        author: transactionId,
        original: subjectId,
      }));
    const { rows } = await pool.query(
      `WITH originals AS (
        SELECT * FROM jsonb_to_recordset($1::jsonb) b(home integer, epoch integer, pos bigint, event uuid, author uuid, original uuid)
      )
      SELECT count(*)::int AS births, count(l.holder_through)::int AS holders,
        count(w.visible_position)::int AS confirmations,
        count(*) FILTER (WHERE l.holder_through IS NOT NULL AND w.visible_position IS NOT NULL)::int AS both
      FROM originals b
      LEFT JOIN semantic.ordinary_link_delivery l
        ON (l.partition_no,l.origin_epoch,l.origin_position,l.envelope_id,l.holder_original_v1)
          =(b.home,b.epoch,b.pos,b.event,b.author)
        AND l.receiver_position IS NULL
      LEFT JOIN search.identity_writer w
        ON (w.partition_no,w.physical_target,w.original_id,w.reservation_origin,w.reservation_position)
          =(b.home,$2,b.original,b.event,b.pos)
        AND w.owner_epoch=b.epoch AND w.incarnation=$3 AND w.visible_as_observation
        AND w.dispatch_state='settled' AND w.writer_token IS NULL`,
      [JSON.stringify(cohort), lanes.subject.indexName, lanes.subject.uuid],
    );
    if (rows[0]?.births !== outcome.allBooks) throw new Error('Ambiguous private delivery cohort');
    record('settlements', rows[0]);
  }
  console.info('Capacity audit', JSON.stringify(outcome));
  if (readOnly)
    return {
      reference,
      drained: outcome.drained,
      correct: status === 0 && outcome.stable && outcome.drained && outcome.allBooks === 0,
    };
  return {
    reference,
    drained: outcome.drained,
    correct:
      status === 0 &&
      (writeOnly
        ? report.profile === 'create-only' &&
          report.createStatementsFixtureSha256 === digest(reference) &&
          report.operations.create.successfulRps >= Math.min(rate, 100)
        : report.profile === 'book-journey' &&
          (rate < 1000 ||
            (report.operations.subject.successfulRps >= 750 &&
              report.operations.search.successfulRps >= 150 &&
              report.operations.create.successfulRps >= 100))) &&
      outcome.stable &&
      outcome.drained &&
      outcome.withinPublicationDeadline === true &&
      outcome.durable === report.operations.create.successfulInWindow,
  };
}
