import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolClient } from 'pg';

type Visit = {
  family: 'forum' | 'wiki';
  started: number;
  elapsed: number;
  status: number;
  closed: boolean;
  intervals: QueryIntervals;
  groups: Map<string, number>;
  operations: Map<string, number>;
  permits: boolean[];
};

// A group describes the first matching SQL template. Never retain SQL, operands or identifiers.
function group(text: string) {
  if (/^\s*(?:BEGIN|COMMIT|ROLLBACK|SET|SAVEPOINT|RELEASE)\b/i.test(text)) return 'transaction';
  return (
    /\b(access|account|auth|content|reaction|semantic|route|rating|community|realm|presentation|identity|taxonomy|social)\./i
      .exec(text)?.[1]
      ?.toLowerCase() ?? 'other'
  );
}

// One fixed label per dispatch. A join contributes only its first recognised relation.
// Keep control and clock reads visible even when they name no application schema.
function operation(text: string) {
  const control = /^\s*(BEGIN|COMMIT|ROLLBACK|SET|SAVEPOINT|RELEASE)\b/i.exec(text);
  if (control) return control[1]!.toLowerCase();
  const relation =
    /\b(core\.partition|access\.(?:account|erasure|membership|resource_role_grant|resource_grant|role|session|lifecycle_coordination)|community\.(?:realm|realm_revision|ban|membership)|content\.(?:post|thread|revision|publication_policy|reaction|watch|board)|semantic\.(?:subject|revision|fact|candidate|redirect|adoption|outbound_link|inbound_link|retraction|record_lifecycle|statement_disclosure|hidden_candidate))\b/i.exec(
      text,
    );
  if (relation) return relation[1]!.toLowerCase();
  if (/\b(?:clock_timestamp|statement_timestamp|transaction_timestamp|now)\s*\(/i.test(text)) return 'clock';
  if (/\bset_config\s*\(/i.test(text)) return 'settings';
  return 'unclassified';
}

/** Integrate pg dispatch to settlement once over overlapping branches of the same HTTP read. */
export class QueryIntervals {
  count = 0;
  outstanding = 0;
  runs = 0;
  busy = 0;
  sum = 0;
  peak = 0;
  private opened = 0;
  private closed = false;
  begin(now: number) {
    if (this.outstanding++ === 0) {
      this.opened = now;
      this.runs++;
    }
    this.count++;
    this.peak = Math.max(this.peak, this.outstanding);
    let ended = false;
    return (end: number) => {
      if (ended || this.closed) return;
      ended = true;
      this.sum += end - now;
      if (--this.outstanding === 0) this.busy += end - this.opened;
    };
  }
  close(now: number) {
    if (!this.closed && this.outstanding) this.busy += now - this.opened;
    this.closed = true;
  }
}

function summary(rows: Visit[]) {
  const complete = rows.filter((r) => r.closed);
  function sizes(read: (r: Visit) => number) {
    const sorted = complete.map(read).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const at = (fraction: number) => Math.round(100 * sorted[Math.ceil(sorted.length * fraction) - 1]!) / 100;
    return [at(0.5), at(0.95)];
  }
  const totals = new Map<string, number>();
  const operations = new Map<string, number>();
  const permits = { clear: 0, pending: 0, entered: 0, left: 0, incomplete: 0 };
  for (const row of complete) {
    if (row.permits.length !== 2) permits.incomplete++;
    else if (row.permits[0]) permits[row.permits[1] ? 'pending' : 'left']++;
    else permits[row.permits[1] ? 'entered' : 'clear']++;
  }
  for (const row of complete)
    for (const [key, count] of row.operations) operations.set(key, (operations.get(key) ?? 0) + count);
  for (const { groups } of complete) for (const [key, count] of groups) totals.set(key, (totals.get(key) ?? 0) + count);
  // Preserve the pairing. Subtracting independent percentiles can price a visit
  // that never occurred. Unknown or failed responses never become successes.
  const target = rows[0]?.family === 'forum' ? 150 : 100;
  const within = [1, 0.5, 0.25, 0.125, 0].map(
    (retained) =>
      complete.filter(
        ({ status, elapsed, intervals }) =>
          status === 200 && !intervals.outstanding && elapsed - (1 - retained) * intervals.busy <= target,
      ).length,
  );
  return {
    within,
    started: rows.length,
    finished: complete.length,
    ok: complete.filter((r) => r.status === 200).length,
    pendingAtReturn: complete.filter((r) => r.intervals.outstanding > 0).length,
    elapsedMs: sizes((r) => r.elapsed),
    busyMs: sizes((r) => r.intervals.busy),
    outsideMs: sizes((r) => r.elapsed - r.intervals.busy),
    settledMs: sizes((r) => r.intervals.sum),
    calls: sizes((r) => r.intervals.count),
    runs: sizes((r) => r.intervals.runs),
    peak: sizes((r) => r.intervals.peak),
    groups: Object.fromEntries(totals),
    operations: Object.fromEntries(operations),
    ...(rows[0]?.family === 'forum' ? { permits } : {}),
  };
}

export function observeProductReads() {
  const current = new AsyncLocalStorage<Visit>();
  const rows: Visit[] = [];
  let active = false;
  function connect(client: PoolClient) {
    const query = client.query;
    client.query = ((...args: unknown[]) => {
      const row = current.getStore();
      if (!row || row.closed) return Reflect.apply(query, client, args);
      const input = args[0];
      const text =
        typeof input === 'string'
          ? input
          : input && typeof input === 'object' && 'text' in input && typeof input.text === 'string'
            ? input.text
            : '';
      const key = group(text);
      const label = operation(text);
      row.operations.set(label, (row.operations.get(label) ?? 0) + 1);
      row.groups.set(key, (row.groups.get(key) ?? 0) + 1);
      const end = row.intervals.begin(performance.now());
      // Only the two pending bits from this diagnostic's signed discussion read.
      // Never retain the actor, the last posting time, or the driver's result.
      const permit =
        row.family === 'forum' &&
        text.includes('FROM content.publication_slow_actor') &&
        text.includes('FROM content.publication_slow_permit');
      const recordPermit = (result: unknown) => {
        const pending = (result as { rows?: { pending?: unknown }[] } | undefined)?.rows?.[0]?.pending;
        if (!row.closed && typeof pending === 'boolean') row.permits.push(pending);
      };
      try {
        const callback = args.at(-1);
        if (typeof callback === 'function') {
          args[args.length - 1] = function (this: unknown, ...result: unknown[]) {
            end(performance.now());
            if (permit && !result[0]) recordPermit(result[1]);
            return Reflect.apply(callback, this, result);
          };
          return Reflect.apply(query, client, args);
        }
        const result = Reflect.apply(query, client, args);
        if (permit && result && typeof result.then === 'function')
          return result.then(
            (value: unknown) => {
              end(performance.now());
              recordPermit(value);
              return value;
            },
            (error: unknown) => {
              end(performance.now());
              throw error;
            },
          );
        if (result && typeof result.finally === 'function') return result.finally(() => end(performance.now()));
        end(performance.now());
        return result;
      } catch (error) {
        end(performance.now());
        throw error;
      }
    }) as PoolClient['query'];
  }
  return {
    attach(pool: Pool) {
      pool.on('connect', connect);
      return async (request: Request, handle: () => Response | Promise<Response>) => {
        if (!active) return handle();
        const path = new URL(request.url).pathname;
        const family =
          path === '/v1/pages:read' ? 'wiki' : /^\/v1\/threads\/[^/]+\/reading-page$/.test(path) ? 'forum' : undefined;
        if (!family) return handle();
        const visit: Visit = {
          family,
          started: performance.now(),
          elapsed: 0,
          status: 0,
          closed: false,
          intervals: new QueryIntervals(),
          groups: new Map(),
          operations: new Map(),
          permits: [],
        };
        rows.push(visit);
        try {
          const response = await current.run(visit, handle);
          visit.status = response.status;
          return response;
        } finally {
          const now = performance.now();
          visit.intervals.close(now);
          visit.elapsed = now - visit.started;
          visit.closed = true;
        }
      };
    },
    start() {
      active = true;
    },
    finish() {
      active = false;
      return {
        forum: summary(rows.filter((r) => r.family === 'forum')),
        wiki: summary(rows.filter((r) => r.family === 'wiki')),
      };
    },
  };
}
