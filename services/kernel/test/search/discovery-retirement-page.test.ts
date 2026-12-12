import { expect, test } from 'bun:test';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { createPool, withQueryAccounting } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { admitSearchTurn, discoveryConsumer, type DiscoveryGeneration } from '../../src/search/generations.ts';
import { discoveryIndexName } from '../../src/search/indices.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { retireDiscovery } from '../../src/search/runner.ts';

// Only physical identity and loss of the engine reply are scripted. The generation,
// advisory lock, owner checks, per-row triggers and cleanup use the native database.
function fixture() {
  const url = process.env.DATABASE_URL;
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
      kinds: ['account', 'schema:Book'],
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
  async function seed(size: number, accountAt = -1) {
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
       SELECT $1,1,(n-1)::integer,id,CASE WHEN n-1=$3::integer THEN 'account' ELSE 'schema:Book' END,true
       FROM unnest($2::uuid[]) WITH ORDINALITY AS t(id,n)`,
      [prefix, ids, accountAt],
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
