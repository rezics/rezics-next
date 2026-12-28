import { expect, test } from 'bun:test';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { createPool, withQueryAccounting } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { admitSearchTurn } from '../../src/search/search-turn.ts';
import { discoveryConsumer } from '../../src/search/generations.ts';
import { type DiscoveryGeneration } from '../../src/search/discovery-capability.ts';
import { tryLockDiscoveryPhysicalWriter } from '../../src/search/discovery-physical-admission.ts';
import { discoveryIndexName } from '../../src/search/indices.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { retireDiscovery } from '../../src/search/runner.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';

// Only physical identity and loss of the engine reply are scripted. The generation,
// advisory lock, owner checks, per-row triggers and cleanup use the native database.
function fixture(kinds = ['account', 'schema:Book'], url = process.env.DATABASE_URL) {
  if (!url) throw new Error('DATABASE_URL must name the check database');
  const pool = createPool(url, { max: 3 });
  const prefix = `retire-${crypto.randomUUID().slice(0, 8)}-`;
  function allocation(generation: number, state: string): DiscoveryGeneration {
    return {
      prefix,
      generation,
      uuid: crypto.randomUUID(),
      incarnation: crypto.randomUUID(),
      state,
      kinds,
      capability: null,
    };
  }
  const target = allocation(1, 'retiring');
  const active = allocation(2, 'active');
  const index = discoveryIndexName(prefix, 1);
  const consumer = discoveryConsumer(prefix, 1);
  const engine = {
    present: true,
    uuid: target.uuid,
    incarnation: target.incarnation,
    keep: false,
    lose: false,
    reads: 0,
    deletes: 0,
  };
  const search: OpenSearch = {
    async request<T>(method: string, path: string) {
      expect(path).toBe(`/${index}`);
      if (method === 'GET') {
        engine.reads++;
        if (!engine.present) return { status: 404, body: {} as T };
        const physical = {
          settings: { index: { uuid: engine.uuid } },
          mappings: { _meta: { incarnation: engine.incarnation } },
        };
        return { status: 200, body: { [index]: physical } as T };
      }
      expect(method).toBe('DELETE');
      engine.deletes++;
      if (!engine.keep) engine.present = false;
      if (engine.lose) throw new Error('lost engine reply');
      return { status: 200, body: { acknowledged: true } as T };
    },
    async bulk() {
      throw new Error('Retirement cannot publish');
    },
  };
  async function seed(size: number, accountAt: number | number[] = -1) {
    for (const generation of [target, active]) {
      await pool.query(
        `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,state,kinds,activated_at)
         VALUES ($1,$2,$3,$4,$5,$6,clock_timestamp()-interval '20 minutes')`,
        [prefix, generation.generation, generation.uuid, generation.incarnation, generation.state, generation.kinds],
      );
    }
    await pool.query(
      "INSERT INTO search.discovery_population(partition_no,prefix,generation,owner) VALUES (0,$1,1,'semantic')",
      [prefix],
    );
    await pool.query('INSERT INTO core.consumer_checkpoint(partition_no,consumer) VALUES (0,$1)', [consumer]);
    const ids = Array.from({ length: size }, (_, i) => newId(i));
    await pool.query(
      `INSERT INTO search.discovery_copy(prefix,generation,route,source_id,kind,settled)
       SELECT $1,1,(n-1)::integer,id,CASE WHEN n-1=ANY($3::integer[]) THEN 'account' ELSE 'schema:Book' END,true
       FROM unnest($2::uuid[]) WITH ORDINALITY AS t(id,n)`,
      [prefix, ids, Array.isArray(accountAt) ? accountAt : [accountAt]],
    );
    await pool.query(
      `INSERT INTO search.discovery_copy(prefix,generation,route,source_id,kind,settled)
       VALUES ($1,2,0,$2,'schema:Book',true)`,
      [prefix, ids[0]],
    );
  }
  async function snapshot() {
    const result = await pool.query(
      `SELECT state,
         (SELECT count(*)::int FROM search.discovery_copy WHERE prefix=$1 AND generation=1) AS old,
         (SELECT count(*)::int FROM search.discovery_copy WHERE prefix=$1 AND generation=2) AS live,
         (SELECT count(*)::int FROM search.discovery_population WHERE prefix=$1 AND generation=1) AS population,
         (SELECT count(*)::int FROM core.consumer_checkpoint WHERE consumer=$2) AS checkpoints,
         (SELECT sum(revision)::int FROM search.public_filter_repair_authority WHERE physical_target=$3) AS revisions
       FROM search.discovery_generation WHERE prefix=$1 AND generation=1`,
      [prefix, consumer, index],
    );
    return result.rows[0]!;
  }
  async function step(canDrain?: () => boolean) {
    const turn = admitSearchTurn();
    try {
      await retireDiscovery(pool, search, target, active, turn, canDrain);
    } finally {
      turn.close();
    }
  }
  async function close() {
    try {
      await pool.query('DELETE FROM search.discovery_copy WHERE prefix=$1', [prefix]);
      await pool.query('DELETE FROM search.discovery_population WHERE prefix=$1', [prefix]);
      await pool.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1', [consumer]);
      await pool.query('DELETE FROM search.discovery_generation WHERE prefix=$1', [prefix]);
      await pool.query('DELETE FROM search.public_filter_repair_authority WHERE physical_target=ANY($1::text[])', [
        [index, discoveryIndexName(prefix, 2)],
      ]);
    } finally {
      await pool.end();
    }
  }
  return { pool, prefix, engine, step, seed, close, snapshot };
}

