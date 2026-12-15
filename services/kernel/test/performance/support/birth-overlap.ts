import type { Pool, PoolClient } from 'pg';

// A disposable database supplies real command snapshots. Stop the first two
// non-replay transactions before COMMIT. A blocked second command can miss
// the rendezvous. Keep that pair out of the conditional intersection table.
type Held = {
  side: number;
  xid: string;
  schema: string;
  relation: string;
  node: number;
  page: number | null;
};
type Change = { xid: string; node: number; page: number };
type Pair = {
  pids: number[];
  release: PromiseWithResolvers<void>;
  held?: Held[];
  error?: unknown;
  closed: boolean;
};

async function predicates(observer: Pool, pids: number[]) {
  const { rows } = await observer.query<Held>(
    `
    SELECT array_position($1::integer[], a.pid) AS side, a.backend_xid::text AS xid,
      n.nspname AS schema,c.relname AS relation, c.relfilenode::int AS node,l.page
    FROM pg_stat_activity a
    JOIN pg_locks l ON l.pid=a.pid AND l.mode='SIReadLock'
    JOIN pg_class c ON c.oid=l.relation
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE a.pid=ANY($1) AND a.datname=current_database() AND l.database=a.datid AND l.tuple IS NULL
       AND a.backend_xid IS NOT NULL AND c.relfilenode<>0`,
    [pids],
  );
  if (new Set(rows.map((row) => row.xid)).size !== 2 || new Set(rows.map((row) => row.side)).size !== 2)
    throw new Error('Expected two distinct pending writers');
  return rows;
}

async function touched(observer: Pool, start: string, held: Held[]) {
  const { rows } = await observer.query<Change>(
    `
    SELECT DISTINCT xid::text AS xid, relfilenode::int AS node,relblocknumber::int AS page
    FROM pg_get_wal_block_info($1,pg_current_wal_flush_lsn(),false)
    WHERE reldatabase=(SELECT oid FROM pg_database WHERE datname=current_database())
       AND relforknumber=0 AND xid::text=ANY($2::text[]) AND
       ((resource_manager='Btree' AND record_type ~ '^(INSERT_LEAF|SPLIT_)')
         OR (resource_manager IN ('Heap','Heap2') AND record_type ~ '^(INSERT|UPDATE|MULTI_INSERT|DELETE|HOT_UPDATE)'))`,
    [start, [...new Set(held.map((row) => row.xid))]],
  );
  const sides = [new Set<string>(), new Set<string>()];
  const shared = new Set<string>();
  for (const read of held) {
    const match = (row: Change) => read.node === row.node && (read.page === null || read.page === row.page);
    const name = read.schema + '.' + read.relation + (read.page === null ? ':relation' : ':page');
    if (rows.some((row) => row.xid !== read.xid && match(row))) sides[read.side - 1]!.add(name);
    if (
      held.some(
        (other) =>
          other.xid !== read.xid &&
          other.node === read.node &&
          (read.page === null || other.page === null || read.page === other.page),
      )
    )
      shared.add(name);
  }
  return {
    first: [...sides[0]!].sort(),
    second: [...sides[1]!].sort(),
    shared: [...shared].sort(),
    changes: new Set(rows.map((row) => row.xid)).size,
  };
}

export async function measureBirthOverlap(
  pool: Pool,
  observer: Pool,
  count: number,
  prepare: (round: number) => Promise<{
    placement: 'any' | 'near' | 'far';
    submit(side: number): Promise<{ retries: number; home: number }>;
  }>,
) {
  await observer.query('CREATE EXTENSION IF NOT EXISTS pg_walinspect');
  const known = new WeakSet<PoolClient>();
  let active: Pair | undefined;
  const acquire = (client: PoolClient) => {
    if (known.has(client)) return;
    known.add(client);
    const original = client.query;
    let serializable = false;
    client.query = ((...args: unknown[]) => {
      const dispatch = () => Reflect.apply(original, client, args);
      // The bounded command checkout attaches query_timeout to bare SQL.
      const input = args[0] as string | { text?: string };
      const text = typeof input === 'string' ? input : input.text;
      if (text === 'BEGIN ISOLATION LEVEL SERIALIZABLE') serializable = true;
      if (text === 'ROLLBACK') serializable = false;
      if (!serializable || text !== 'COMMIT') return dispatch();
      serializable = false;
      const pair = active;
      if (!pair || pair.closed) return dispatch();
      const pid = (client as PoolClient & { processID: number }).processID;
      if (!Number.isSafeInteger(pid)) throw new Error('Missing native backend');
      pair.pids.push(pid);
      if (pair.pids.length === 2) {
        pair.closed = true;
        void predicates(observer, pair.pids)
          .then(
            (rows) => {
              pair.held = rows;
            },
            (error) => {
              pair.error = error;
            },
          )
          .finally(() => pair.release.resolve());
      } else {
        const timer = setTimeout(() => {
          if (!pair.closed) {
            pair.closed = true;
            pair.release.resolve();
          }
        }, 65);
        void pair.release.promise.then(() => clearTimeout(timer));
      }
      return pair.release.promise.then(dispatch);
    }) as PoolClient['query'];
  };
  pool.on('acquire', acquire);
  try {
    let paired = 0;
    for (let round = 0; round < count; round++) {
      const { placement, submit } = await prepare(round);
      const {
        rows: [{ lsn }],
      } = await observer.query('SELECT pg_current_wal_insert_lsn()::text AS lsn');
      const pair: Pair = (active = { pids: [], release: Promise.withResolvers<void>(), closed: false });
      const finished = await Promise.allSettled([submit(0), submit(1)]);
      active = undefined;
      if (pair.error) throw pair.error;
      const visits = finished.map((item) => {
        if (item.status === 'rejected') throw item.reason;
        return item.value;
      });
      const [a, b] = visits;
      const summary = pair.held ? await touched(observer, lsn, pair.held) : null;
      if (summary?.changes === 2) paired++;
      console.info(
        'Birth overlap',
        JSON.stringify({
          round,
          placement,
          gap: Math.abs(a!.home - b!.home),
          distinct: a!.home !== b!.home,
          retries: a!.retries + b!.retries,
          arrived: pair.pids.length,
          ...summary,
        }),
      );
    }
    if (!paired) throw new Error('No observed pair wrote through both native backends');
  } finally {
    pool.off('acquire', acquire);
  }
}
