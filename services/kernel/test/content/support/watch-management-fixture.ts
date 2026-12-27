import type { Pool, PoolClient } from 'pg';
import viewCandidates from '../../../src/content/discussion-view-candidates.sql';
import type { Access } from '../../../src/request/access.ts';
import { ProblemError } from '../../../src/http/problem.ts';

type InterceptMode = 'pause' | 'fail';

export type WatchAccessCounts = Readonly<{ preparations: number; evaluations: number }>;

/** Count real Access preparations and evaluations around mounted watch requests. */
export function captureWatchAccess(access: Access) {
  const counts = { preparations: 0, evaluations: 0 };
  const originals = new Map<string, PropertyDescriptor | undefined>();
  const prepare = new Set(['prepareReadDecisions', 'prepare', 'preparePage']);
  const evaluate = new Set(['authorize', 'authorizePage', 'authorizeExplicit']);
  for (const name of [...prepare, ...evaluate]) {
    const original = Object.getOwnPropertyDescriptor(access, name);
    const method = (access as unknown as Record<string, unknown>)[name];
    if (typeof method !== 'function') continue;
    originals.set(name, original);
    Object.defineProperty(access, name, {
      configurable: true,
      writable: true,
      value: function (this: unknown, ...args: unknown[]) {
        if (prepare.has(name)) counts.preparations++;
        else counts.evaluations++;
        return Reflect.apply(method, this, args);
      },
    });
  }
  return {
    reset() {
      counts.preparations = 0;
      counts.evaluations = 0;
    },
    snapshot(): WatchAccessCounts {
      return { ...counts };
    },
    restore() {
      for (const [name, descriptor] of originals) {
        if (descriptor) Object.defineProperty(access, name, descriptor);
        else Reflect.deleteProperty(access, name);
      }
    },
  };
}

export function watchPageByteEvidence(page: unknown, serializedUtf8Bytes?: number) {
  const value = page as { items?: readonly unknown[] };
  const serialized = JSON.stringify(page);
  const retained = JSON.stringify(value.items ?? []);
  const copied = JSON.stringify(structuredClone(page));
  if (serialized === undefined || retained === undefined || copied === undefined)
    throw new TypeError('Watch page is not JSON serializable');
  return {
    materializedDtoBytes: Buffer.byteLength(serialized, 'utf8'),
    retainedItemBytes: Buffer.byteLength(retained, 'utf8'),
    copiedDtoBytes: Buffer.byteLength(copied, 'utf8'),
    serializedUtf8Bytes: serializedUtf8Bytes ?? Buffer.byteLength(serialized, 'utf8'),
  };
}

/** Pause or fail one native thread snapshot after earlier page rows have finished disclosure. */
export function interceptThreadSnapshot(pool: Pool, threadId: string, mode: InterceptMode) {
  const mutable = pool as unknown as { connect: (...args: unknown[]) => unknown };
  const original = mutable.connect.bind(pool);
  let entered!: () => void;
  let release!: () => void;
  let reached = false;
  let closed = false;
  const reachedSnapshot = new Promise<void>((resolve) => (entered = resolve));
  const resumed = new Promise<void>((resolve) => (release = resolve));

  mutable.connect = (...args) => {
    const connection = original(...args);
    if (args.length || !(connection instanceof Promise)) return connection;
    return connection.then((client: PoolClient) => {
      if (closed) return client;
      const query = client.query;
      client.query = new Proxy(query, {
        apply(target, thisArg, queryArgs) {
          const statement = queryArgs[0] as string | { text?: string; values?: readonly unknown[] };
          const sql = typeof statement === 'string' ? statement : (statement.text ?? '');
          const values =
            (Array.isArray(queryArgs[1]) ? queryArgs[1] : undefined) ??
            (typeof statement === 'string' ? undefined : statement.values) ??
            [];
          if (!closed && !reached && sql.includes('content.thread') && values.includes(threadId)) {
            reached = true;
            entered();
            if (mode === 'fail') return Promise.reject(new ProblemError('dependency_unavailable'));
            return resumed.then(() => Reflect.apply(target, thisArg, queryArgs));
          }
          return Reflect.apply(target, thisArg, queryArgs);
        },
      }) as typeof client.query;
      return client;
    });
  };

  return {
    reached: reachedSnapshot,
    release() {
      release();
    },
    restore() {
      if (closed) return;
      closed = true;
      release();
      mutable.connect = original;
    },
  };
}

/** Interleave a mounted request at its selected publication watch observation. */
export function interceptPublicationWatchRead(pool: Pool, policyId: string, occurrence: number, mode: InterceptMode) {
  return interceptWatchRead(pool, policyId, occurrence, mode, (sql) =>
    /\bFROM\s+content\.publication_watch\b/iu.test(sql),
  );
}