test('a fresh physical observation gates every page and only the later empty page releases the checkpoint', async () => {
  const f = fixture();
  try {
    await f.seed(101);
    const before = await f.snapshot();
    f.engine.keep = true;
    await expect(f.step()).rejects.toThrow('physical copy remains');
    f.engine.keep = false;
    f.engine.lose = true;
    await expect(f.step()).rejects.toThrow('lost engine reply');
    expect(await f.snapshot()).toEqual(before);
    let deletes = 0;
    await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _args, dispatch) {
          if (sql.includes('DELETE FROM search.discovery_copy')) deletes++;
          return dispatch();
        },
      },
      f.step,
    );
    expect(deletes).toBe(1);
    expect(await f.snapshot()).toEqual({ ...before, old: 1, revisions: before.revisions + 100 });
    await f.step();
    expect(await f.snapshot()).toEqual({ ...before, old: 0, revisions: before.revisions + 101 });
    await f.step();
    expect(await f.snapshot()).toMatchObject({ old: 0, live: 1, population: 0, checkpoints: 0, state: 'retired' });
    expect(f.engine.deletes).toBe(2);
  } finally {
    await f.close();
  }
});

test('a second worker cannot pass custody and a lost commit reply replays only remaining keys', async () => {
  const f = fixture();
  try {
    await f.seed(120);
    const before = await f.snapshot();
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const first = withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _args, dispatch) {
          if (!sql.includes('DELETE FROM search.discovery_copy')) return dispatch();
          entered.resolve();
          await release.promise;
          await dispatch();
          throw new Error('lost locator reply');
        },
      },
      f.step,
    );
    // Run the competitor outside the first client's checkout and query meter.
    try {
      await Promise.race([entered.promise, first]);
      await f.step();
      expect(await f.snapshot()).toEqual(before);
    } finally {
      release.resolve();
      await expect(first).rejects.toThrow('lost locator reply');
    }
    expect(await f.snapshot()).toEqual({ ...before, old: 20, revisions: before.revisions + 100 });
    await f.step();
    expect(await f.snapshot()).toEqual({ ...before, old: 0, revisions: before.revisions + 120 });
  } finally {
    await f.close();
  }
});

test('a mixed page stops at the Account fence and preserves the following keys on failure', async () => {
  composeSearchNativePorts();
  const f = fixture();
  try {
    await f.seed(4, 1);
    await expect(
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _args, dispatch) {
            if (sql.includes('access.erasure_late_item')) throw new Error('unavailable Access evidence');
            return dispatch();
          },
        },
        f.step,
      ),
    ).rejects.toThrow('unavailable Access evidence');
    const pending = await f.pool.query(
      'SELECT route FROM search.discovery_copy WHERE prefix=$1 AND generation=1 ORDER BY route',
      [f.prefix],
    );
    expect(pending.rows.map((row) => row.route)).toEqual([1, 2, 3]);
    await f.step();
    expect(await f.snapshot()).toMatchObject({ old: 0, live: 1, population: 1, checkpoints: 1, state: 'retiring' });
  } finally {
    await f.close();
  }
});

