import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createPool } from '../../src/database/pool.ts';
import { noEffect, runCommand } from '../../src/command/command.ts';
import type { IndexAction } from '../../src/search/document.ts';
import {
  settleTypeCollectionRank,
  typeCollectionRankEffect,
} from '../../src/search/type-collection-rank-settlement.ts';
import {
  compareScopeOrderedTuple,
  scopeOrderedNameKey,
  type ScopeNameSortTuple,
  type ScopeCollectionsSortTuple,
} from '../../src/search/scope-ordered.ts';
import {
  isTypeCollectionRankCurrent,
  readTypeCollectionRank,
  type TypeCollectionRankCut,
} from '../../src/search/type-collection-rank.ts';
import afterSql from '../../src/search/type-collection-rank-after.sql';
import cutSql from '../../src/search/type-collection-rank-cut.sql';
import nameFirstSql from '../../src/search/type-name-rank-first.sql';
import nameAfterSql from '../../src/search/type-name-rank-after.sql';
import firstSql from '../../src/search/type-collection-rank-first.sql';
import { observeSql, type SqlExecution } from '../content/support/sql-observer.ts';
import { explainPlanEntries, walkPlanTree } from '../support/growth-plan-walk.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const movie = 'schema:Movie';
const tv = 'schema:TVSeries';
const kinds = [movie, tv];
const names = ['', 'A', 'e\u0301', 'é', '雪', '😀', '\u{10FFFF}', null];
const limit = 7;

function tuple(ordinal: number, lane: number): [number, string | null, string] {
  const id = `018f1000-0000-7000-8000-001${lane}${ordinal.toString(16).padStart(8, '0')}`;
  return [ordinal % 11, names[(ordinal + lane) % names.length]!, id];
}

async function fixture() {
  const pool = createPool(databaseUrl!);
  const target = `growth-${crypto.randomUUID().slice(0, 8)}-subjects-g1`;
  const incarnation = crypto.randomUUID();
  const binding = [target, incarnation];
  const read = (
    types: string[],
    cut?: TypeCollectionRankCut,
    after?: ScopeCollectionsSortTuple | ScopeNameSortTuple,
    order: 'name' | 'collections' = 'collections',
  ) =>
    readTypeCollectionRank(pool, {
      physicalTarget: target,
      incarnation,
      types,
      order,
      limit,
      deadline: Date.now() + 15_000,
      ...(cut && after ? { continuation: { cut, after } } : {}),
    });
  const header = async (type: string) => {
    await pool.query(
      'INSERT INTO search.type_collection_rank_publication(physical_target,incarnation,subject_type,ready) VALUES ($1,$2,$3,true)',
      [...binding, type],
    );
  };
  const insert = async (type: string, lane: number, start: number, end: number) => {
    if (start === end) return;
    const tuples = Array.from({ length: end - start }, (_, i) => tuple(start + i, lane));
    await pool.query(
      `WITH appended AS (
         INSERT INTO search.type_collection_rank_key(physical_target,incarnation,subject_type,subject,count_key,name_key,security_revision)
         SELECT $1,$2,$3,id,count_key,name_key,17 FROM unnest($4::uuid[],$5::int[],$6::bytea[]) k(id,count_key,name_key)
       ) UPDATE search.type_collection_rank_publication SET revision=DEFAULT
           WHERE partition_no=0 AND (physical_target,incarnation,subject_type)=($1,$2,$3)`,
      [
        ...binding,
        type,
        tuples.map((x) => x[2]),
        tuples.map((x) => -x[0]),
        tuples.map((x) => scopeOrderedNameKey(x[1])),
      ],
    );
  };
  const close = async () => {
    try {
      await pool.query(
        'DELETE FROM search.type_collection_rank_key WHERE physical_target=$1 AND incarnation=$2',
        binding,
      );
      await pool.query(
        'DELETE FROM search.type_collection_rank_publication WHERE physical_target=$1 AND incarnation=$2',
        binding,
      );
    } finally {
      await pool.end();
    }
  };
  return { pool, target, incarnation, binding, read, header, insert, close };
}