/** Stop after the event page has been released and before checking this reader's views. */
export function pauseDiscussionViewRead(pool: Pool, openingId: string) {
  return interceptWatchRead(pool, openingId, 1, 'pause', (sql) => sql === viewCandidates.sql);
}

function interceptWatchRead(
  pool: Pool,
  id: string,
  occurrence: number,
  mode: InterceptMode,
  matches: (sql: string) => boolean,
) {
  const mutable = pool as unknown as { connect: (...args: unknown[]) => unknown };
  const original = mutable.connect;
  const instrumented = new WeakSet<PoolClient>();
  let entered!: () => void;
  let release!: () => void;
  let matched = 0;
  let reached = false;
  let closed = false;
  const reachedSnapshot = new Promise<void>((resolve) => (entered = resolve));
  const resumed = new Promise<void>((resolve) => (release = resolve));

  mutable.connect = (...args) => {
    const connection = original.apply(pool, args);
    if (args.length || !(connection instanceof Promise)) return connection;
    return connection.then((client: PoolClient) => {
      if (closed || instrumented.has(client)) return client;
      instrumented.add(client);
      const query = client.query;
      client.query = new Proxy(query, {
        apply(target, thisArg, queryArgs) {
          const statement = queryArgs[0] as string | { text?: string; values?: readonly unknown[] };
          const sql = typeof statement === 'string' ? statement : (statement.text ?? '');
          const values =
            (Array.isArray(queryArgs[1]) ? queryArgs[1] : undefined) ??
            (typeof statement === 'string' ? undefined : statement.values) ??
            [];
          if (!closed && !reached && matches(sql) && values.includes(id)) {
            matched++;
            if (matched === occurrence) {
              reached = true;
              entered();
              if (mode === 'fail') return Promise.reject(new ProblemError('dependency_unavailable'));
              return resumed.then(() => Reflect.apply(target, thisArg, queryArgs));
            }
          }
          return Reflect.apply(target, thisArg, queryArgs);
        },
      }) as typeof client.query;
      return client;
    });
  };

  return {
    reached: reachedSnapshot,
    release() {
      release();
    },
    restore() {
      if (closed) return;
      closed = true;
      release();
      mutable.connect = original;
    },
  };
}

/** Count the mounted place lookups, policy disclosure and selected watch-key reads. */
export function capturePublicationWatchQueries(pool: Pool, placeId: string, policyId: string) {
  const zero = {
    placePolicyReads: 0,
    placePolicyRows: 0,
    policyPointReads: 0,
    policyPointRows: 0,
    selectedWatchReads: 0,
    selectedWatchRows: 0,
  };
  const counts = { ...zero };
  const mutable = pool as unknown as { connect: (...args: unknown[]) => unknown };
  const original = mutable.connect;
  const instrumented = new WeakSet<PoolClient>();
  let closed = false;
  mutable.connect = (...args) => {
    const connection = original.apply(pool, args);
    if (args.length || !(connection instanceof Promise)) return connection;
    return connection.then((client: PoolClient) => {
      if (closed || instrumented.has(client)) return client;
      instrumented.add(client);
      const query = client.query;
      client.query = new Proxy(query, {
        apply(target, thisArg, queryArgs) {
          const statement = queryArgs[0] as string | { text?: string; values?: readonly unknown[] };
          const sql = typeof statement === 'string' ? statement : (statement.text ?? '');
          const values =
            (Array.isArray(queryArgs[1]) ? queryArgs[1] : undefined) ??
            (typeof statement === 'string' ? undefined : statement.values) ??
            [];
          if (closed) return Reflect.apply(target, thisArg, queryArgs);
          const policy = /\b(?:FROM|JOIN)\s+content\.publication_policy\b/iu.test(sql);
          const placeRead = policy && values.includes(placeId);
          const policyRead = policy && values.includes(policyId);
          const watchRead = /\bFROM\s+content\.publication_watch\b/iu.test(sql) && values.includes(policyId);
          if (!placeRead && !policyRead && !watchRead) return Reflect.apply(target, thisArg, queryArgs);
          if (placeRead) counts.placePolicyReads++;
          if (policyRead) counts.policyPointReads++;
          if (watchRead) counts.selectedWatchReads++;
          const pending = Reflect.apply(target, thisArg, queryArgs) as Promise<{ rows?: readonly unknown[] }>;
          return pending.then((result) => {
            const rows = result.rows?.length ?? 0;
            if (placeRead) counts.placePolicyRows += rows;
            if (policyRead) counts.policyPointRows += rows;
            if (watchRead) counts.selectedWatchRows += rows;
            return result;
          });
        },
      }) as typeof client.query;
      return client;
    });
  };

  return {
    reset() {
      Object.assign(counts, zero);
    },
    snapshot() {
      return { ...counts };
    },
    restore() {
      if (closed) return;
      closed = true;
      mutable.connect = original;
    },
  };
}