test('grace, incarnation and a busy generation row each withhold the entire page', async () => {
  const f = fixture();
  try {
    await f.seed(3);
    const before = await f.snapshot();
    const touch = (ago: string) =>
      f.pool.query(
        'UPDATE search.discovery_generation SET activated_at=clock_timestamp()-$2::interval WHERE prefix=$1 AND generation=2',
        [f.prefix, ago],
      );
    await touch('0 minutes');
    await f.step();
    expect(f.engine.reads).toBe(0);
    await touch('20 minutes');
    const original = f.engine.incarnation;
    f.engine.incarnation = crypto.randomUUID();
    await expect(f.step()).rejects.toThrow('incarnation changed');
    f.engine.incarnation = original;
    f.engine.uuid = crypto.randomUUID();
    const guard = await f.pool.connect();
    try {
      await guard.query('BEGIN');
      await guard.query('SELECT FROM search.discovery_generation WHERE prefix=$1 AND generation=1 FOR UPDATE', [f.prefix]);
      await f.step();
      expect(await f.snapshot()).toEqual(before);
    } finally {
      await guard.query('ROLLBACK');
      guard.release();
    }
    await f.step();
    expect(f.engine.deletes).toBe(0);
    expect(await f.snapshot()).toMatchObject({ old: 0, live: 1, state: 'retiring' });
  } finally {
    await f.close();
  }
});

test('catch-up respects a pause, the absolute page cap and a fresh index observation on every page', async () => {
  const f = fixture();
  try {
    await f.seed(2501);
    f.engine.present = false;
    await f.step(() => false);
    expect(f.engine.reads).toBe(1);
    expect((await f.snapshot()).old).toBe(2401);
    await f.step(() => true);
    const pages = f.engine.reads - 1;
    // The dispatch budget may expire before the page cap on a loaded check host.
    expect(pages).toBeGreaterThanOrEqual(1);
    expect(pages).toBeLessThanOrEqual(24);
    expect(await f.snapshot()).toMatchObject({
      old: 2401 - pages * 100,
      live: 1,
      population: 1,
      checkpoints: 1,
      state: 'retiring',
    });
  } finally {
    await f.close();
  }
});

test('an Account encountered during catch-up waits for an ordinary turn', async () => {
  const f = fixture();
  try {
    await f.seed(103, 101);
    await f.step(() => true);
    expect(await f.snapshot()).toMatchObject({ old: 3, live: 1, state: 'retiring' });
  } finally {
    await f.close();
  }
});

test('a page boundary can split one routed source across kinds without consuming the next Account', async () => {
  const f = fixture(['account', 'schema:Book', 'schema:Person']);
  try {
    await f.seed(99);
    const [source, account] = [newId(99), newId(99)].sort();
    await f.pool.query(
      `INSERT INTO search.discovery_copy(prefix,generation,route,source_id,kind,settled)
       SELECT $1,g,99,id,kind,true
       FROM generate_series(1,2) g CROSS JOIN (VALUES
         ($2::uuid,'schema:Book'),($2::uuid,'schema:Person'),($3::uuid,'account')
       ) AS keys(id,kind)`,
      [f.prefix, source, account],
    );
    const before = await f.snapshot();
    await f.step();
    expect(await f.snapshot()).toEqual({ ...before, old: 2, live: 4, revisions: before.revisions + 100 });
    const tail = await f.pool.query(
      `SELECT source_id, kind FROM search.discovery_copy WHERE prefix=$1 AND generation=1
       ORDER BY route, source_id, kind`,
      [f.prefix],
    );
    expect(tail.rows).toEqual([
      { source_id: source, kind: 'schema:Person' },
      { source_id: account, kind: 'account' },
    ]);
  } finally {
    await f.close();
  }
});