function isStatement(record: SqlExecution, query: { sql: string }): boolean {
  return record.statement.startsWith(query.sql.replace(/[;\s]+$/, ''));
}

async function plan(pool: Pool, execution: SqlExecution, nativeIndex: string, after: boolean) {
  const result = await pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${execution.statement}`, [
    ...execution.parameters,
  ]);
  const root = explainPlanEntries(result.rows[0]!['QUERY PLAN'])[0]!.plan;
  const nodes = Array.from(walkPlanTree(root), ({ node }) => node);
  const index = nodes.find((n) => n['Index Name'] === nativeIndex);
  expect(index).toBeDefined();
  expect(nodes.some((n) => n['Node Type'] === 'Seq Scan')).toBe(false);
  for (const node of nodes) expect(Number(node['Rows Removed by Filter'] ?? 0)).toBe(0);
  const condition = String(index!['Index Cond']);
  for (const column of ['partition_no', 'physical_target', 'incarnation', 'subject_type'])
    expect(condition).toContain(column);
  if (after)
    expect(condition).toContain(
      nativeIndex === 'type_collection_rank_name_page'
        ? 'ROW(name_key, subject) >'
        : 'ROW(count_key, name_key, subject) >',
    );
  const rows = Number(index!['Actual Rows']) * Number(index!['Actual Loops']);
  const blocks = Number(root['Shared Hit Blocks']) + Number(root['Shared Read Blocks']);
  expect(blocks).toBeLessThanOrEqual(24);
  return { rows, blocks };
}

test('an exact type seek and the Movie/TV merge bound first and deep raw work across matching and unrelated growth', async () => {
  const f = await fixture();
  const trace = observeSql(f.pool);
  try {
    for (const type of [...kinds, 'schema:Book']) await f.header(type);
    let matching = 0;
    let unrelated = 0;
    const samples = [];
    for (const [nextMatching, nextUnrelated] of [
      [64, 1024],
      [64, 8192],
      [2048, 8192],
      [8192, 16384],
    ] as const) {
      for (const [lane, type] of kinds.entries()) await f.insert(type, lane, matching, nextMatching);
      await f.insert('schema:Book', 2, unrelated, nextUnrelated);
      await f.pool.query(
        `INSERT INTO search.type_collection_rank_publication(physical_target,incarnation,subject_type,ready)
         SELECT $1,$2,'noise:'||n,true FROM generate_series($3::integer,$4::integer) n`,
        [...f.binding, unrelated + 1, nextUnrelated],
      );
      await f.pool.query('ANALYZE search.type_collection_rank_publication');
      await f.pool.query('ANALYZE search.type_collection_rank_key');
      matching = nextMatching;
      unrelated = nextUnrelated;
      for (const types of [[movie], [tv, movie]]) {
        const ordered = types.flatMap((type) =>
          Array.from({ length: matching }, (_, i) => tuple(i, kinds.indexOf(type))),
        );
        for (const order of ['name', 'collections'] as const) {
          const orderedKeys =
            order === 'name' ? ordered.map(([, name, id]): [string | null, string] => [name, id]) : ordered;
          orderedKeys.sort((a, b) => compareScopeOrderedTuple(order, a, b));
          const first = order === 'name' ? nameFirstSql : firstSql;
          const after = order === 'name' ? nameAfterSql : afterSql;
          let cut: TypeCollectionRankCut | undefined;
          for (const start of [0, Math.floor(ordered.length * 0.9)]) {
            const before = trace.records.length;
            const result = await f.read(types, cut, orderedKeys[start - 1], order);
            if (result.state !== 'ready') throw new Error(`Missing rank publication at ${start}: ${result.state}`);
            cut = result.cut;
            expect(result.hits.map((hit) => hit.sort)).toEqual(orderedKeys.slice(start, start + limit));
            expect(result.hits.every((hit) => hit.securityRevision === 17 && hit.index === f.target)).toBe(true);
            const available = ordered.length - start;
            expect(result.exhausted).toBe(available <= limit);
            const reads = trace.records
              .slice(before)
              .filter((row) => [cutSql, first, after].some((query) => isStatement(row, query)));
            expect(reads).toHaveLength(types.length + 1);
            expect(isStatement(reads[0]!, cutSql)).toBe(true);
            expect(reads.slice(1).every((row) => isStatement(row, start === 0 ? first : after))).toBe(true);
            const header = await plan(f.pool, reads[0]!, 'type_collection_rank_publication_pkey', false);
            expect(header.rows).toBe(types.length);
            const scans = [];
            for (const read of reads.slice(1)) {
              const scan = await plan(
                f.pool,
                read,
                order === 'name' ? 'type_collection_rank_name_page' : 'type_collection_rank_page',
                start > 0,
              );
              expect(scan.rows).toBeLessThanOrEqual(limit + 1);
              scans.push(scan);
            }
            expect(scans.reduce((total, scan) => total + scan.rows, 0)).toBe(result.examined);
            samples.push({ order, matching, unrelated, streams: types.length, start, header, scans });
          }
        }
      }
    }
    console.info('Native type Collection rank seeks', JSON.stringify(samples));
  } finally {
    await trace.close();
    await f.close();
  }
}, 180_000);

test('rank pagination observes one publication cut and rejects stale, absent, withdrawn or replaced streams', async () => {
  const f = await fixture();
  const trace = observeSql(f.pool);
  try {
    await f.header(movie);
    expect(await f.read(kinds)).toEqual({ state: 'unavailable' });
    await f.header(tv);
    const empty = await f.read(kinds);
    expect(empty).toMatchObject({ state: 'ready', exhausted: true, hits: [], examined: 0 });
    for (const [lane, type] of kinds.entries()) await f.insert(type, lane, 0, 12);
    const ordered = kinds.flatMap((_, lane) => Array.from({ length: 12 }, (_, i) => tuple(i, lane)));
    ordered.sort((a, b) => compareScopeOrderedTuple('collections', a, b));
    const initial = await f.read(kinds);
    if (initial.state !== 'ready') throw new Error('Missing first rank publication');
    expect(initial.hits.map((hit) => hit.sort)).toEqual(ordered.slice(0, limit));
    const seen = initial.hits.map((hit) => hit.sort);
    while (seen.length < ordered.length) {
      const page = await f.read(kinds, initial.cut, seen.at(-1)!);
      if (page.state !== 'ready' || !page.hits.length) throw new Error('Early end of the rank publication');
      seen.push(...page.hits.map((hit) => hit.sort));
    }
    expect(seen).toEqual(ordered);
    expect(await f.read(kinds, initial.cut, seen.at(-1)!)).toMatchObject({ state: 'ready', exhausted: true, hits: [] });
    const after = initial.hits.at(-1)!.sort;
    const freeze = trace.hold({ statement: trace.records.find((row) => isStatement(row, cutSql))!.statement }, 'after');
    const second = f.read([tv, movie], initial.cut, after);
    try {
      await Promise.race([
        freeze.entered,
        second.then(() => {
          throw new Error('Rank header did not precede both streams');
        }),
      ]);
      await f.pool.query(
        `WITH withdrawn AS (
           DELETE FROM search.type_collection_rank_key WHERE (physical_target,incarnation,subject_type)=($1,$2,$3)
         ) UPDATE search.type_collection_rank_publication SET revision=DEFAULT
             WHERE (physical_target,incarnation,subject_type)=($1,$2,$3)`,
        [...f.binding, tv],
      );
    } finally {
      freeze.release();
    }
    const secondPage = await second;
    if (secondPage.state !== 'ready') throw new Error('Incoherent rank snapshot');
    expect(secondPage.hits.map((hit) => hit.sort)).toEqual(ordered.slice(limit, limit * 2));
    expect(await f.read(kinds, initial.cut, after)).toEqual({ state: 'changed' });
    expect(await f.read([movie], initial.cut, after)).toEqual({ state: 'changed' });
    expect(await f.read(kinds, { ...initial.cut, incarnation: 'replaced' }, after)).toEqual({ state: 'changed' });
    const movies = await f.read([movie]);
    if (movies.state !== 'ready') throw new Error('Missing Movie publication');
    // A TV count change does not restart Movie-only traversal.
    await f.insert(tv, 1, 0, 1);
    const moviesAfter = await f.read([movie], movies.cut, movies.hits.at(-1)!.sort);
    expect(moviesAfter).toMatchObject({ state: 'ready', exhausted: true });
    const latest = await f.read(kinds);
    if (latest.state !== 'ready') throw new Error('Missing replacement publication');
    const changed = tuple(0, 1);
    await f.pool.query(
      `WITH recounted AS (
         UPDATE search.type_collection_rank_key SET count_key=-2147483647
           WHERE (physical_target,incarnation,subject)=($1,$2,$4::uuid)
       ) UPDATE search.type_collection_rank_publication SET revision=DEFAULT
         WHERE (physical_target,incarnation,subject_type)=($1,$2,$3)`,
      [...f.binding, tv, changed[2]],
    );
    expect(await f.read(kinds, latest.cut, after)).toEqual({ state: 'changed' });
    const recounted = await f.read(kinds);
    if (recounted.state !== 'ready') throw new Error('Missing recount publication');
    expect(recounted.hits[0]!.sort).toEqual([2147483647, changed[1], changed[2]]);
    await f.pool.query(
      `UPDATE search.type_collection_rank_publication SET ready=false,revision=DEFAULT
        WHERE (physical_target,incarnation,subject_type)=($1,$2,$3)`,
      [...f.binding, tv],
    );
    expect(await f.read(kinds)).toEqual({ state: 'unavailable' });
    const start = trace.records.length;
    expect(await f.read(kinds, recounted.cut, after)).toEqual({ state: 'changed' });
    expect(trace.records.slice(start).some((row) => isStatement(row, afterSql))).toBe(false);
  } finally {
    await trace.close();
    await f.close();
  }
}, 60_000);

test('rank owner atomically moves both type revisions and retains withdrawal against old epochs and positions', async () => {
  const f = await fixture();
  const id = tuple(1, 0)[2];
  const index = (version: bigint, type: string, count?: number, name = ''): IndexAction => ({
    op: 'index',
    id,
    version,
    document: {
      id,
      partition: 1,
      type,
      security_revision: 19,
      names: [],
      descriptions: [],
      facts: [],
      statements: [],
      name_sort: name,
      credit_search_complete: true,
      credited_names: [],
      ...(count === undefined ? {} : { public_collection_count: count }),
    },
  });
  const settle = async (epoch: number, action: IndexAction) => {
    const result = await runCommand(f.pool, { partition: 0, deadline: Date.now() + 10_000 }, async (tx) => {
      const count = await settleTypeCollectionRank(tx, { physicalTarget: f.target, incarnation: f.incarnation }, [
        typeCollectionRankEffect(epoch, action),
      ]);
      return count ? { value: count, events: [{ type: 'com.rezics.test.updated.v1', data: {} }] } : noEffect(0);
    });
    return result.value;
  };
  const published = async () => {
    const result = await f.read(kinds);
    if (result.state !== 'ready') throw new Error('Expected a complete type rank publication');
    return result;
  };
  try {
    expect(await settle(2, index(9n, movie))).toBe(1);
    expect(await f.read([movie])).toEqual({ state: 'unavailable' });
    await f.header(tv);
    await f.pool.query(
      `UPDATE search.type_collection_rank_publication SET ready=true, revision=DEFAULT
       WHERE (physical_target,incarnation,subject_type)=($1,$2,$3)`,
      [...f.binding, movie],
    );
    const zero = await published();
    expect(zero.hits.map((h) => h.sort)).toEqual([[0, '', id]]);
    expect(await settle(2, index(10n, movie, 0))).toBe(1);
    expect((await published()).cut).toEqual(zero.cut);
    expect(await settle(2, index(11n, tv, 8))).toBe(1);
    const moved = await published();
    expect(moved.hits.map((h) => h.sort)).toEqual([[8, '', id]]);
    for (let i = 0; i < kinds.length; i++) expect(moved.cut.types[i]!.revision).not.toBe(zero.cut.types[i]!.revision);
    expect(await f.read(kinds, zero.cut, zero.hits[0]!.sort)).toEqual({ state: 'changed' });
    expect(await settle(2, index(11n, movie, 200))).toBe(0);
    expect((await published()).cut).toEqual(moved.cut);
    expect(await settle(2, { op: 'delete', id, version: 12n })).toBe(1);
    const removed = await published();
    expect(removed.hits).toEqual([]);
    expect(removed.cut.types[0]).toEqual(moved.cut.types[0]);
    expect(removed.cut.types[1]!.revision).not.toBe(moved.cut.types[1]!.revision);
    expect(await settle(2, index(10n, movie, 100))).toBe(0);
    expect(await settle(1, index(1000n, tv, 300))).toBe(0);
    expect(await settle(2, { op: 'delete', id, version: 13n })).toBe(1);
    expect((await published()).cut).toEqual(removed.cut);
    expect((await published()).hits).toEqual([]);
    expect(await settle(3, index(1n, tv, 9))).toBe(1);
    expect((await published()).hits.map((h) => h.sort)).toEqual([[9, '', id]]);
    const beforeRename = await f.read([tv], undefined, undefined, 'name');
    if (beforeRename.state !== 'ready') throw new Error('Missing name-order cut');
    expect(beforeRename.hits[0]?.sort).toEqual(['', id]);
    // A submitted engine write and its durable intake each precede the published rename.
    const writer = [f.target, f.incarnation, id, partitionOf(routeOf(id)!)] as const;
    await f.pool.query(
      `INSERT INTO search.identity_writer(physical_target,incarnation,original_id,partition_no,owner_epoch,writer_token,writer_transaction_id,writer_position)
       VALUES($1,$2,$3,$4,3,gen_random_uuid(),gen_random_uuid(),2)`,
      [...writer],
    );
    try {
      expect(await isTypeCollectionRankCurrent(f.pool, beforeRename.cut, Date.now() + 10_000)).toBe(false);
      expect(await f.read([tv], undefined, undefined, 'name')).toEqual({ state: 'unavailable' });
      await f.pool.query(
        `INSERT INTO search.type_collection_rank_dirty(physical_target,incarnation,subject,partition_no,owner_epoch,source_position)
         VALUES($1,$2,$3,$4,3,2)`,
        [...writer],
      );
      await f.pool.query(
        'DELETE FROM search.identity_writer WHERE (physical_target,incarnation,original_id,partition_no)=($1,$2,$3,$4)',
        [...writer],
      );
      expect(await isTypeCollectionRankCurrent(f.pool, beforeRename.cut, Date.now() + 10_000)).toBe(false);
    } finally {
      await f.pool.query(
        'DELETE FROM search.identity_writer WHERE (physical_target,incarnation,original_id,partition_no)=($1,$2,$3,$4)',
        [...writer],
      );
      await f.pool.query(
        'DELETE FROM search.type_collection_rank_dirty WHERE (physical_target,incarnation,subject,partition_no)=($1,$2,$3,$4)',
        [...writer],
      );
    }
    expect(await settle(3, index(2n, tv, 9, 'new name'))).toBe(1);
    expect(await isTypeCollectionRankCurrent(f.pool, beforeRename.cut, Date.now() + 10_000)).toBe(false);
    expect(await f.read([tv], beforeRename.cut, beforeRename.hits[0]!.sort, 'name')).toEqual({ state: 'changed' });
    expect(await f.read([tv], undefined, undefined, 'name')).toMatchObject({ hits: [{ sort: ['new name', id] }] });
  } finally {
    await f.pool.query(
      'DELETE FROM search.type_collection_rank_settlement WHERE physical_target=$1 AND incarnation=$2',
      f.binding,
    );
    await f.close();
  }
}, 60_000);
