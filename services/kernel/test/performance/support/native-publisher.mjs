// Opt-in sampler in the real disposable worker. Export bounded aggregate
// charges only. No query text, target, parameters, headers or row values.
import pg from 'pg';
import { channel } from 'node:diagnostics_channel';
import { appendFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { scheduledConsumer } from '../../../src/events/scheduled-checkpoints.ts';

const label = process.env.REZICS_CAPACITY_RUN;
if (!label || !/^[a-z0-9]{1,24}$/.test(label)) throw new Error('Missing publisher run label');
const directory = resolve(import.meta.dir, '../../../../../.temp/book-capacity-' + label);
mkdirSync(directory, { recursive: true, mode: 0o700 });
const output = resolve(directory, 'publisher.ndjson');

const known = new Set([
  'semantic_links',
  'semantic_subject_page_publication',
  'semantic_provider_review',
  'effects',
  'rating_classification_ballot',
]);
function owner(value = scheduledConsumer()) {
  if (!value) return 'other';
  if (known.has(value)) return value;
  if (/^search_.*(?:subjects|h[a-f0-9]{32}s)_g\d+$/.test(value)) return 'subject';
  if (/^search_.*(?:discovery|h[a-f0-9]{32}d)_g\d+$/.test(value)) return 'discovery';
  return 'relay';
}

let observations = {};
// Integrate each interval, including grants crossing a sample boundary.
// Occupancy is slot time, never CPU. A parked grant is outside the active budget.
const occupancy = new Map();
function charge(key, at, delta) {
  let row = occupancy.get(key);
  if (!row) {
    row = { at, count: 0, ms: 0, entered: 0, peak: 0 };
    occupancy.set(key, row);
  }
  row.ms += row.count * (at - row.at);
  row.count += delta;
  if (delta > 0) row.entered++;
  row.peak = Math.max(row.peak, row.count);
  row.at = at;
}
channel('rezics.relay.occupancy').subscribe(({ consumer, from, to }) => {
  const at = performance.now();
  const prefix = owner(consumer) + '/';
  if (from !== 'idle') charge(prefix + from, at, -1);
  if (to !== 'idle') charge(prefix + to, at, 1);
});
function grants() {
  const at = performance.now();
  const result = {};
  for (const [key, row] of occupancy) {
    charge(key, at, 0);
    result[key] = { ms: row.ms, count: row.count, entered: row.entered, peak: row.peak };
    row.ms = row.entered = 0;
    row.peak = row.count;
  }
  return result;
}
// Attribute only the point where PostgreSQL rejected an attempt. The
// conflicting writer and both sides of a dependency cycle are unknown.
// Never export SQL, error messages, identifiers or server context.
function conflictSite(kind, query, failure) {
  const reason = /read\/write dependencies/.test(failure.message)
    ? 'dependency'
    : /concurrent (?:update|delete)/.test(failure.message)
      ? 'concurrent'
      : 'unknown';
  const context = failure.where ?? '';
  const text = typeof query === 'string' ? query : query?.text;
  let phase = kind;
  if (kind === 'sql') {
    if (/advance_public_filter_repair_authority|search\.public_filter_repair_authority/.test(context))
      phase = 'authority';
    else if (/search\.(?:maintain_freshness_home|group_freshness_checkpoint|capture_freshness_position)/.test(context))
      phase = 'freshness';
    else if (/search\.subject_birth_reserve/.test(text)) phase = 'reserve';
    else if (/search\.subject_birth_launch/.test(text)) phase = 'launch';
    else if (/search\.subject_birth_(?:settle|confirm)/.test(text)) phase = 'settle';
    else if (/semantic\.outbound_link\b/.test(text)) phase = 'outbound';
    else if (/semantic\.inbound_link\b/.test(text)) phase = 'inbound';
    else if (/UPDATE\s+core\.partition\b/i.test(text)) phase = 'fence';
    else if (/core\.consumer_checkpoint\b/.test(text)) phase = 'checkpoint';
  }
  return reason + '/' + phase;
}

function track(kind, count = 1, query) {
  const lane = owner() + '/' + kind;
  const start = performance.now();
  return (failure) => {
    const row = (observations[lane] ??= { calls: 0, items: 0, ms: 0, max: 0, errors: 0, conflicts: 0 });
    const elapsed = performance.now() - start;
    row.calls++;
    row.items += count;
    row.ms += elapsed;
    row.max = Math.max(row.max, elapsed);
    if (failure) row.errors++;
    if (failure?.code === '40001') {
      row.conflicts++;
      const site = conflictSite(kind, query, failure);
      const sites = (row.sites ??= {});
      sites[site] = (sites[site] ?? 0) + 1;
    }
  };
}

const query = pg.Client.prototype.query;
pg.Client.prototype.query = function (...args) {
  const text = typeof args[0] === 'string' ? args[0] : args[0]?.text;
  const stamp = typeof text === 'string' && /^\s*(BEGIN|ROLLBACK|COMMIT)\b/i.exec(text);
  const done = track(stamp ? stamp[1].toLowerCase() : 'sql', 1, args[0]);
  try {
    const callback = args.at(-1);
    if (typeof callback === 'function') {
      args[args.length - 1] = function (...result) {
        done(result[0]);
        return Reflect.apply(callback, this, result);
      };
      return Reflect.apply(query, this, args);
    }
    const response = Reflect.apply(query, this, args);
    if (typeof response?.then === 'function') response.then(() => done(), done);
    else done();
    return response;
  } catch (error) {
    done(error);
    throw error;
  }
};

const send = globalThis.fetch;
globalThis.fetch = new Proxy(send, {
  apply(target, self, args) {
    const [url, init] = args;
    const path = url instanceof URL ? url.pathname : '';
    const kind = path.endsWith('/_bulk') ? 'bulk' : path.endsWith('/_refresh') ? 'refresh' : 'request';
    // Count NDJSON frames, including metadata. A delete has no second frame.
    let frames = 0;
    if (kind === 'bulk' && typeof init?.body === 'string') {
      for (let i = init.body.indexOf('\n'); i !== -1; i = init.body.indexOf('\n', i + 1)) frames++;
    }
    const done = track(kind, kind === 'bulk' ? frames : 1);
    try {
      const pending = Reflect.apply(target, self, args);
      pending.then((r) => done(!r.ok), done);
      return pending;
    } catch (error) {
      done(error);
      throw error;
    }
  },
});

let records = 0;
const timer = setInterval(() => {
  const sample = { time: Date.now(), usage: process.cpuUsage(), observations, grants: grants() };
  observations = {};
  appendFileSync(output, JSON.stringify(sample) + '\n', { mode: 0o600 });
  if (++records >= 7200) clearInterval(timer);
}, 1000);
timer.unref();