test('a full retirement page bounds locator tuple reads with a large suffix and an equally large sibling', async () => {
  const f = fixture();
  try {
    await f.seed(6400);
    await f.pool.query(
      `INSERT INTO search.discovery_copy(prefix,generation,route,source_id,kind,settled)
       SELECT prefix,2,route,source_id,kind,settled FROM search.discovery_copy
       WHERE prefix=$1 AND generation=1 AND route>0`,
      [f.prefix],
    );
    const pages: { text: string; values: unknown[] }[] = [];
    await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, values, dispatch) {
          if (sql.includes('DELETE FROM search.discovery_copy')) pages.push({ text: sql, values: [...values] });
          return dispatch();
        },
      },
      f.step,
    );
    expect(pages).toHaveLength(1);
    const before = await f.snapshot();
    expect(before).toMatchObject({ state: 'retiring', old: 6300, live: 6400, checkpoints: 1 });

    // Replay the worker's actual statement on the next page under fresh custody.
    // Count only locator reads in this transaction and roll back the page and its cuts.
    const client = await f.pool.connect();
    try {
      await client.query('BEGIN');
      expect(await tryLockDiscoveryPhysicalWriter(client, discoveryIndexName(f.prefix, 1))).toBe(true);
      expect(f.engine.present).toBe(false);
      const page = await client.query(pages[0]!);
      expect(page.rows).toEqual([{ size: 100, removed: 100, mixed: null }]);
      const work = await client.query(
        `SELECT (seq_tup_read+idx_tup_fetch)::int AS visited, n_tup_del::int AS deleted
         FROM pg_stat_xact_user_tables WHERE relid='search.discovery_copy'::regclass`,
      );
      expect(work.rows[0]?.deleted).toBe(100);
      // One selection and one target lookup per key, with a second page of slack for each.
      expect(work.rows[0]?.visited).toBeLessThanOrEqual(400);
    } finally {
      try {
        await client.query('ROLLBACK');
      } finally {
        client.release();
      }
    }
    expect(await f.snapshot()).toEqual(before);
  } finally {
    await f.close();
  }
});

test('a missing response after a contiguous run consumes neither its Account nor later keys', async () => {
  composeSearchNativePorts();
  const f = fixture();
  try {
    await f.seed(100, [49, 50, 98]);
    const before = await f.snapshot();
    let opened = 0;
    const committed: number[] = [];
    let unlocked = false;
    await expect(
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, args, dispatch) {
            if (sql.includes('access.erasure_late_item')) opened++;
            const result = await dispatch();
            if (sql.includes('pg_advisory_unlock(')) unlocked = true;
            if (sql.includes('USING mixed_keys p')) {
              expect(unlocked).toBe(true);
              committed.push(Number(args[5]));
              if (committed.length === 4) throw new Error('lost mixed commit');
            }
            return result;
          },
        },
        f.step,
      ),
    ).rejects.toThrow('lost mixed commit');
    expect(opened).toBe(0);
    expect(committed).toEqual([16, 16, 15, 2]);
    expect(await f.snapshot()).toEqual({ ...before, old: 51, revisions: before.revisions + 49 });

    const order: string[] = [];
    await expect(
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, args, dispatch) {
            if (sql.includes('access.erasure_late_item')) {
              order.push('status');
              if (++opened === 2) throw new Error('second Account unavailable');
            }
            if (sql.includes('USING mixed_keys p')) order.push('run');
            if (sql.includes('DELETE FROM search.discovery_copy WHERE route=$1')) order.push(String(args[0]));
            return dispatch();
          },
        },
        f.step,
      ),
    ).rejects.toThrow('second Account unavailable');
    expect(order).toEqual(['status', '49', 'status']);
    expect(await f.snapshot()).toEqual({ ...before, old: 50, revisions: before.revisions + 50 });
    await f.step();
    expect(await f.snapshot()).toEqual({ ...before, old: 0, revisions: before.revisions + 100 });
    await f.step();
    expect(await f.snapshot()).toMatchObject({ state: 'retired', live: 1, population: 0, checkpoints: 0 });
  } finally {
    await f.close();
  }
});

test('a locked key withholds the whole first chunk before Access, even after the physical writer is released', async () => {
  composeSearchNativePorts();
  const f = fixture();
  try {
    await f.seed(100, 99);
    const before = await f.snapshot();
    const other = await f.pool.connect();
    let runs = 0;
    let statuses = 0;
    try {
      await other.query('BEGIN');
      await other.query(
        'SELECT FROM search.discovery_copy WHERE prefix=$1 AND generation=1 AND route=15 FOR UPDATE',
        [f.prefix],
      );
      await withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _args, dispatch) {
            if (sql.includes('access.erasure_late_item')) statuses++;
            if (sql.includes('USING mixed_keys p')) {
              runs++;
              expect(await tryLockDiscoveryPhysicalWriter(other, discoveryIndexName(f.prefix, 1))).toBe(true);
            }
            return dispatch();
          },
        },
        f.step,
      );
      expect([runs, statuses]).toEqual([1, 0]);
      expect(await f.snapshot()).toEqual(before);
    } finally {
      await other.query('ROLLBACK');
      other.release();
    }
    await f.step();
    expect(await f.snapshot()).toEqual({ ...before, old: 0, revisions: before.revisions + 100 });
  } finally {
    await f.close();
  }
});

test('a new kind inside the claimed range survives, including at a shared route and source', async () => {
  composeSearchNativePorts();
  const f = fixture(['account', 'schema:Book', 'schema:Person']);
  try {
    await f.seed(100, 49);
    const before = await f.snapshot();
    const other = await f.pool.connect();
    const sizes: number[] = [];
    try {
      await withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, args, dispatch) {
            if (sql.includes('USING mixed_keys p')) {
              if (!sizes.length) {
                await other.query(
                  `INSERT INTO search.discovery_copy(prefix,generation,route,source_id,kind,settled)
                   SELECT prefix,generation,route,source_id,'schema:Person',true FROM search.discovery_copy
                   WHERE prefix=$1 AND generation=1 AND route=7 AND kind='schema:Book'`,
                  [f.prefix],
                );
              }
              sizes.push(Number(args[5]));
            }
            return dispatch();
          },
        },
        f.step,
      );
    } finally {
      other.release();
    }
    expect(sizes).toEqual([16, 16, 15, 2, 16, 16, 16, 2]);
    expect(await f.snapshot()).toEqual({ ...before, old: 1, revisions: before.revisions + 101 });
    const tail = await f.pool.query(
      'SELECT route,kind FROM search.discovery_copy WHERE prefix=$1 AND generation=1',
      [f.prefix],
    );
    expect(tail.rows).toEqual([{ route: 7, kind: 'schema:Person' }]);
  } finally {
    await f.close();
  }
});

test('real late-item resolution must commit before its Account or the next run can leave', async () => {
  composeSearchNativePorts();
  // Erasure records are durable. Keep the real Access command and its event in a disposable clone.
  const db = await openIsolatedDatabase();
  const f = fixture(undefined, db.url);
  try {
    // startWorker provides the ring for the attributed Access resolution command.
    configureTestReceiptKeys(f.pool);
    await f.seed(300, 149);
    const account = (await f.pool.query<{ source_id: string }>(
      "SELECT source_id FROM search.discovery_copy WHERE prefix=$1 AND generation=1 AND kind='account'",
      [f.prefix],
    )).rows[0]!.source_id;
    await f.pool.query(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES(149,$1,'actor','deleted',$1)",
      [account],
    );
    await f.pool.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES(149,$1,1,now())', [account]);
    const before = await f.snapshot();
    await f.step();
    expect(await f.snapshot()).toEqual({ ...before, old: 200, revisions: before.revisions + 100 });

    const witness = await f.pool.connect();
    try {
      // An independent checkout must see the committed resolution before the Account delete is sent.
      const barrier = async () =>
        (await witness.query(
          `SELECT resolved_at IS NOT NULL AS resolved,
             EXISTS (SELECT FROM search.discovery_erasure WHERE route=149 AND account_id=$1) AS fenced,
             EXISTS (SELECT FROM search.discovery_copy WHERE prefix=$3 AND generation=1 AND route=149
                     AND source_id=$1 AND kind='account') AS present,
             (SELECT count(*)::int FROM search.discovery_copy
              WHERE prefix=$3 AND generation=1 AND route>149) AS tail
           FROM access.erasure_late_item
           WHERE route=149 AND account_id=$1 AND participant='search' AND locator=$2`,
          [account, `discovery:${f.prefix}:1:${f.engine.uuid}`, f.prefix],
        )).rows;
      const runs: number[] = [];
      let statuses = 0;
      let registered = 0;
      let updated = 0;
      let deleted = 0;
      const step = () =>
        withQueryAccounting(
          {
            connection: (dispatch) => dispatch(),
            async query(sql, args, dispatch) {
              if (sql.includes('FROM access.erasure e') && sql.includes('access.erasure_late_item')) statuses++;
              if (sql.includes('USING mixed_keys p')) runs.push(Number(args[5]));
              if (sql.includes('DELETE FROM search.discovery_copy WHERE route=$1')) {
                expect(args).toEqual([149, account, f.prefix, 1, 'account']);
                expect(await barrier()).toEqual([{ resolved: true, fenced: true, present: true, tail: 150 }]);
                deleted++;
              }
              const result = await dispatch();
              if (sql.includes('INSERT INTO access.erasure_late_item')) {
                expect((result as { rowCount: number }).rowCount).toBe(registered === 0 ? 1 : 0);
                registered++;
              }
              if (sql.includes('UPDATE access.erasure_late_item')) {
                expect((result as { rows: unknown[] }).rows).toEqual([{ changed: true }]);
                updated++;
                if (updated === 1) throw new Error('interrupted after late update');
              }
              return result;
            },
          },
          f.step,
        );
      await expect(step()).rejects.toThrow('interrupted after late update');
      expect([statuses, registered, updated, deleted]).toEqual([1, 1, 1, 0]);
      expect(runs).toEqual([16, 16, 15, 2]);
      expect(await barrier()).toEqual([{ resolved: false, fenced: true, present: true, tail: 150 }]);
      expect(await f.snapshot()).toEqual({ ...before, old: 151, revisions: before.revisions + 149 });

      await step();
      expect([statuses, registered, updated, deleted]).toEqual([2, 2, 2, 1]);
      expect(runs.slice(4)).toEqual([16, 16, 16, 16, 16, 16, 3]);
      expect(await barrier()).toEqual([{ resolved: true, fenced: true, present: false, tail: 51 }]);
      expect(await f.snapshot()).toEqual({ ...before, old: 51, revisions: before.revisions + 249 });
    } finally {
      witness.release();
    }
    await f.step();
    expect(await f.snapshot()).toEqual({ ...before, old: 0, revisions: before.revisions + 300 });
    await f.step();
    expect(await f.snapshot()).toMatchObject({ state: 'retired', live: 1, population: 0, checkpoints: 0 });
  } finally {
    try {
      await f.close();
    } finally {
      await db.close();
    }
  }
}, 30_000);

test('a held seventeenth key vetoes its pair, and the fresh retry keeps the Account behind both', async () => {
  composeSearchNativePorts();
  const f = fixture();
  try {
    await f.seed(67, 17);
    const before = await f.snapshot();
    const sizes: number[] = [];
    let status = 0;
    const step = () =>
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          query(sql, args, dispatch) {
            if (sql.includes('USING mixed_keys p')) sizes.push(Number(args[5]));
            if (sql.includes('access.erasure_late_item')) {
              expect(sizes).toEqual([15, 2, 2]);
              status++;
            }
            return dispatch();
          },
        },
        f.step,
      );
    const competitor = await f.pool.connect();
    try {
      await competitor.query('BEGIN');
      await competitor.query(
        'SELECT FROM search.discovery_copy WHERE prefix=$1 AND generation=1 AND route=16 FOR UPDATE',
        [f.prefix],
      );
      await step();
      expect(status).toBe(0);
      expect(sizes).toEqual([15, 2]);
      expect(await f.snapshot()).toEqual({ ...before, old: 52, revisions: before.revisions + 15 });
    } finally {
      try {
        await competitor.query('ROLLBACK');
      } finally {
        competitor.release();
      }
    }
    await step();
    expect(status).toBe(1);
    expect(sizes).toEqual([15, 2, 2, 16, 16, 15, 2]);
    expect(await f.snapshot()).toEqual({ ...before, old: 0, revisions: before.revisions + 67 });
    await f.step();
    expect(await f.snapshot()).toMatchObject({ state: 'retired', live: 1, checkpoints: 0, population: 0 });
  } finally {
    await f.close();
  }
});
