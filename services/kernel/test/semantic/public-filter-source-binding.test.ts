import { readExpiredServingRepair, resolveMixedRepairWork } from '../../src/search/public-preparation-store.ts';
import { electMixedEnrollment } from '../../src/semantic/public-filter-mixed-enrollment.ts';
import { encodeTerminalDiscoveryCapture } from '../../src/semantic/public-filter-terminal-discovery.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { runCommand } from '../../src/command/command.ts';
import { enrollAccountDiscoveryHome, enrollNewAccountDiscoveryHomes } from '../../src/access/adapters/index.ts';
import { CommandUnavailableError } from '../../src/access/unavailable.ts';
import { createPool, withConnection, withQueryAccounting } from '../../src/database/pool.ts';
import type { PoolClient } from 'pg';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import {
  readPublicFilterCreationEvents,
  type PublicFilterCreationWindow,
} from '../../src/semantic/public-filter-creation-window.ts';
import { planColdSubjectEnrollment } from '../../src/semantic/public-filter-coverage-baseline.ts';
import { readPublicFilterCreationPrefix } from '../../src/semantic/public-filter-creation-prefix.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { createSubjectIndex, subjectIndexName } from '../../src/search/indices.ts';
import { encode as encodeSearch, tree } from '../../src/search/public-filter-codec.ts';
import { checkGrowth, seed } from '../support/growth.ts';
import { publicationJob } from './support/public-filter-binding.ts';
import { expect, test } from 'bun:test';
import {
  createPublicFilterSourceBinding,
  advanceNativePublicFilterPreparation,
  readNativePublicFilterPublicationCompletion,
  nativePublicFilterRepairEvidence,
  withNativePublicFilterRepairReadBatch,
  type NativeSourceRepairLocator,
  type NativeSourceRepairStepVerification,
} from '../../src/semantic/public-filter-source-binding.ts';
import {
  capturedConsumer,
  consumerFixture,
  fixture,
  nativeProducer,
  readContext,
  setNativePartitionEpochForFixture,
} from './support/public-filter-source.ts';

type SourceBinding = ReturnType<typeof createPublicFilterSourceBinding>;

test('transient Discovery members classify identically to stored definitions', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const kinds = { terms: { kind: ['account', 'schema:Book'] } };
  const base = {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    size: 13,
    pageSize: 6,
    sort: 'relevance',
    overflowProperties: [],
    filter: kinds,
    filterDocument: undefined,
    text: { kind: 'term', value: '-term-' },
    query: { match: { search_text: { query: '-term-', operator: 'and', _name: 't0' } } },
  };
  const nested = { not: { statement: { property: 'test', in: ['x'] } } };
  const captures = [
    base,
    { ...base, populationCoverage: 'intrinsic-v1' },
    { ...base, populationCoverage: undefined },
    { ...base, text: null },
    { ...base, pageSize: 6n },
    { ...base, creditQualifiers: [{ property: 'test', value: 'x' }] },
    { ...base, filterDocument: nested, filter: { bool: { filter: [kinds, { exists: { field: 'test' } }] } } },
    { ...base, overflowProperties: [null, undefined, 9007199254740993n, { __proto__: null, value: undefined }] },
  ];
  try {
    for (const capture of captures) {
      const { rows } = await pool.query(
        `SELECT semantic.public_filter_mixed_repair_domain($1) AS stored,
                semantic.public_filter_mixed_repair_domain($2) AS live,
                semantic.public_filter_native_json($1::jsonb)=semantic.public_filter_native_json($2::jsonb) AS same`,
        [JSON.stringify(tree(capture, 'value')), encodeTerminalDiscoveryCapture(capture)],
      );
      expect(rows[0].live).toEqual(rows[0].stored);
      expect(rows[0].same).toBe(true);
    }
    expect(() => encodeTerminalDiscoveryCapture({ ...base, overflowProperties: [NaN] })).toThrow(TypeError);
    expect(() => encodeTerminalDiscoveryCapture({ ...base, overflowProperties: Array(1) })).toThrow(TypeError);
  } finally {
    await pool.end();
  }
});

test('native public-filter decoding preserves ordered children and the last value for a repeated key', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const decode = async (value: unknown) => {
    const result = await pool.query<{ decoded: unknown }>(
      'SELECT semantic.public_filter_native_json($1::jsonb) AS decoded',
      [JSON.stringify(value)],
    );
    return result.rows[0]!.decoded;
  };
  try {
    const wide = Array.from({ length: 256 }, (_, i) => i);
    expect(
      await decode([
        'object',
        [
          ['items', ['scalar', 'earlier']],
          ['empty', ['object', []]],
          [
            'items',
            [
              'array',
              [...wide.map((i) => ['scalar', i]), ['value', null], ['undefined'], ['bigint', '9007199254740993']],
            ],
          ],
        ],
      ]),
    ).toEqual({ empty: {}, items: [...wide, null, null, '9007199254740993'] });
    await expect(decode(['array', [['invalid']]])).rejects.toMatchObject({ code: 'P0001' });
  } finally {
    await pool.end();
  }
});

test.each([true, false])(
  'native enrollment groups new homes with accounts=%s and preserves each pinned receipt',
  async (accounts) => {
    const pool = createPool(process.env.DATABASE_URL!);
    try {
      const input = {
        bootstrap: crypto.randomUUID(),
        registration: { partition: 0, id: 'group-enrollment-fixture' },
        readDefinition: crypto.randomUUID(),
        keys: ['["type"]', accounts ? '["domain","accounts"]' : '["field","name_sort"]'],
        keyLimit: 2,
        accounts,
      };
      const partitions = Array.from({ length: 16 }, (_, index) => 4066 + index);
      const found = await enrollNewAccountDiscoveryHomes(pool, { ...input, partitions }, readContext());
      if (!found) throw new Error('Fresh enrollment was refused');
      expect(found.map(({ partition }) => partition)).toEqual(partitions);
      expect(found.every(({ complete, receipt }) => complete && receipt?.length === 64)).toBe(true);
      for (const receipt of found) {
        expect(
          await enrollAccountDiscoveryHome(pool, { ...input, partition: receipt.partition }, readContext()),
        ).toEqual(receipt);
      }
      expect(
        await enrollNewAccountDiscoveryHomes(pool, { ...input, partitions: [4081, 4082] }, readContext()),
      ).toBeNull();
      const effects = await pool.query(
        `SELECT e.partition_no AS home,coalesce(sum(1) FILTER (WHERE k.input_key IS NOT NULL),0)::integer AS keys,
          bool_and(c.consumer IS NOT NULL AND c.position<=e.creation_position) AS pinned,
          bool_and(e.native_revision IS NOT NULL AND e.native_claim_revision IS NOT NULL) AS accounts
       FROM semantic.public_filter_home_enrollment e
       LEFT JOIN semantic.public_filter_key_enrollment k USING(partition_no,bootstrap)
       LEFT JOIN core.consumer_checkpoint c ON (c.partition_no,c.consumer)=(e.partition_no,e.creation_consumer)
       WHERE e.bootstrap=$1 GROUP BY e.partition_no ORDER BY e.partition_no`,
        [input.bootstrap],
      );
      expect(effects.rows).toEqual(partitions.map((home) => ({ home, keys: 2, pinned: true, accounts })));
      const unpinned = await pool.query(
        'SELECT 1 FROM core.consumer_checkpoint WHERE partition_no=4082 AND consumer=$1',
        ['public_filter_' + input.bootstrap.replaceAll('-', '')],
      );
      expect(unpinned.rowCount).toBe(0);
    } finally {
      await pool.end();
    }
  },
);

test('captured enrollment pages merge compact and individual keys across generation boundaries', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const home = 3934;
  const key = JSON.stringify(['window', crypto.randomUUID()]);
  const other = JSON.stringify(['window', crypto.randomUUID()]);
  const expected: string[] = [];
  let cutoff = '0';
  try {
    for (let i = 0; i < 72; i++) {
      const input = {
        bootstrap: crypto.randomUUID(),
        registration: { partition: 0, id: `registration-${i}` },
        readDefinition: crypto.randomUUID(),
        keys: i % 5 === 1 ? [other] : [key, other],
        keyLimit: 2,
        accounts: true,
      };
      if (i % 4 === 0) await enrollAccountDiscoveryHome(pool, { ...input, partition: home }, readContext());
      else
        expect(
          await enrollNewAccountDiscoveryHomes(pool, { ...input, partitions: [home, home + 1] }, readContext()),
        ).not.toBeNull();
      if (i < 69 && input.keys.includes(key)) expected.push(input.bootstrap);
      if (i === 68)
        cutoff = (
          await pool.query(
            'SELECT enrollment_generation::text AS cutoff FROM semantic.public_filter_privacy_head WHERE partition_no=$1',
            [home],
          )
        ).rows[0].cutoff;
    }
    const stored = await pool.query(
      'SELECT count(*)::int AS words FROM semantic.public_filter_enrollment_word WHERE partition_no=$1 AND input_key=$2',
      [home, key],
    );
    expect(stored.rows[0].words).toBeLessThanOrEqual(3);
    const visible = await pool.query(
      `SELECT bootstrap FROM semantic.public_filter_key_enrollment WHERE partition_no=$1 AND input_key=$2
         AND enrollment_generation<=$3 ORDER BY enrollment_generation,registration_partition,registration,bootstrap`,
      [home, key, cutoff],
    );
    expect(visible.rows.map((row) => row.bootstrap)).toEqual(expected);
    for (const pageSize of [1, 7, 100]) {
      const delivered: string[] = [];
      let cursor = ['0', 0, '', '00000000-0000-0000-0000-000000000000'];
      do {
        const rows = (
          await pool.query('SELECT * FROM semantic.public_filter_enrollment_page($1,$2,$3,$4,$5,$6,$7,$8)', [
            home,
            key,
            cutoff,
            ...cursor,
            pageSize,
          ])
        ).rows;
        expect(rows.length).toBeLessThanOrEqual(pageSize);
        for (const row of rows) delivered.push(row.bootstrap);
        expect(delivered.length).toBeLessThanOrEqual(expected.length);
        if (rows.length < pageSize) break;
        const last = rows.at(-1)!;
        cursor = [last.enrollment_generation, last.registration_partition, last.registration, last.bootstrap];
      } while (true);
      expect(delivered).toEqual(expected);
    }
  } finally {
    await pool.end();
  }
}, 120_000);

test('native baseline cursor requires every predecessor and final root in a bounded interval', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const bootstrap = crypto.randomUUID();
  const root = (character: string) => character.repeat(64);
  try {
    await withConnection(pool, async (client) => {
      await client.query('BEGIN');
      try {
        await client.query('INSERT INTO search.public_filter_target VALUES (0,$1,$1)', [bootstrap]);
        await client.query(
          `INSERT INTO search.public_filter_registration (partition_no,id,physical_target,consumer,definition,state)
           VALUES (0,$1,$1,'cursor-test','cursor-test','active')`,
          [bootstrap],
        );
        await client.query(
          `INSERT INTO search.public_filter_coverage_preparation
             (partition_no,registration,bootstrap,definition,consumer,generation,root)
           VALUES (0,$1,$1::text::uuid,$1::text::uuid,'cursor-test',0,$2)`,
          [bootstrap, root('a')],
        );
        const insert = (home: number, predecessor: string, next: string) =>
          client.query(
            `INSERT INTO search.public_filter_coverage_baseline
               (partition_no,registration,bootstrap,source_home,source_epoch,source_position,creation_position,
                native_enqueue_revision,receipt,predecessor,root)
             VALUES (0,$1,$1::text::uuid,$2,1,0,0,0,$3,$4,$5)`,
            [bootstrap, home, root('f'), root(predecessor), root(next)],
          );
        const advance = (after: number, next: string) =>
          client.query(
            'UPDATE search.public_filter_coverage_preparation SET after_home=$2,root=$3 WHERE bootstrap=$1',
            [bootstrap, after, root(next)],
          );
        const reject = async (after: number, next: string) => {
          await client.query('SAVEPOINT invalid_frontier');
          await expect(advance(after, next)).rejects.toMatchObject({ code: '23514' });
          await client.query('ROLLBACK TO SAVEPOINT invalid_frontier');
          await client.query('RELEASE SAVEPOINT invalid_frontier');
        };
        await insert(0, 'a', 'b');
        expect((await advance(1, 'b')).rowCount).toBe(1);
        await insert(2, 'c', 'd');
        await reject(3, 'd'); // a missing home
        await client.query('SAVEPOINT broken_chain');
        await insert(1, 'e', 'c');
        await reject(3, 'd');
        await client.query('ROLLBACK TO SAVEPOINT broken_chain');
        await insert(1, 'b', 'c');
        const unpinned = await client.query(
          `SELECT search.public_filter_baseline_interval(0,$1,$1::text::uuid,1,3,NULL,$2) AS valid`,
          [bootstrap, root('d')],
        );
        expect(unpinned.rows).toEqual([{ valid: false }]);
        await reject(3, 'e'); // a different final root
        for (let home = 3; home <= 30; home++) await insert(home, 'd', 'd');
        await reject(31, 'd'); // a complete chain beyond the page limit
        expect((await advance(30, 'd')).rowCount).toBe(1);
      } finally {
        await client.query('ROLLBACK');
      }
    });
  } finally {
    await pool.end();
  }
});

test('native mixed coverage shares pagination widths while preserving the exact public capture and consumer controls', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  try {
    const capture = { representation: 'discovery-v1', sort: 'id', text: undefined, size: 41, pageSize: 20 };
    const narrow = { ...capture, size: 15, pageSize: 7 };
    const encodeCapture = (value: unknown) => JSON.stringify(tree(value, 'value'));
    const parent = crypto.randomUUID(),
      child = crypto.randomUUID();
    const consumer = {
      catalogue: null,
      physicalTarget: 'native-mixed-discovery-g2',
      incarnation: crypto.randomUUID(),
      consumerGeneration: crypto.randomUUID(),
      meaningDigest: 'release',
      readDefinition: child,
      projectionGeneration: child,
    };
    const comparison = await pool.query(
      `SELECT semantic.public_filter_mixed_page_scope($1)=semantic.public_filter_mixed_page_scope($2) AS same,
         semantic.public_filter_mixed_page_scope($1)=semantic.public_filter_mixed_page_scope($3) AS changed,
         semantic.public_filter_mixed_page_scope($4) IS NULL AS invalid_width,
         semantic.public_filter_mixed_consumer_for_definition($5,$6,$7) AS parent,
         semantic.public_filter_mixed_consumer_for_definition($5,$7,$6) IS NULL AS different_child`,
      [
        encodeCapture(capture),
        encodeCapture(narrow),
        encodeCapture({ ...narrow, text: null }),
        encodeCapture({ ...narrow, size: narrow.size + 1 }),
        encodeSearch(consumer),
        child,
        parent,
      ],
    );
    expect(comparison.rows).toEqual([
      {
        same: true,
        changed: false,
        invalid_width: true,
        different_child: true,
        parent: encodeSearch({ ...consumer, projectionGeneration: parent, readDefinition: parent }),
      },
    ]);
  } finally {
    await pool.end();
  }
});

test('concurrent equivalent mixed captures elect one recoverable enrollment job', async () => {
  const fixture = await openIsolatedDatabase();
  const pool = createPool(fixture.url);
  try {
    const source = crypto.randomUUID(),
      configuration = crypto.randomUUID();
    const target = source + '-discovery-g1',
      incarnation = crypto.randomUUID();
    await pool.query(
      `INSERT INTO semantic.public_filter_source(partition_no,source_id,configuration,route_digest,owner_epoch,family)
       SELECT partition_no,$1::uuid,$2::uuid,$1::uuid::text,epoch,'global-subject-v1' FROM core.partition WHERE partition_no=0`,
      [source, configuration],
    );
    await pool.query(
      'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES(0,$1,$2)',
      [target, incarnation],
    );
    const request = async (
      pageSize: number,
      sort = 'id',
      fields: Record<string, unknown> = {},
      properties: readonly string[] = [],
    ) => {
      const id = crypto.randomUUID();
      const capture = JSON.stringify(
        tree(
          { representation: 'discovery-v1', size: Math.min(200, 2 * pageSize + 1), pageSize, sort, ...fields },
          'value',
        ),
      );
      const consumer = {
        readDefinition: id,
        projectionGeneration: id,
        physicalTarget: target,
        incarnation,
        meaningDigest: 'release',
        consumerGeneration: configuration,
        catalogue: null,
      };
      await pool.query(
        `INSERT INTO semantic.public_filter_read_definition(partition_no,read_definition,source_id,configuration,release_digest,capture_digest,capture,dependency_keys,coverage_keys)
         VALUES(0,$1::uuid,$2,$3,'release',$1::uuid::text,$4,$5,$6)`,
        [
          id,
          source,
          configuration,
          capture,
          JSON.stringify(properties.map((property) => ({ kind: 'property', property }))),
          ['["domain","accounts"]', ...properties.map((property) => JSON.stringify(['property', property]))],
        ],
      );
      await pool.query(
        `INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state)
        VALUES (0,$1,$2,$3,$4,'active')`,
        [id, target, encodeSearch(consumer), capture],
      );
      return { id, consumer };
    };
    const elect = async ({ id, consumer }: Awaited<ReturnType<typeof request>>) =>
      (
        await pool.query(electMixedEnrollment, [
          id,
          encodeSearch(consumer),
          target,
          incarnation,
          crypto.randomUUID(),
          JSON.stringify(tree(consumer, 'value')),
        ])
      ).rows[0]!;
    const shapes = await Promise.all([6, 18, 20, 48, 100].map((size) => request(size)));
    const owners = await Promise.all(shapes.map(elect));
    const first = owners[0]!;
    expect(new Set(owners.map((owner) => owner.bootstrap)).size).toBe(1);
    expect(new Set(owners.map((owner) => owner.read_definition)).size).toBe(1);
    const donor = shapes.find((shape) => shape.id === first.read_definition)!;
    const sibling = shapes.find((shape) => shape.id !== first.read_definition)!;
    expect((await elect(donor)).needs_work).toBe(false);
    expect((await elect(sibling)).needs_work).toBe(true);
    await pool.query(
      `UPDATE search.public_filter_registration SET consumer_bootstrap=$2,consumer_work='work' WHERE (partition_no,id)=(0,$1)`,
      [donor.id, '0:' + first.bootstrap],
    );
    expect((await elect(sibling)).needs_work).toBe(false);
    const old = await request(6, 'legacy');
    const original = await elect(old);
    await pool.query(
      `UPDATE semantic.public_filter_bootstrap SET request_key='pre-upgrade-'||bootstrap::text WHERE (partition_no,bootstrap)=(0,$1)`,
      [original.bootstrap],
    );
    await pool.query(
      `UPDATE search.public_filter_registration SET consumer_bootstrap=$2,consumer_work='work' WHERE (partition_no,id)=(0,$1)`,
      [old.id, '0:' + original.bootstrap],
    );
    const inherited = await elect(await request(48, 'legacy'));
    expect(inherited.bootstrap).toBe(original.bootstrap);
    expect(inherited.needs_work).toBe(false);
    expect((await elect(await request(18, 'title'))).bootstrap).not.toBe(first.bootstrap);
    const directory = { terms: { kind: ['account', 'schema:Book', 'schema:Movie'] } };
    const compiled = (filterDocument: unknown, predicate: unknown) => ({
      comparator: 'mixed-public-v1',
      overflowProperties: [],
      text: undefined,
      filterDocument,
      filter: { bool: { filter: [directory, predicate] } },
    });
    const kindPredicate = { terms: { kind: ['schema:Book'] } };
    const kind = compiled({ kind: { in: ['schema:Book'] } }, kindPredicate);
    const population = { ...kind, populationCoverage: 'intrinsic-v1' };
    const classify = async (value: Record<string, unknown>) =>
      (
        await pool.query('SELECT semantic.public_filter_mixed_repair_domain($1) AS domain', [
          JSON.stringify(
            tree({ representation: 'discovery-v1', pageSize: 6, size: 13, sort: 'id', ...kind, ...value }, 'value'),
          ),
        ])
      ).rows[0]?.domain;
    expect(await classify(population)).toEqual({ kinds: directory.terms.kind, complete: false });
    expect(await classify({ ...population, populationCoverage: 'unrecognized' })).toBeNull();
    const property = (value: string, ...properties: string[]) => {
      const leaves = properties.map((property) => ({ statement: { property, in: [value] } }));
      const queries = properties.map((property) => ({
        bool: {
          should: [
            { terms: { statements: [`${property}=${value}`] } },
            { term: { relation_facet_overflow: property } },
          ],
          minimum_should_match: 1,
        },
      }));
      return compiled(leaves.length === 1 ? leaves[0] : { and: leaves }, {
        bool: { filter: [{ term: { owner: 'semantic' } }, ...queries] },
      });
    };
    const strong = await request(6, 'name', property('en', 'schema:inLanguage', 'schema:creator'), [
      'schema:inLanguage',
      'schema:creator',
    ]);
    const strongOwner = await elect(strong);
    await pool.query(
      "UPDATE search.public_filter_registration SET consumer_bootstrap=$2,consumer_work='work' WHERE (partition_no,id)=(0,$1)",
      [strong.id, '0:' + strongOwner.bootstrap],
    );
    const related = await request(20, 'id', property('ja', 'schema:inLanguage'), ['schema:inLanguage']);
    expect((await elect(related)).bootstrap).toBe(strongOwner.bootstrap);
    expect((await elect(await request(48, 'id', kind))).bootstrap).toBe(strongOwner.bootstrap);
    const missing = await elect(
      await request(20, 'id', property('2026', 'schema:datePublished'), ['schema:datePublished']),
    );
    expect(missing.bootstrap).not.toBe(strongOwner.bootstrap);
    // Different traversal orders of the same property closure elect one original,
    // including the interval before either registration has attached its work.
    const reordered = await Promise.all([
      request(6, 'id', property('en', 'a', 'b'), ['a', 'b']),
      request(18, 'name', property('fr', 'b', 'a'), ['b', 'a']),
    ]);
    const sameClosure = await Promise.all(reordered.map(elect));
    expect(sameClosure[0]?.bootstrap).toBe(sameClosure[1]?.bootstrap);
    const differentDirectory = {
      ...kind,
      filter: { bool: { filter: [{ terms: { kind: ['schema:Book'] } }, kindPredicate] } },
    };
    expect((await elect(await request(48, 'id', differentDirectory))).bootstrap).not.toBe(strongOwner.bootstrap);
    // A permissive repair can finish with scalar projections unavailable. It cannot fund a strict capture.
    const permissive = await request(20, 'id', kind, ['schema:author']);
    const permissiveOwner = await elect(permissive);
    await pool.query(
      "UPDATE search.public_filter_registration SET consumer_bootstrap=$2,consumer_work='work' WHERE (partition_no,id)=(0,$1)",
      [permissive.id, '0:' + permissiveOwner.bootstrap],
    );
    expect(
      (await elect(await request(20, 'id', property('en', 'schema:author'), ['schema:author']))).bootstrap,
    ).not.toBe(permissiveOwner.bootstrap);
    expect(
      (
        await pool.query(`SELECT count(*)::int AS n FROM semantic.public_filter_bootstrap WHERE consumer=$1`, [
          first.consumer,
        ])
      ).rows[0]?.n,
    ).toBe(1);
    const job = { consumer: old.consumer, job: '0:bootstrap:' + encodeURIComponent('0:' + original.bootstrap) };
    const retire = () => resolveMixedRepairWork(pool, job, Date.now() + 10_000);
    const work = (materializing: unknown) =>
      JSON.stringify(
        tree(
          {
            registration: { id: old.id, partition: 0 },
            bootstrap: { id: '0:' + original.bootstrap },
            adopted: false,
            queried: null,
            materializing,
          },
          'value',
        ),
      );
    await pool.query('UPDATE search.public_filter_registration SET consumer_work=$2 WHERE (partition_no,id)=(0,$1)', [
      old.id,
      work(null),
    ]);
    expect(await retire()).toBe('original');
    await pool.query(`INSERT INTO search.public_filter_coverage_preparation(partition_no,registration,bootstrap,definition,consumer,generation,root)
      SELECT 0,r.id,b.bootstrap,b.read_definition,r.consumer,0,repeat('a',64) FROM semantic.public_filter_bootstrap b
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,b.read_definition::text)
      WHERE b.request_key LIKE 'mixed-enrollment:%'`);
    const duplicate = await request(18, 'legacy');
    const duplicateId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO semantic.public_filter_bootstrap
      (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,owner_epoch,source_position,state)
      SELECT 0,$1,$2,'legacy-duplicate',$3,'pit',pg_current_snapshot(),epoch,position,'capturing' FROM core.partition WHERE partition_no=0`,
      [duplicateId, duplicate.id, JSON.stringify(tree(duplicate.consumer, 'value'))],
    );
    const duplicateBootstrap = '0:' + duplicateId;
    const duplicateJob = { consumer: duplicate.consumer, job: '0:bootstrap:' + encodeURIComponent(duplicateBootstrap) };
    const duplicateWork = JSON.stringify(
      tree(
        {
          registration: { id: duplicate.id },
          bootstrap: { id: duplicateBootstrap },
          adopted: false,
          queried: null,
          materializing: null,
        },
        'value',
      ),
    );
    await pool.query(
      `UPDATE search.public_filter_registration SET consumer_bootstrap=$2,consumer_work=$3 WHERE (partition_no,id)=(0,$1)`,
      [duplicate.id, duplicateBootstrap, duplicateWork],
    );
    const electedWork = (await elect(duplicate)).bootstrap;
    const siblingJob = electedWork === original.bootstrap ? duplicateJob : job;
    const donorJob = electedWork === original.bootstrap ? job : duplicateJob;
    expect(await resolveMixedRepairWork(pool, siblingJob, Date.now() + 10_000)).toEqual(donorJob);
    expect(await resolveMixedRepairWork(pool, donorJob, Date.now() + 10_000)).toBe('original');
    // Isolate the receiver transition after native certification. Real election and coverage scopes are exercised above.
    await pool.query(`CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(
      physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text)
      RETURNS TABLE(job uuid,bootstrap uuid,registration text,definition uuid,consumer text,generation bigint,covered_generation bigint,
        coverage_root text,coverage_keys text[]) LANGUAGE sql STABLE AS $$
      SELECT b.bootstrap,b.bootstrap,r.id,b.read_definition,r.consumer,0::bigint,0::bigint,'root',ARRAY[]::text[]
      FROM semantic.public_filter_bootstrap b JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,b.read_definition::text)
      WHERE b.request_key LIKE 'mixed-enrollment:%' AND b.read_definition<>child_definition AND r.physical_target=$1 LIMIT 1
      $$`);
    await pool.query('UPDATE search.public_filter_registration SET consumer_work=$2 WHERE (partition_no,id)=(0,$1)', [
      old.id,
      work({ snapshot: 'retained' }),
    ]);
    expect(await retire()).toBe('original');
    await pool.query('UPDATE search.public_filter_registration SET consumer_work=$2 WHERE (partition_no,id)=(0,$1)', [
      old.id,
      work(null),
    ]);
    await pool.query(
      'INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after) VALUES(0,$1,$2,1,$3,1)',
      [old.id, original.bootstrap, target],
    );
    expect(await retire()).toBe('original');
    await pool.query('DELETE FROM search.public_filter_pit_claim WHERE (partition_no,bootstrap)=(0,$1)', [
      original.bootstrap,
    ]);
    expect(await retire()).toBe('retired');
    expect(await retire()).toBe('retired');
    expect(
      (
        await pool.query('SELECT state FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap)=(0,$1)', [
          original.bootstrap,
        ])
      ).rows[0]?.state,
    ).toBe('aborted');
    expect(
      (
        await pool.query(
          'SELECT consumer_work,consumer_bootstrap FROM search.public_filter_registration WHERE (partition_no,id)=(0,$1)',
          [old.id],
        )
      ).rows[0],
    ).toEqual({ consumer_work: null, consumer_bootstrap: null });
  } finally {
    await pool.end();
    await fixture.close();
  }
}, 30_000);

test('mixed term population coverage preserves filters, order, and credited search', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  try {
    const term = (value: string) => ({
      representation: 'discovery-v1',
      sort: 'relevance',
      size: 21,
      pageSize: 10,
      text: { kind: 'term', value },
      boost: value,
      query: { match: { search_text: { _name: 't0', operator: 'and', query: value } } },
    });
    const other = term('CHOBITS');
    const scopes = await pool.query<{ matches: boolean }>(
      `SELECT semantic.public_filter_mixed_page_scope($1)=semantic.public_filter_mixed_page_scope(capture) AS matches
       FROM unnest($2::text[]) WITH ORDINALITY AS variants(capture, ordinal)
       ORDER BY ordinal`,
      [
        JSON.stringify(tree(term('CLANNAD'), 'value')),
        [
          other,
          { ...other, sort: 'name' },
          { ...other, filterDocument: { kind: { in: ['schema:Book'] } } },
          { ...other, textField: 'credited_creator' },
          { ...other, text: { kind: 'phrase', value: 'CHOBITS' } },
          { ...other, query: { match_none: {} } },
        ].map((capture) => JSON.stringify(tree(capture, 'value'))),
      ],
    );
    expect(scopes.rows.map(({ matches }) => matches)).toEqual([true, false, false, false, false, false]);
  } finally {
    await pool.end();
  }
});

/** Drive the same bounded native preparation used by Search, retaining its original cut. */
async function prepareSource(
  f: Awaited<ReturnType<typeof fixture>>,
  binding: SourceBinding,
  input: Parameters<SourceBinding['begin']>[0],
  generation = false,
): Promise<Awaited<ReturnType<SourceBinding['begin']>>> {
  const budget = generation ? { inputLimit: 1000 } : {};
  const nextContext = generation ? () => ({ deadline: Date.now() + 10_000 }) : readContext;
  let result = await advanceNativePublicFilterPreparation(binding, { ...input, ...budget }, nextContext());
  if (!result || !('bootstrap' in result)) throw new Error(`Native Source preparation: ${JSON.stringify(result)}`);
  const original = result.bootstrap.id;
  for (let step = 0; result.status === 'preparing'; step++) {
    expect(step, 'Bounded retained home batches must complete the original enrollment').toBeLessThan(512);
    result = await advanceNativePublicFilterPreparation(binding, { bootstrap: original, ...budget }, nextContext());
    if (!result || !('bootstrap' in result)) {
      const state = await f.db.admin.query(
        `SELECT b.state,b.account_after,b.coverage_after,b.coverage_sealed,b.coverage_generation::text,
                c.after_home,c.generation::text AS preparation_generation,
                e.complete,e.receipt,e.owner_epoch,p.epoch,p.write_state
         FROM semantic.public_filter_bootstrap b
         LEFT JOIN search.public_filter_coverage_preparation c
           ON (c.partition_no,c.bootstrap)=(b.partition_no,b.bootstrap)
         LEFT JOIN semantic.public_filter_home_enrollment e
           ON (e.partition_no,e.bootstrap)=(b.account_after-1,b.bootstrap)
         LEFT JOIN core.partition p ON p.partition_no=b.account_after-1
         WHERE b.partition_no=0 AND b.bootstrap=$1::uuid`,
        [original.slice(2)],
      );
      throw new Error(
        `Native Source preparation ${original} step=${step}: ${JSON.stringify(result)} state=${JSON.stringify(state.rows[0])}`,
      );
    }
    expect(result.bootstrap.id).toBe(original);
  }
  if (result.status !== 'begun') throw new Error(`Native Source preparation: ${JSON.stringify(result)}`);
  return result;
}

test('native public Source configuration and immutable meaning/read definition resolve without trusting caller identity', async () => {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  try {
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const source = publicFilterSource(f.config);
    const capture = {
      sort: 'id' as const,
      size: 10,
      filterDocument: undefined,
      text: undefined,
    };
    const result = await binding.resolve({ source, meaning: f.meaning, capture }, readContext());
    expect(result.status, result.status === 'resolved' ? undefined : JSON.stringify(result)).toBe('resolved');
    if (result.status !== 'resolved') throw new Error(`Native Source binding ${result.reason}`);
    expect(result.definition.source.epoch).toBeGreaterThan(0);
    expect(result.definition.source.configuration.length).toBeGreaterThan(0);
    expect(result.definition.readDefinition.length).toBeGreaterThan(0);
    expect(result.definition.meaning).toEqual({ digest: f.meaning.digest, release: f.meaning.release });
    expect(Object.keys(result.definition.meaning).sort()).toEqual(['digest', 'release']);
    expect(result.definition.dependencyKeys).toContainEqual({ kind: 'type' });
    const reused = await binding.resolve(
      { source, meaning: structuredClone(f.meaning), capture: structuredClone(capture) },
      readContext(),
    );
    expect(reused.status).toBe('resolved');
    if (reused.status !== 'resolved') throw new Error(`Native Source reuse ${reused.reason}`);
    expect(reused.definition).toEqual(result.definition);
    const exact = await binding.resolve(
      { source, meaning: result.definition.meaning, capture, readOnly: true },
      readContext(),
    );
    expect(exact.status).toBe('resolved');
    expect(exact.cost).toMatchObject({ statements: 1, inputKeys: 12 });
    const forged = structuredClone(result.definition.meaning);
    delete forged.release.types['schema:Person'];
    expect(
      (await binding.resolve({ source, meaning: forged, capture, readOnly: true }, readContext())).status,
    ).not.toBe('resolved');

    await withConnection(f.db.admin, async (writer) => {
      await writer.query('BEGIN');
      try {
        // A separate owner's pending update must leave the last committed exact definition readable.
        await writer.query(
          `SELECT d.read_definition FROM semantic.public_filter_read_definition d
           JOIN semantic.public_filter_source s USING (partition_no,source_id,configuration)
           WHERE d.partition_no=0 AND d.read_definition=$1 FOR UPDATE OF s,d`,
          [result.definition.readDefinition],
        );
        const replies = await Promise.all(
          [true, false].map((readOnly) =>
            binding.resolve({ source, meaning: f.meaning, capture, readOnly }, readContext()),
          ),
        );
        for (const reply of replies) {
          expect(reply.status).toBe('resolved');
          if (reply.status !== 'resolved') throw new Error(reply.reason);
          expect(reply.definition).toEqual(result.definition);
          expect(reply.cost.resultWrites).toBe(0);
        }
      } finally {
        await writer.query('ROLLBACK');
      }
    });
    const obsoleteMeaning = { ...f.meaning, type: 'schema:Book' };
    expect(await binding.resolve({ source, meaning: obsoleteMeaning, capture }, readContext())).toMatchObject({
      status: 'unavailable',
      reason: 'binding_mismatch',
    });
    expect(result.definition.dependencyKeys).toContainEqual({
      kind: 'field',
      field: 'id',
    });
    capture.size = 20;
    expect(result.definition.capture.size).toBe(10);
    expect(
      (await binding.resolve({ source: { ...source }, meaning: f.meaning, capture }, readContext())).status,
    ).not.toBe('resolved');
    expect(
      (await binding.resolve({ source, meaning: { ...f.meaning, digest: 'invented' }, capture }, readContext())).status,
    ).not.toBe('resolved');
    const foreign = createPublicFilterSourceBinding(f.db.pool, new Uint8Array(32).fill(12), f.config.access);
    expect((await foreign.resolve({ source, meaning: f.meaning, capture }, readContext())).status).not.toBe('resolved');
  } finally {
    await f.close();
  }
}, 60_000);

test('native Subject enrollment prepares disjoint ranges and rechecks the original ordered cut', async () => {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture({ isolated: true });
  const source = publicFilterSource(f.config);
  const consumer = await consumerFixture(f, source);
  try {
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const capture = await consumer.operations.capture(
      {
        plan: {
          sort: 'id',
          size: 1,
          filterDocument: undefined,
          text: undefined,
          catalogueCoverage: true,
          catalogueNameSort: true,
        },
        snapshot: 'prepared',
      },
      readContext(),
    );
    if (capture.status !== 'preparing') throw new Error(`Expected a capturing bootstrap, got ${capture.status}`);
    const originalConsumer = capture.repair.consumer;
    if (!originalConsumer.readDefinition) throw new Error('Capture lost its original definition');
    const bootstrap = decodeURIComponent(capture.repair.job.slice('0:bootstrap:'.length));
    const resolved = await binding.readDefinition!({ source, id: originalConsumer.readDefinition }, readContext());
    if (resolved.status !== 'resolved') throw new Error(resolved.reason);
    const {
      rows: [registration],
    } = await f.db.admin.query<{ id: string }>(
      'SELECT id FROM search.public_filter_registration WHERE partition_no=0 AND consumer_bootstrap=$1',
      [bootstrap],
    );
    const resume = {
      bootstrap,
      subjectEnrollment: {
        consumer: originalConsumer,
        source: resolved.definition.source,
        registration: { partition: 0, id: registration!.id },
        capturingOnly: true as const,
      },
    };
    const advance = () => advanceNativePublicFilterPreparation(binding, resume, readContext());
    const readFrontier = async () =>
      (
        await f.db.admin.query(
          'SELECT account_after, coverage_after FROM semantic.public_filter_bootstrap WHERE partition_no=0 AND bootstrap=$1',
          [resume.bootstrap.slice(2)],
        )
      ).rows;
    const beforeRanges = (await readFrontier())[0]!;
    const start = beforeRanges.coverage_after as number;
    const next = start + 1;
    const job = await publicationJob(f, source, originalConsumer);
    const rangeContext = { version: 1 as const, job, byteLimit: 4 * 1024 * 1024 };
    const prepare = (
      ranges: { start: number; end: number }[],
      inputLimit = 872,
      byteLimit = rangeContext.byteLimit,
      owner = binding,
      context = readContext(),
    ) =>
      advanceNativePublicFilterPreparation(
        owner,
        {
          ...resume,
          inputLimit,
          coldEnrollment: { ...rangeContext, byteLimit, action: 'prepare', ranges },
        },
        context,
      );
    const adopt = (...ranges: { start: number; end: number; digest: string }[]) =>
      advanceNativePublicFilterPreparation(
        binding,
        {
          ...resume,
          inputLimit: 872,
          coldEnrollment: { ...rangeContext, action: 'adopt', ranges },
        },
        readContext(),
      );

    const first = { start, end: next };
    const later = { start: next, end: next + 1 };
    expect(await prepare([first, later], 80)).toMatchObject({ status: 'unavailable', reason: 'owner_unavailable' });
    expect(await prepare([first, later], 872, 64 * 1024)).toMatchObject({
      status: 'unavailable',
      reason: 'owner_unavailable',
    });
    const held = await f.db.admin.connect();
    let running: ReturnType<typeof prepare> | undefined;
    let prepared: Awaited<ReturnType<typeof prepare>> | undefined;
    let laterRange: { start: number; end: number; digest: string } | undefined;
    try {
      await held.query('BEGIN');
      await held.query('SELECT 1 FROM semantic.public_filter_privacy_head WHERE partition_no=$1 FOR UPDATE', [start]);
      running = prepare([first, later], 872, rangeContext.byteLimit, binding, { deadline: Date.now() + 10_000 });
      const staged = await prepare([later]);
      if (staged?.status !== 'ranges-prepared') throw new Error(`Later range ${staged?.status}`);
      laterRange = staged.ranges[0]!;
      const { rows } = await f.db.admin.query(
        'SELECT partition_no,complete FROM semantic.public_filter_home_enrollment WHERE bootstrap=$1 AND partition_no BETWEEN $2 AND $3 ORDER BY partition_no',
        [bootstrap.slice(2), start, next],
      );
      expect(rows).toEqual([{ partition_no: next, complete: true }]);
      expect(await adopt(laterRange)).toMatchObject({ status: 'range-pending' });
      expect((await readFrontier())[0]).toEqual(beforeRanges);
    } finally {
      try {
        await held.query('ROLLBACK');
      } finally {
        held.release();
        prepared = await running;
      }
    }
    if (prepared?.status !== 'ranges-prepared' || !laterRange) throw new Error(`Range offer ${prepared?.status}`);
    const [firstRange, retainedRange] = prepared.ranges;
    expect(retainedRange).toEqual(laterRange);
    const newOwner = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    expect(await prepare([later], 872, rangeContext.byteLimit, newOwner)).toMatchObject({
      status: 'ranges-prepared',
      ranges: [laterRange],
    });
    expect(await adopt(firstRange!, { ...laterRange, digest: '0'.repeat(64) })).toMatchObject({
      status: 'unavailable',
      reason: 'owner_unavailable',
    });
    expect((await readFrontier())[0]).toEqual(beforeRanges);
    const nextEpoch = (
      await f.db.admin.query<{ epoch: number }>('SELECT epoch FROM core.partition WHERE partition_no=$1', [next])
    ).rows[0]!.epoch;
    await setNativePartitionEpochForFixture(f.db, next, nextEpoch + 1);
    expect(await adopt(firstRange!, laterRange)).toMatchObject({ status: 'unavailable', reason: 'owner_unavailable' });
    expect((await readFrontier())[0]).toEqual(beforeRanges);
    await setNativePartitionEpochForFixture(f.db, next, nextEpoch);
    expect(await adopt(firstRange!, laterRange)).toMatchObject({ status: 'range-adopted' });
    expect(await adopt(firstRange!, laterRange)).toMatchObject({ status: 'range-adopted' });
    expect((await readFrontier())[0]).toEqual({ account_after: next + 1, coverage_after: next + 1 });
    const combined = await advanceNativePublicFilterPreparation(
      binding,
      {
        ...resume,
        inputLimit: 872,
        coldEnrollment: {
          ...rangeContext,
          action: 'prepare-and-adopt',
          ranges: [
            { start: next + 1, end: next + 2 },
            { start: next + 2, end: next + 3 },
          ],
        },
      },
      readContext(),
    );
    expect(combined).toMatchObject({ status: 'range-adopted' });
    expect((await readFrontier())[0]).toEqual({ account_after: next + 3, coverage_after: next + 3 });
    // A separately prepared worker page must fund the second binding read and
    // adoption from what is left after the original Access receipts commit.
    const startLookahead = next + 3;
    const inputLimit = 872;
    const planned = planColdSubjectEnrollment(
      resolved.definition.dependencyKeys,
      startLookahead,
      inputLimit,
      rangeContext.byteLimit,
      true,
    );
    if (planned?.length !== 1) throw new Error('Expected one funded lookahead range');
    const staged = await prepare([...planned], inputLimit);
    if (staged?.status !== 'ranges-prepared') throw new Error(`Lookahead preparation ${staged?.status}`);
    expect((await readFrontier())[0]).toEqual({ account_after: startLookahead, coverage_after: startLookahead });
    const committed = await advanceNativePublicFilterPreparation(
      binding,
      {
        ...resume,
        inputLimit: inputLimit - staged.cost.inputKeys,
        coldEnrollment: {
          ...rangeContext,
          byteLimit: rangeContext.byteLimit - staged.cost.bytes,
          action: 'adopt',
          ranges: staged.ranges,
        },
      },
      readContext(),
    );
    if (committed?.status !== 'range-adopted') throw new Error(`Lookahead adoption ${committed?.status}`);
    expect(staged.cost.inputKeys + committed.cost.inputKeys).toBeLessThanOrEqual(inputLimit);
    expect(staged.cost.bytes + committed.cost.bytes).toBeLessThanOrEqual(rangeContext.byteLimit);
    expect((await readFrontier())[0]).toEqual({ account_after: planned[0]!.end, coverage_after: planned[0]!.end });
    console.log('Cold enrollment Source cost', JSON.stringify(prepared.cost));
    const beforeLoss = (await readFrontier())[0]!;
    let lost = false;
    const queries = new Map<PoolClient, PoolClient['query']>();
    const acquire = (client: PoolClient) => {
      const query = client.query;
      queries.set(client, query);
      let adopting = false;
      client.query = (async (input: string | { text: string }, ...args: unknown[]) => {
        const sql = typeof input === 'string' ? input : input.text;
        const result = await Reflect.apply(query, client, [input, ...args]);
        if (sql.includes('semantic.adopt_public_filter_baseline_page(')) adopting = true;
        if (adopting && sql === 'COMMIT' && !lost) {
          lost = true;
          throw new CommandUnavailableError('contention', 0);
        }
        return result;
      }) as PoolClient['query'];
    };
    const release = (_error: Error | undefined, client: PoolClient) => {
      const query = queries.get(client);
      if (query) client.query = query;
      queries.delete(client);
    };
    f.db.pool.on('acquire', acquire).on('release', release);
    try {
      expect(await advance()).toMatchObject({ status: 'preparing', enrollmentAdvanced: true });
      expect(lost).toBe(true);
    } finally {
      f.db.pool.off('acquire', acquire).off('release', release);
      for (const [client, query] of queries) client.query = query;
    }
    const recovered = (await readFrontier())[0]!;
    expect(recovered.account_after).toBeGreaterThan(beforeLoss.account_after);
    expect(recovered.coverage_after).toBe(recovered.account_after);
    expect(await advance()).toMatchObject({ status: 'preparing', enrollmentAdvanced: true });
    const frontier = await readFrontier();
    expect(frontier[0]!.coverage_after).toBeGreaterThan(recovered.coverage_after);
    const epoch = resolved.definition.source.epoch;
    await setNativePartitionEpochForFixture(f.db, 0, epoch + 1);
    expect(await advance()).toMatchObject({ status: 'unavailable', reason: 'observation_lost' });
    await setNativePartitionEpochForFixture(f.db, 0, epoch);
    await withConnection(f.db.admin, async (client) => {
      await client.query('BEGIN');
      try {
        await client.query("SET LOCAL semantic.erasure_cleanup='on'");
        await client.query('DELETE FROM semantic.definition_activation WHERE route=0 AND digest=$1', [
          f.meaning.digest,
        ]);
        await client.query('DELETE FROM semantic.definition_release WHERE route=0 AND digest=$1', [f.meaning.digest]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    });
    let checkouts = 0;
    const acquired = () => checkouts++;
    f.db.pool.on('acquire', acquired);
    try {
      const result = await advance();
      expect(result).toMatchObject({ status: 'unready', reason: 'definition_missing' });
      const cost = result?.cost;
      expect(cost && 'statements' in cost ? cost.statements : undefined).toBeGreaterThanOrEqual(6);
      expect(checkouts).toBe(1);
    } finally {
      f.db.pool.off('acquire', acquired);
    }
    expect(await readFrontier()).toEqual(frontier);
  } finally {
    try {
      await consumer.close();
    } finally {
      await f.close();
    }
  }
}, 60_000);

test('canonical retained observation execution joins preserve complete compiler keys', async () => {
  const { createPublicFilterCustody, readGenerationPublicationCustody } =
    await import('../../src/search/public-filter-custody.ts');
  const { createOpenSearch } = await import('../../src/search/opensearch.ts');
  const { parseText } = await import('../../src/search/text.ts');
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture({ isolated: true });
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const index = `source-binding-${crypto.randomUUID()}`;
  const custody = createPublicFilterCustody(f.db.pool);
  let created = false;
  try {
    const person = await f.create();
    const book = await f.create('schema:Book');
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const source = publicFilterSource(f.config);
    const capture = {
      sort: 'name' as const,
      size: 10,
      filterDocument: {
        not: {
          statement: {
            property: 'schema:author',
            in: [person],
            qualifiers: [{ property: 'ex:left', in: [person] }],
          },
        },
      },
      text: parseText('native -excluded'),
    };
    const resolved = await binding.resolve({ source, meaning: f.meaning, capture }, readContext());
    expect(resolved.status).toBe('resolved');
    if (resolved.status !== 'resolved') throw new Error(resolved.reason);
    for (const key of [
      { kind: 'type' },
      { kind: 'property', property: 'schema:author' },
      { kind: 'property', property: 'ex:left' },
      { kind: 'order', order: 'name' },
      { kind: 'field', field: 'id' },
      { kind: 'field', field: 'descriptions' },
    ] as const)
      expect(resolved.definition.dependencyKeys).toContainEqual(key);
    await search.request('PUT', `/${index}`, {
      settings: { number_of_shards: 1, number_of_replicas: 0 },
    });
    created = true;
    const registered = await custody.register(
      {
        definition: resolved.definition,
        physicalTarget: index,
        consumerGeneration: '1',
        projectionGeneration: '1',
      },
      search,
      readContext(),
    );
    expect(registered.status).toBe('registered');
    if (registered.status !== 'registered') throw new Error(registered.reason);
    const begun = await prepareSource(f, binding, {
      source,
      meaning: f.meaning,
      capture,
      consumer: registered.consumer,
      snapshot: 'prepared',
    });
    expect(begun.status).toBe('begun');
    if (begun.status !== 'begun') throw new Error(begun.reason);
    const enrollment = await f.db.pool.query(
      `SELECT count(*)::integer AS homes, min(partition_no) AS first, max(partition_no) AS last
       FROM semantic.public_filter_home_enrollment
       WHERE bootstrap=$1::uuid AND complete AND receipt IS NOT NULL`,
      [begun.bootstrap.id.slice(2)],
    );
    expect(enrollment.rows).toEqual([{ homes: 4096, first: 0, last: 4095 }]);
    // Recovery matches the indexed prepared build to the original Source bootstrap.
    const build = {
      registration: registered.registration,
      build: begun.bootstrap.id,
      generation: 1n,
    };
    const after = ['Native public filter', book];
    expect(
      await custody.appendPreparationSegment(
        {
          ...build,
          consumer: registered.consumer,
          expected: { rawCount: 0, outputCount: 0, after: undefined },
          entries: [
            {
              rawOrdinal: 0,
              outputOrdinal: 0,
              payload: { hit: { id: book, sort: after }, owner: { original: book, terminal: book } },
            },
          ],
          after,
          rawExhausted: true,
        },
        readContext(),
      ),
    ).toMatchObject({ status: 'appended' });
    const retained = await custody.retainPreparedSegments(
      {
        ...build,
        covered: begun.bootstrap.covered,
        build: begun.bootstrap.id,
        generation: 1n,
        rawCount: 1,
        outputCount: 1,
        expiresAt: Date.now() + 60000,
      },
      readContext(),
    );
    expect(retained.status).toBe('retained');
    if (retained.status !== 'retained') throw new Error(retained.reason);
    const adopted = await binding.adopt({ bootstrap: begun.bootstrap.id, queried: retained.queried }, readContext());
    expect(adopted.status).toBe('adopted');
    const acquired = await custody.acquire(retained.queried, readContext());
    expect(acquired.status).toBe('acquired');
    if (acquired.status !== 'acquired') throw new Error(acquired.reason);
    try {
      for (const ownRows of [[{ original: book, terminal: book }], []]) {
        const execution = {
          id: crypto.randomUUID(),
          start: begun.bootstrap.covered,
          ownRows,
        };
        expect((await custody.appendExecution({ use: acquired.use, execution }, readContext())).status).toBe(
          'appended',
        );
        const joined = await binding.join({ queried: retained.queried, execution: execution.id }, readContext());
        expect(joined.status).toBe('joined');
        if (joined.status !== 'joined') throw new Error(joined.reason);
        expect(joined.execution).toEqual(execution);
        expect(joined.definition).toEqual(resolved.definition);
        expect(joined.covered).toEqual(begun.bootstrap.covered);
      }
    } finally {
      await custody.release(acquired.use, readContext());
    }
    const diagnostic = await binding.join({ queried: retained.queried }, readContext());
    expect(diagnostic.status === 'joined' && diagnostic.execution).toBeNull();
    expect(
      await binding.join({ queried: retained.queried, execution: crypto.randomUUID() }, readContext()),
    ).toMatchObject({ reason: 'execution_missing' });
    const recovered = await createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access).recover(
      { bootstrap: begun.bootstrap.id },
      readContext(),
    );
    expect(recovered.status).toBe('adopted');
    const readOriginal = (observation?: string, covered = begun.bootstrap.covered) =>
      readGenerationPublicationCustody(f.db.pool, registered.consumer, 0, readContext(), observation, {
        bootstrap: covered,
        snapshot: 'prepared',
      });
    const retainDirect = (build: string, generation: bigint, covered = begun.bootstrap.covered) =>
      custody.retainPrepared(
        {
          registration: registered.registration,
          covered,
          build,
          generation,
          rows: [{ original: book, terminal: book }],
          expiresAt: Date.now() + 60_000,
        },
        readContext(),
      );
    const extraRetained: (typeof retained.queried)[] = [];
    try {
      // These direct records have the same coverage and rows, but different immutable preparation identities.
      for (const [build, generation] of [
        [begun.bootstrap.id, 2n],
        [`0:${crypto.randomUUID()}`, 1n],
      ] as const) {
        const other = await retainDirect(build, generation);
        if (other.status !== 'retained') throw new Error(other.reason);
        extraRetained.push(other.queried);
        expect(await readOriginal(other.queried.snapshot.observation)).toMatchObject({ reason: 'binding_mismatch' });
      }
      expect(await readOriginal()).toMatchObject({ queried: retained.queried });
      expect(
        await readOriginal(retained.queried.snapshot.observation, { observation: `0:${crypto.randomUUID()}` }),
      ).toMatchObject({
        queried: null,
      });
      expect(
        await readGenerationPublicationCustody(f.db.pool, registered.consumer, 0, readContext(), undefined, {
          bootstrap: begun.bootstrap.covered,
          snapshot: 'pit',
        }),
      ).toMatchObject({ queried: null });
      expect(
        await readGenerationPublicationCustody(
          f.db.pool,
          { ...registered.consumer, incarnation: crypto.randomUUID() },
          0,
          readContext(),
          retained.queried.snapshot.observation,
          { bootstrap: begun.bootstrap.covered, snapshot: 'prepared' },
        ),
      ).toMatchObject({ reason: 'definition_missing' });
      // A direct copy cannot replace the segments that own this immutable build.
      expect(await retainDirect(begun.bootstrap.id, 1n)).toMatchObject({ reason: 'binding_mismatch' });
      const replay = await custody.retainPreparedSegments(
        { ...build, covered: begun.bootstrap.covered, rawCount: 1, outputCount: 1, expiresAt: Date.now() + 60_000 },
        readContext(),
      );
      expect(replay).toMatchObject({ status: 'retained', queried: retained.queried });
      expect(await readOriginal(retained.queried.snapshot.observation)).toMatchObject({ queried: retained.queried });

      // Legacy direct builds allow two independent observations of the same cut.
      const directCut = { ...begun.bootstrap.covered, observation: `0:${crypto.randomUUID()}` };
      for (let i = 0; i < 2; i++) {
        const sibling = await retainDirect(directCut.observation, 1n, directCut);
        if (sibling.status !== 'retained') throw new Error(sibling.reason);
        extraRetained.push(sibling.queried);
        expect(await readOriginal(sibling.queried.snapshot.observation, directCut)).toMatchObject({
          queried: sibling.queried,
        });
      }
      expect(await readOriginal(undefined, directCut)).toMatchObject({ reason: 'definition_missing' });
      // Closing Search custody invalidates this immutable observation without borrowing another cut.
      await custody.closeObservation(retained.queried, search, readContext());
      expect(await readOriginal(retained.queried.snapshot.observation)).toMatchObject({ queried: null });
      expect((await binding.join({ queried: retained.queried }, readContext())).status).not.toBe('joined');
      expect(await binding.abort({ bootstrap: begun.bootstrap.id }, readContext())).toMatchObject({
        status: 'pending',
      });
    } finally {
      for (const copy of extraRetained) await custody.closeObservation(copy, search, readContext());
    }
  } finally {
    await custody.close();
    if (created) await search.request('DELETE', `/${index}`);
    await f.close();
  }
}, 300000);

test('adopted serving handoff preserves live work and releases only the exact interrupted registration', async () => {
  const { createPublicFilterCustody } = await import('../../src/search/public-filter-custody.ts');
  const { createOpenSearch } = await import('../../src/search/opensearch.ts');
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const index = `adopted-handoff-${crypto.randomUUID()}`;
  const custody = createPublicFilterCustody(f.db.pool);
  try {
    await search.request('PUT', `/${index}`, { settings: { number_of_shards: 1, number_of_replicas: 0 } });
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const resolved = await binding.resolve(
      {
        source: publicFilterSource(f.config),
        meaning: f.meaning,
        capture: { sort: 'id', size: 10, filterDocument: undefined, text: undefined },
      },
      readContext(),
    );
    if (resolved.status !== 'resolved') throw new Error(resolved.reason);
    const stored = await custody.register(
      { definition: resolved.definition, physicalTarget: index, consumerGeneration: '1', projectionGeneration: '1' },
      search,
      readContext(),
    );
    if (stored.status !== 'registered') throw new Error(stored.reason);
    const bootstrap = crypto.randomUUID();
    const build = '0:' + bootstrap;
    // Stage only the interrupted request. This fixture neither publishes a generation nor serves a search.
    await f.db.pool.query(
      `INSERT INTO semantic.public_filter_bootstrap
         (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,owner_epoch,
          source_position,state,coverage_publication,coverage_generation)
       SELECT 0,$1,$2,$3,$4,'pit',pg_current_snapshot(),epoch,position,'begun',$5,0
       FROM core.partition WHERE partition_no=0`,
      [
        bootstrap,
        resolved.definition.readDefinition,
        bootstrap,
        JSON.stringify(tree(stored.consumer, 'value')),
        crypto.randomUUID(),
      ],
    );
    const pit = await custody.openPit(
      { registration: stored.registration, covered: { observation: build }, keepAliveMs: 30_000 },
      search,
      readContext(),
    );
    if (pit.status !== 'retained') throw new Error(pit.reason);
    const state = {
      registration: stored.registration,
      bootstrap: { id: build },
      queried: pit.queried,
      adopted: false,
    };
    const work = JSON.stringify(tree(state, 'value'));
    const observation = pit.queried.snapshot.observation;
    const claim = () =>
      f.db.pool.query(
        'UPDATE search.public_filter_registration SET consumer_bootstrap=$2,consumer_work=$3 WHERE partition_no=0 AND id=$1',
        [stored.registration.id, build, work],
      );
    const handoff = (encoded = work) =>
      binding.releaseAdoptedRegistration!(
        { bootstrap: build, registration: stored.registration.id, observation, work: encoded },
        readContext(),
      );
    await claim();
    expect((await handoff()).status).toBe('pending');
    await f.db.pool.query(
      "UPDATE semantic.public_filter_bootstrap SET state='adopted',queried=$2 WHERE partition_no=0 AND bootstrap=$1",
      [bootstrap, observation],
    );
    expect((await handoff()).status).toBe('pending');
    await f.db.pool.query(
      'UPDATE search.public_filter_observation SET expires_at=$2 WHERE partition_no=0 AND observation=$1',
      [observation, Date.now() - 1],
    );
    expect((await handoff(JSON.stringify(tree({ ...state, rounds: 1 }, 'value')))).status).toBe('pending');
    const concurrent = await Promise.all([handoff(), handoff()]);
    expect(concurrent.map((result) => result.status).sort()).toEqual(['pending', 'released']);
    const retained = async () =>
      (
        await f.db.pool.query(
          `SELECT r.consumer_work AS claim,o.consumer_bootstrap,o.consumer_work AS observed,b.state FROM search.public_filter_registration r
       JOIN search.public_filter_observation o ON (o.partition_no,o.registration)=(r.partition_no,r.id)
       JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(r.partition_no,$3)
       WHERE (r.partition_no,r.id)=(0,$1) AND o.observation=$2`,
          [stored.registration.id, observation, bootstrap],
        )
      ).rows[0];
    expect(await retained()).toEqual({
      claim: null,
      consumer_bootstrap: build,
      observed: JSON.stringify(tree({ ...state, adopted: true }, 'value')),
      state: 'adopted',
    });
    // A legacy interrupted clear may have left an independently advanced page on that observation.
    const advanced = JSON.stringify(tree({ ...state, adopted: true, rounds: 2 }, 'value'));
    await claim();
    await f.db.pool.query(
      'UPDATE search.public_filter_observation SET consumer_work=$2 WHERE partition_no=0 AND observation=$1',
      [observation, advanced],
    );
    expect((await handoff()).status).toBe('released');
    expect(await retained()).toEqual({
      claim: null,
      consumer_bootstrap: build,
      observed: advanced,
      state: 'adopted',
    });

    // An older opener can retain a different PIT than the one Source adopted for this same cut.
    const otherId = crypto.randomUUID();
    const otherCut = '0:' + otherId;
    await f.db.pool.query(
      `INSERT INTO semantic.public_filter_bootstrap
         (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,owner_epoch,
          source_position,state,coverage_publication,coverage_generation)
       SELECT partition_no,$2::uuid,read_definition,($2::uuid)::text,consumer,snapshot_kind,pg_current_snapshot(),owner_epoch,
              source_position,'begun',coverage_publication,coverage_generation
       FROM semantic.public_filter_bootstrap WHERE partition_no=0 AND bootstrap=$1`,
      [bootstrap, otherId],
    );
    const open = () =>
      custody.openPit(
        { registration: stored.registration, covered: { observation: otherCut }, keepAliveMs: 30_000 },
        search,
        readContext(),
      );
    const loser = await open(),
      winner = await open();
    if (loser.status !== 'retained' || winner.status !== 'retained') throw new Error('Two original PITs required');
    expect(loser.queried.snapshot.observation).not.toBe(winner.queried.snapshot.observation);
    const splitWork = JSON.stringify(tree({ ...state, bootstrap: { id: otherCut }, queried: loser.queried }, 'value'));
    const split = (work = splitWork) =>
      binding.releaseAdoptedRegistration!(
        {
          registration: stored.registration.id,
          work,
          bootstrap: otherCut,
          observation: loser.queried.snapshot.observation,
        },
        readContext(),
      );
    await f.db.pool.query(
      "UPDATE semantic.public_filter_bootstrap SET state='adopted',queried=$2 WHERE partition_no=0 AND bootstrap=$1",
      [otherId, winner.queried.snapshot.observation],
    );
    await f.db.pool.query(
      'UPDATE search.public_filter_registration SET consumer_bootstrap=$2,consumer_work=$3 WHERE partition_no=0 AND id=$1',
      [stored.registration.id, otherCut, splitWork],
    );
    const expire = (observation: string) =>
      f.db.pool.query(
        'UPDATE search.public_filter_observation SET expires_at=$2 WHERE partition_no=0 AND observation=$1',
        [observation, Date.now() - 1],
      );
    await expire(loser.queried.snapshot.observation);
    expect((await split()).status).toBe('pending');
    await expire(winner.queried.snapshot.observation);
    const uncertain = JSON.stringify(
      tree(
        {
          ...state,
          bootstrap: { id: otherCut },
          queried: loser.queried,
          dispatch: { state: 'uncertain' },
        },
        'value',
      ),
    );
    const storeWork = (value: string) =>
      f.db.pool.query('UPDATE search.public_filter_registration SET consumer_work=$2 WHERE partition_no=0 AND id=$1', [
        stored.registration.id,
        value,
      ]);
    await storeWork(uncertain);
    expect((await split(uncertain)).status).toBe('pending');
    await storeWork(splitWork);
    const both = await split();
    if (both.status !== 'closing') throw new Error('Both original observations must drain');
    expect(both.observations).toEqual(
      [loser.queried, winner.queried].sort((a, b) => a.snapshot.observation.localeCompare(b.snapshot.observation)),
    );
    expect((await custody.closeObservation(loser.queried, search, readContext())).status).toBe('closed');
    const remaining = await split();
    expect(remaining).toMatchObject({ status: 'closing', observations: [winner.queried] });
    expect((await custody.closeObservation(winner.queried, search, readContext())).status).toBe('closed');
    expect((await Promise.all([split(), split()])).map((x) => x.status).sort()).toEqual(['pending', 'released']);
    expect(
      (
        await f.db.pool.query(
          'SELECT consumer_work,consumer_bootstrap FROM search.public_filter_registration WHERE partition_no=0 AND id=$1',
          [stored.registration.id],
        )
      ).rows,
    ).toEqual([{ consumer_work: null, consumer_bootstrap: null }]);

    const job = { consumer: stored.consumer, job: '0:bootstrap:' + encodeURIComponent(build) };
    const retired = (input = job) => readExpiredServingRepair(f.db.pool, input, readContext().deadline);
    expect((await custody.closeObservation(pit.queried, search, readContext())).status).toBe('closed');
    expect(await retired()).toBeUndefined(); // Its immutable coverage publication still owns the observation.

    // Recreate the persisted shape of an ordinary request whose reader closed before the retry.
    const ordinary = crypto.randomUUID();
    const ordinaryBuild = '0:' + ordinary;
    const copy = await custody.openPit(
      { registration: stored.registration, covered: { observation: ordinaryBuild }, keepAliveMs: 30_000 },
      search,
      readContext(),
    );
    if (copy.status !== 'retained') throw new Error(copy.reason);
    const copyId = copy.queried.snapshot.observation;
    const ordinaryJob = { consumer: stored.consumer, job: '0:bootstrap:' + encodeURIComponent(ordinaryBuild) };
    await f.db.pool.query(
      `INSERT INTO semantic.public_filter_bootstrap (partition_no,bootstrap,read_definition,request_key,consumer,
        snapshot_kind,native_snapshot,owner_epoch,source_position,state,queried)
       SELECT 0,$1,read_definition,$2,consumer,'pit',pg_current_snapshot(),owner_epoch,source_position,'adopted',$3
       FROM semantic.public_filter_bootstrap WHERE partition_no=0 AND bootstrap=$4`,
      [ordinary, ordinaryBuild, copyId, bootstrap],
    );
    const saveOrdinary = (dispatch: unknown) =>
      f.db.pool.query(
        'UPDATE search.public_filter_observation SET consumer_work=$2,consumer_bootstrap=$3 WHERE partition_no=0 AND observation=$1',
        [
          copyId,
          JSON.stringify(
            tree(
              {
                registration: stored.registration,
                bootstrap: { id: ordinaryBuild },
                adopted: true,
                queried: copy.queried,
                materializing: null,
                dispatch,
              },
              'value',
            ),
          ),
          ordinaryBuild,
        ],
      );
    await saveOrdinary(null);
    await expire(copyId);
    expect(await retired(ordinaryJob)).toBeUndefined();
    expect((await custody.closeObservation(copy.queried, search, readContext())).status).toBe('closed');
    await saveOrdinary({ state: 'uncertain' });
    expect(await retired(ordinaryJob)).toBeUndefined();
    await saveOrdinary(null);
    expect(
      await retired({ ...ordinaryJob, consumer: { ...stored.consumer, incarnation: crypto.randomUUID() } }),
    ).toBeUndefined();
    expect(await retired(ordinaryJob)).toEqual([]);
    expect(await retired({ ...ordinaryJob, job: copyId })).toEqual([]);
  } finally {
    await custody.close();
    await search.request('DELETE', `/${index}`);
    await f.close();
  }
}, 300000);

async function retireClosedPreparation(retainedPage: boolean, ordinary = false) {
  const { createPublicFilterCustody } = await import('../../src/search/public-filter-custody.ts');
  const { createOpenSearch } = await import('../../src/search/opensearch.ts');
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const index = `preparation-retire-${crypto.randomUUID()}`;
  const custody = createPublicFilterCustody(f.db.pool);
  try {
    await search.request('PUT', `/${index}`, { settings: { number_of_shards: 1, number_of_replicas: 0 } });
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const resolved = await binding.resolve(
      {
        source: publicFilterSource(f.config),
        meaning: f.meaning,
        capture: { sort: 'id', size: 10, filterDocument: undefined, text: undefined },
      },
      readContext(),
    );
    if (resolved.status !== 'resolved') throw new Error(resolved.reason);
    const stored = await custody.register(
      {
        definition: resolved.definition,
        physicalTarget: index,
        consumerGeneration: '1',
        projectionGeneration: '1',
      },
      search,
      readContext(),
    );
    if (stored.status !== 'registered') throw new Error(stored.reason);
    const bootstrap = crypto.randomUUID();
    const build = '0:' + bootstrap;
    // Stage only the interrupted request. This fixture neither publishes a generation nor serves a search.
    await f.db.pool.query(
      `INSERT INTO semantic.public_filter_bootstrap
     (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,owner_epoch,
      source_position,state,coverage_publication,coverage_generation)
   SELECT 0,$1,$2,$3,$4,'prepared',pg_current_snapshot(),epoch,position,'begun',$5,0
   FROM core.partition WHERE partition_no=0`,
      [
        bootstrap,
        resolved.definition.readDefinition,
        bootstrap,
        JSON.stringify(tree(stored.consumer, 'value')),
        ordinary ? null : crypto.randomUUID(),
      ],
    );
    const pit = await custody.openPit(
      { registration: stored.registration, covered: { observation: build }, keepAliveMs: 30_000 },
      search,
      readContext(),
    );
    if (pit.status !== 'retained') throw new Error(pit.reason);
    const prepared = retainedPage
      ? await custody.retainPrepared(
          {
            registration: stored.registration,
            covered: { observation: build },
            build,
            generation: 1n,
            rows: [],
            expiresAt: Date.now() + 300_000,
          },
          readContext(),
        )
      : undefined;
    if (prepared && prepared.status !== 'retained') throw new Error(prepared.reason);
    const retained = {
      registration: stored.registration,
      bootstrap: { id: build },
      materializing: pit.queried,
      queried: prepared?.queried ?? null,
      adopted: false,
    };
    const work = JSON.stringify(tree(retained, 'value'));
    const request = {
      bootstrap: build,
      closedPreparation: {
        registration: stored.registration.id,
        observation: pit.queried.snapshot.observation,
        work,
      },
    };
    const args = [stored.registration.id, build];
    await f.db.pool.query(
      'UPDATE search.public_filter_registration SET consumer_bootstrap=$2,consumer_work=$3 WHERE partition_no=0 AND id=$1',
      [...args, work],
    );
    await f.db.pool.query(
      `INSERT INTO search.public_filter_prepared (partition_no,registration,build,generation,rows,segment_state,raw_count)
   VALUES(0,$1,$2,1,'[]','building',19)
   ON CONFLICT (partition_no,registration,build,generation) DO UPDATE SET segment_state='building',raw_count=19`,
      args,
    );
    await f.db.pool.query(
      `INSERT INTO search.public_filter_preparation_segment(partition_no,registration,build,generation,raw_ordinal,payload)
   SELECT 0,$1,$2,1,n,'{}' FROM generate_series(0,18) n`,
      args,
    );
    const remaining = async () =>
      Number(
        (
          await f.db.pool.query(
            'SELECT count(*) FROM search.public_filter_preparation_segment WHERE partition_no=0 AND registration=$1 AND build=$2',
            args,
          )
        ).rows[0].count,
      );
    expect((await binding.abort(request, readContext())).status).toBe('pending');
    expect(await remaining()).toBe(19);
    if (ordinary) {
      const fence = (expected = work) =>
        binding.fenceExpiredRegistration!(
          { bootstrap: build, registration: stored.registration.id, work: expected },
          readContext(),
        );
      expect((await fence()).status).toBe('pending');
      await f.db.pool.query(
        'UPDATE search.public_filter_observation SET expires_at=$2 WHERE partition_no=0 AND observation=$1',
        [pit.queried.snapshot.observation, Date.now() - 1],
      );
      expect((await fence(JSON.stringify(tree({ ...retained, rounds: 99 }, 'value')))).status).toBe('pending');
      expect((await fence()).status).toBe('fenced');
      expect((await binding.abort(request, readContext())).status).toBe('pending');
      expect(await remaining()).toBe(19);
    }
    if (prepared) {
      const fence = (expected = work) =>
        binding.fenceExpiredRegistration!(
          {
            bootstrap: build,
            registration: stored.registration.id,
            work: expected,
          },
          readContext(),
        );
      expect((await fence()).status).toBe('pending');
      const expire = (observation: string) =>
        f.db.pool.query(
          'UPDATE search.public_filter_observation SET expires_at=$2 WHERE partition_no=0 AND observation=$1',
          [observation, Date.now() - 1],
        );
      await expire(prepared.queried.snapshot.observation);
      expect((await fence()).status).toBe('pending');
      await expire(pit.queried.snapshot.observation);
      expect((await fence(JSON.stringify(tree({ ...retained, rounds: 99 }, 'value')))).status).toBe('pending');
      expect((await fence()).status).toBe('fenced');
      expect((await binding.recover({ bootstrap: build }, readContext())).status).toBe('pending');
      expect((await binding.abort(request, readContext())).status).toBe('pending');
      expect((await custody.closeObservation(prepared.queried, search, readContext())).status).toBe('closed');
      expect((await fence()).status).toBe('fenced');
      expect((await binding.abort(request, readContext())).status).toBe('pending');
    }
    expect((await custody.closeObservation(pit.queried, search, readContext())).status).toBe('closed');
    const wrongWork = JSON.stringify(tree({ ...retained, revision: 2 }, 'value'));
    expect(
      (
        await binding.abort(
          { ...request, closedPreparation: { ...request.closedPreparation, work: wrongWork } },
          readContext(),
        )
      ).status,
    ).toBe('pending');
    expect(await remaining()).toBe(19);
    expect((await binding.abort(request, readContext())).status).toBe('pending');
    expect(await remaining()).toBe(3);
    const retries = await Promise.all([binding.abort(request, readContext()), binding.abort(request, readContext())]);
    expect(retries.map((r) => r.status).sort()).toEqual(['aborted', 'pending']);
    expect(await remaining()).toBe(0);
    expect(
      (
        await f.db.pool.query(
          'SELECT consumer_bootstrap,consumer_work FROM search.public_filter_registration WHERE partition_no=0 AND id=$1',
          [stored.registration.id],
        )
      ).rows[0],
    ).toEqual({ consumer_bootstrap: null, consumer_work: null });
    expect(
      (
        await f.db.pool.query(
          'SELECT state FROM semantic.public_filter_bootstrap WHERE partition_no=0 AND bootstrap=$1',
          [bootstrap],
        )
      ).rows[0].state,
    ).toBe('aborted');
    expect(
      (
        await f.db.pool.query(
          'SELECT FROM search.public_filter_prepared WHERE partition_no=0 AND registration=$1 AND build=$2',
          args,
        )
      ).rowCount,
    ).toBe(0);
    if (ordinary) {
      const job = { consumer: stored.consumer, job: '0:bootstrap:' + encodeURIComponent(build) };
      expect(await readExpiredServingRepair(f.db.pool, job, Date.now() + 5000)).toEqual([]);
      const parent = crypto.randomUUID();
      const child = crypto.randomUUID();
      const root = crypto.randomUUID();
      for (const id of [child, root]) {
        await f.db.pool.query(
          `INSERT INTO semantic.public_filter_bootstrap
           (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
            owner_epoch,source_position,state,coverage_publication,coverage_generation)
           SELECT partition_no,$2,read_definition,$2::uuid::text,consumer,snapshot_kind,native_snapshot,
                  owner_epoch,source_position,state,$3,0 FROM semantic.public_filter_bootstrap
           WHERE partition_no=0 AND bootstrap=$1`,
          [bootstrap, id, parent],
        );
      }
      const retired = (id: string) =>
        readExpiredServingRepair(
          f.db.pool,
          {
            consumer: stored.consumer,
            job: '0:bootstrap:' + encodeURIComponent('0:' + id),
          },
          Date.now() + 5000,
        );
      expect(await retired(child)).toBeUndefined();
      const parentBuild = '0:' + root;
      await f.db.pool.query(
        `INSERT INTO search.generation_publication
         (job,physical_target,consumer,prefix,generation,family,native_incarnation,kinds,source_home,binding,
          activated_at,phase,bootstrap,queried,execution)
         VALUES($1,$2,$3,'source-repair-',1,'subjects',$4,'{}',0,$5,now()::text,'active',$6,$7,$8)`,
        [
          parent,
          index,
          stored.consumer,
          stored.consumer.incarnation,
          { readDefinition: resolved.definition.readDefinition },
          parentBuild,
          JSON.stringify(pit.queried),
          parentBuild,
        ],
      );
      expect(await retired(root)).toBeUndefined();
      expect(await retired(child)).toEqual([]);
      expect(
        (
          await f.db.pool.query(
            'SELECT bootstrap,phase FROM search.generation_publication WHERE partition_no=0 AND job=$1',
            [parent],
          )
        ).rows,
      ).toEqual([{ bootstrap: parentBuild, phase: 'active' }]);
      const fresh = await advanceNativePublicFilterPreparation(
        binding,
        {
          source: publicFilterSource(f.config),
          meaning: f.meaning,
          capture: resolved.definition.capture,
          consumer: stored.consumer,
          snapshot: 'prepared',
        },
        readContext(),
      );
      expect(fresh?.status === 'preparing' || fresh?.status === 'begun').toBe(true);
      if (fresh && 'bootstrap' in fresh) expect(fresh.bootstrap.id).not.toBe(build);
    }
  } finally {
    await custody.close();
    await search.request('DELETE', `/${index}`);
    await f.close();
  }
}
test(
  'a closed materializing PIT retires only its matching unadopted build in bounded batches',
  () => retireClosedPreparation(false),
  120_000,
);
test(
  'an expired unadopted prepared observation closes both original copies before releasing its claim',
  () => retireClosedPreparation(true),
  120_000,
);
test(
  'an ordinary preparation fences its exact expired materializing PIT and releases its registration for a fresh build',
  () => retireClosedPreparation(false, true),
  120_000,
);

test('native Source repair receipts revalidate original steps, replay, and current ownership without completing an incomplete cut', async () => {
  const { createPublicFilterCustody } = await import('../../src/search/public-filter-custody.ts');
  const { createOpenSearch } = await import('../../src/search/opensearch.ts');
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture({ isolated: true });
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const index = `source-repair-${crypto.randomUUID()}`;
  const custody = createPublicFilterCustody(f.db.pool);
  let created = false;
  try {
    const person = await f.create();
    const book = await f.create('schema:Book', {
      'schema:author': [
        {
          property: { id: 'schema:author' },
          value: { type: 'value', content: person },
          qualifiers: [],
        },
      ],
    });
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const source = publicFilterSource(f.config);
    const capture = {
      sort: 'id' as const,
      size: 10,
      filterDocument: undefined,
      text: undefined,
    };
    const resolved = await binding.resolve({ source, meaning: f.meaning, capture }, readContext());
    if (resolved.status !== 'resolved') throw new Error(resolved.reason);
    await search.request('PUT', `/${index}`, {
      settings: { number_of_shards: 1, number_of_replicas: 0 },
    });
    created = true;
    const registered = await custody.register(
      {
        definition: resolved.definition,
        physicalTarget: index,
        consumerGeneration: '1',
        projectionGeneration: '1',
      },
      search,
      readContext(),
    );
    if (registered.status !== 'registered') throw new Error(registered.reason);
    const begun = await prepareSource(f, binding, {
      source,
      meaning: f.meaning,
      capture,
      consumer: registered.consumer,
      snapshot: 'prepared',
    });
    if (begun.status !== 'begun') throw new Error(begun.reason);
    const retained = await custody.retainPrepared(
      {
        registration: registered.registration,
        covered: begun.bootstrap.covered,
        build: begun.bootstrap.id,
        generation: 1n,
        rows: [{ original: book, terminal: book }],
        expiresAt: Date.now() + 600000,
      },
      readContext(),
    );
    if (retained.status !== 'retained') throw new Error(retained.reason);
    expect(
      (await binding.adopt({ bootstrap: begun.bootstrap.id, queried: retained.queried }, readContext())).status,
    ).toBe('adopted');
    const acquired = await custody.acquire(retained.queried, readContext());
    if (acquired.status !== 'acquired') throw new Error(acquired.reason);
    const execution = crypto.randomUUID();
    try {
      expect(
        (
          await custody.appendExecution(
            {
              use: acquired.use,
              execution: {
                id: execution,
                start: begun.bootstrap.covered,
                ownRows: [{ original: book, terminal: book }],
              },
            },
            readContext(),
          )
        ).status,
      ).toBe('appended');
    } finally {
      await custody.release(acquired.use, readContext());
    }
    const original = {
      bootstrap: begun.bootstrap.id,
      queried: retained.queried,
      execution,
    };
    const forged: NativeSourceRepairLocator = {
      bootstrap: original.bootstrap,
      execution,
      step: crypto.randomUUID(),
      locatorDigest: '0'.repeat(64),
    };
    expect(
      (await binding.readRepairReceipt({ receipt: forged, queried: retained.queried, execution }, readContext()))
        .status,
    ).not.toBe('verified');
    expect((await binding.settle(original, readContext())).status).not.toBe('joined');

    // Ordinary native pages are the only way to reach the original produced step. No fixture receipt setter.
    let frontier: string | null = null;
    let found = false;
    // At most 32 empty-home batches cover 4096 partitions; the extra budget is
    // for the real subject advancement and projection receipts in this fixture.
    for (let steps = 0; steps < 128; steps++) {
      const request = { ...original, frontier, inputLimit: 256 };
      const page = await binding.repairPage(request, readContext());
      expect(page.status).toBe('progress');
      if (page.status !== 'progress') throw new Error(`Native repair stopped: ${page.status}`);
      if (steps === 0) {
        const sharedDeadline = readContext();
        const root = { ...original, predecessor: null };
        expect(
          await withNativePublicFilterRepairReadBatch(binding, original, sharedDeadline, () =>
            binding.readRepairStep(root, sharedDeadline),
          ),
        ).toMatchObject({ reason: 'owner_unavailable' });
        const scan = await binding.readRepairStep(root, readContext());
        expect(scan).toMatchObject({ status: 'verified', predecessor: null, complete: false, receipts: [] });
        if (scan.status !== 'verified') throw new Error(scan.reason);
        await withNativePublicFilterRepairReadBatch(binding, original, sharedDeadline, async () => {
          const first = await binding.readRepairStep(root, sharedDeadline);
          const second = await binding.readRepairStep(root, sharedDeadline);
          expect(first.status).toBe('verified');
          expect(second).toMatchObject({ status: 'verified', step: page.frontier, receipts: [] });
          expect(second.cost.inputKeys).toBeLessThan(first.cost.inputKeys);
          expect(second.cost.frontierWrites).toBe(0);
          expect(second.cost.inputKeys).toBeGreaterThan(0);
        });
        expect(nativePublicFilterRepairEvidence(binding, scan)).toEqual({
          repairs: [],
          account: null,
          usesProjectionBuild: false,
        });
        expect(nativePublicFilterRepairEvidence(binding, structuredClone(scan))).toBeUndefined();
        const restarted = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
        expect(nativePublicFilterRepairEvidence(restarted, scan)).toBeUndefined();
        const replay = await restarted.repairPage(request, readContext());
        expect(replay).toMatchObject({ status: 'progress', frontier: page.frontier, repairs: [] });
      }
      const repair = page.repairs.find((entry) => entry.source.subject === book);
      if (!repair) {
        frontier = page.frontier;
        continue;
      }
      found = true;
      const stepInput = { ...original, predecessor: frontier };
      // A second consumer replaces the mutable projection build before this
      // execution verifies the exact Source page it already retained.
      const competing = await publicFilterSource(f.config).readPublicFilterProjectionPage({
        subject: book,
        meaning: f.meaning,
        inputLimit: request.inputLimit,
        frontier: null,
        context: readContext(),
      });
      if (repair.projection.status !== 'complete' || competing.status !== 'complete')
        throw new Error('Both native projections must complete');
      expect(competing.frontier.build).not.toBe(repair.projection.frontier.build);
      const step = await binding.readRepairStep(stepInput, readContext());
      expect(step).toMatchObject({
        status: 'verified',
        step: page.frontier,
        predecessor: frontier,
        complete: false,
      });
      if (step.status !== 'verified') throw new Error('Native Source repair step was not verified');
      expect(step.receipts.map((receipt) => receipt.locatorDigest)).toEqual(
        page.repairs.map((entry) => entry.receipt.locatorDigest),
      );
      expect(nativePublicFilterRepairEvidence(binding, step)?.repairs.map((entry) => entry.receipt)).toEqual(
        page.repairs.map((entry) => entry.receipt),
      );
      const recovered = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
      const replay = await recovered.repairPage(request, readContext());
      expect(replay.status).toBe('progress');
      if (replay.status !== 'progress') throw new Error('Lost-response replay did not recover the native step');
      expect(replay.frontier).toBe(page.frontier);
      expect(replay.repairs.map((entry) => entry.receipt.step)).toEqual(
        page.repairs.map((entry) => entry.receipt.step),
      );
      const receipt: NativeSourceRepairLocator = JSON.parse(JSON.stringify(repair.receipt));
      const read = { receipt, queried: retained.queried, execution };
      expect((await recovered.readRepairReceipt(read, readContext())).status).toBe('verified');
      expect(
        (
          await recovered.readRepairReceipt(
            { ...read, receipt: { ...receipt, locatorDigest: 'f'.repeat(64) } },
            readContext(),
          )
        ).status,
      ).not.toBe('verified');
      expect(
        (await recovered.readRepairReceipt({ ...read, execution: crypto.randomUUID() }, readContext())).status,
      ).not.toBe('verified');
      expect((await recovered.repairPage({ ...request, inputLimit: 1 }, readContext())).status).not.toBe('progress');
      expect((await recovered.settle(original, readContext())).status).not.toBe('joined');
      const owner = (
        await f.db.admin.query<{ epoch: number; write_state: string; moved_to: string | null }>(
          'SELECT epoch,write_state,moved_to FROM core.partition WHERE partition_no=$1',
          [repair.source.partition],
        )
      ).rows[0]!;
      try {
        const settlementDeadline = readContext();
        await withNativePublicFilterRepairReadBatch(recovered, original, settlementDeadline, async () => {
          expect(await recovered.readRepairStep(stepInput, settlementDeadline)).toMatchObject({
            status: 'verified',
            step: step.step,
            receipts: step.receipts,
          });
          await setNativePartitionEpochForFixture(f.db, repair.source.partition, owner.epoch + 1);
          expect((await recovered.readRepairStep(stepInput, settlementDeadline)).status).not.toBe('verified');
          expect((await recovered.readRepairReceipt(read, readContext())).status).not.toBe('verified');
        });
      } finally {
        await setNativePartitionEpochForFixture(f.db, repair.source.partition, owner.epoch);
      }
      expect((await recovered.readRepairReceipt(read, readContext())).status).toBe('verified');
      try {
        await f.db.admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [
          repair.source.partition,
        ]);
        expect((await recovered.readRepairReceipt(read, readContext())).status).not.toBe('verified');
      } finally {
        await f.db.admin.query('UPDATE core.partition SET write_state=$2,moved_to=$3 WHERE partition_no=$1', [
          repair.source.partition,
          owner.write_state,
          owner.moved_to,
        ]);
      }
      expect((await recovered.readRepairReceipt(read, readContext())).status).toBe('verified');
      await f.propose(book, person);
      expect((await recovered.readRepairReceipt(read, readContext())).status).not.toBe('verified');
      break;
    }
    expect(found).toBe(true);
  } finally {
    await custody.close();
    if (created) await search.request('DELETE', `/${index}`);
    await f.close();
  }
}, 300000);

test('Native public Source repair step and complete original cut are durably revalidated before joining genuine Search dispatch settlement without current ACK or incomplete enumeration substitutes', async () => {
  const { readPublicFilterConsumerCustody, readPublicFilterRepairSettlement, withPublicFilterRepairAllowance } =
    await import('../../src/search/public-filter-custody.ts');
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture({ isolated: true });
  let consumer: Awaited<ReturnType<typeof consumerFixture>> | undefined;
  try {
    const source = publicFilterSource(f.config);
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    consumer = await consumerFixture(f, source);
    const capture = await capturedConsumer(
      f,
      consumer,
      { sort: 'id', size: 10, filterDocument: undefined, text: undefined },
      'prepared',
    );
    const firstBuild = await f.db.pool.query<{ build: string; delivery: string | null }>(
      `SELECT o.prepared_build AS build,r.consumer_bootstrap AS delivery
       FROM search.public_filter_registration r JOIN search.public_filter_observation o
         ON (o.partition_no,o.registration)=(r.partition_no,r.id)
       WHERE r.physical_target=$1 AND o.prepared_build IS NOT NULL`,
      [consumer.physicalTarget],
    );
    if (capture.queried.snapshot.kind !== 'prepared') throw new Error('Missing original prepared build');
    expect(firstBuild.rows).toEqual([{ build: capture.queried.snapshot.build, delivery: null }]);
    const query = await consumer.operations.query(capture.queried, readContext());
    expect(query.status).toBe('queried');
    if (query.status !== 'queried') throw new Error(`Native default query ${query.status}`);
    const retained = await readPublicFilterConsumerCustody(
      f.db.pool,
      { queried: query.queried, execution: query.execution },
      readContext(),
    );
    expect(retained.status).toBe('found');
    if (retained.status !== 'found' || !retained.execution) throw new Error('Missing actual Search execution');
    // The completed reader returned its lease. An ordinary FINAL cannot borrow the publication proof.
    const finished = await f.db.pool.query<{ state: string; held: boolean }>(
      `SELECT pg.state,EXISTS(SELECT 1 FROM search.public_filter_reference f
         WHERE (f.partition_no,f.observation,f.token)=(pg.partition_no,pg.observation,pg.reference_token)) AS held
       FROM search.public_filter_execution e JOIN search.public_filter_coverage_page pg
         ON (pg.partition_no,pg.id)=(e.partition_no,e.page_id)
       WHERE (e.partition_no,e.observation,e.id)=(0,$1,$2)`,
      [query.queried.snapshot.observation, query.execution],
    );
    expect(finished.rows).toEqual([{ state: 'finished', held: false }]);
    expect(
      (
        await source.readPrivacyReductionHeads({
          kind: 'population',
          queried: query.queried,
          start: retained.execution.start,
          execution: query.execution,
          context: readContext(),
        })
      ).status,
    ).not.toBe('observed');
    const request = {
      bootstrap: retained.covered.observation,
      queried: query.queried,
      execution: query.execution,
    };

    const job = await publicationJob(f, source, query.queried.consumer);
    const publication = { ...request, job };
    // The genuine native query has dispatched. Lose only the reply after the original
    // Source association commits, before the completion reader can adopt/settle it.
    let interrupted = false;
    const losingReply = new Proxy(f.db.pool, {
      get(target, key) {
        if (key === 'query')
          return async (statement: string | import('pg').QueryConfig, values?: unknown[]) => {
            const result = await target.query(statement, values);
            if (
              !interrupted &&
              (typeof statement === 'string' ? statement : statement.text).includes('SET publication_job=')
            ) {
              interrupted = true;
              throw new Error('Lost original Source publication association reply');
            }
            return result;
          };
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    await expect(
      readNativePublicFilterPublicationCompletion(
        createPublicFilterSourceBinding(losingReply, f.config.routeKey, f.config.access),
        publication,
        readContext(),
      ),
    ).rejects.toThrow('Lost original Source publication association reply');
    expect(interrupted).toBe(true);
    expect((await readNativePublicFilterPublicationCompletion(binding, publication, readContext())).status).not.toBe(
      'complete',
    );
    // Restart after the original observation: the persisted job resolves that same cut/execution.
    const restarted = () => createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    expect(await readNativePublicFilterPublicationCompletion(restarted(), { job }, readContext())).toMatchObject({
      status: 'pending',
      publication,
    });
    const first = await consumer.operations.repairStep(capture.repair, readContext());
    expect(first.status).toBe('progress');
    if (first.status !== 'progress') throw new Error(`Incomplete Source repair ${first.status}`);
    const incomplete = await binding.readRepairStep({ ...request, predecessor: null }, readContext());
    expect(incomplete).toMatchObject({
      status: 'verified',
      predecessor: null,
      complete: false,
    });
    if (incomplete.status !== 'verified') throw new Error('Original Source step was not revalidated');
    expect(incomplete.frontier).toBe(incomplete.step);
    expect(incomplete.receipts.length).toBeLessThanOrEqual(256);

    // An existing live target acknowledgement cannot replace the original cut's unfinished Source frontier.
    expect(
      (
        await readPublicFilterRepairSettlement(
          f.db.pool,
          { queried: query.queried, execution: query.execution },
          readContext(),
        )
      ).status,
    ).not.toBe('settled');
    expect((await binding.settle(request, readContext())).status).not.toBe('joined');

    let settled = false;
    for (let attempt = 0; attempt < 10_000; attempt++) {
      const result = await consumer.operations.repairStep(capture.repair, readContext());
      if (result.status === 'progress') continue;
      expect(result.status).toBe('settled');
      settled = result.status === 'settled';
      break;
    }
    expect(settled).toBe(true);

    let predecessor: string | null = null;
    let complete: NativeSourceRepairStepVerification | null = null;
    for (let attempt = 0; attempt < 20_000; attempt++) {
      const step: NativeSourceRepairStepVerification = await binding.readRepairStep(
        { ...request, predecessor },
        readContext(),
      );
      expect(step.status).toBe('verified');
      if (step.status !== 'verified') throw new Error(`Native Source step ${step.status}`);
      if (step.complete) {
        complete = step;
        break;
      }
      expect(step.frontier).toBe(step.step);
      predecessor = step.step;
    }
    expect(complete?.status).toBe('verified');
    if (!complete || complete.status !== 'verified') throw new Error('Original Source cut did not close');
    expect(complete.frontier).toBeNull();
    expect(complete.predecessor).toBe(predecessor);

    // The generation worker funds settlement from the original publication's maintenance allowance.
    const maintenance = <T>(work: () => Promise<T>) => withPublicFilterRepairAllowance(retained.cost, work, true);
    const dispatch = await maintenance(() =>
      readPublicFilterRepairSettlement(f.db.pool, { queried: query.queried, execution: query.execution }, readContext()),
    );
    expect(dispatch.status).toBe('settled');
    if (dispatch.status !== 'settled') throw new Error(`Native Search settlement ${dispatch.status}`);
    const joined = await maintenance(() => binding.settle(request, readContext()));
    expect(joined.status).toBe('joined');
    if (joined.status !== 'joined') throw new Error(`Native Source settlement ${joined.status}`);
    expect(joined.queried).toEqual(query.queried);
    expect(joined.execution).toEqual(retained.execution);
    expect(joined.covered).toEqual(retained.covered);
    expect(dispatch.settlement.id).toBeString();
    // Native drain committed before a reply/restart. Both reads must return the original proof.
    for (let restart = 0; restart < 2; restart++) {
      const result = await readNativePublicFilterPublicationCompletion(restarted(), { job }, readContext());
      expect(result.status).toBe('complete');
      if (result.status !== 'complete') throw new Error(`Native publication completion ${result.reason}`);
      expect(result.publication).toEqual(publication);
      expect(result.covered).toEqual(retained.covered);
      expect(result.execution).toEqual(retained.execution);
      expect(result.terminal.step).toBe(complete.step);
      expect(result.observation).toMatchObject({
        status: 'observed',
        coverage: 'all_native_homes',
      });
      expect(result.settlement.id).toBe(dispatch.settlement.id);
    }
    const growth = await checkGrowth(f.db, {
      name: 'original Source generation completion fixed window',
      scales: [64, 512, 4096],
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
      includeBackends: true,
      async grow(database, scale, previous) {
        await seed(
          database,
          {
            name: `publication-unrelated-${job}`,
            hotPartition: 0,
            rows: ({ route }) => ({
              'semantic.subject': [
                {
                  route,
                  subject_id: newId(route),
                  type: 'schema:Person',
                  recorded_transaction_id: crypto.randomUUID(),
                  current_release: f.meaning.digest,
                },
              ],
            }),
          },
          { from: previous, to: scale },
        );
      },
      async operation() {
        const result = await readNativePublicFilterPublicationCompletion(restarted(), { job }, readContext());
        expect(result.status).toBe('complete');
        if (result.status !== 'complete') throw new Error(`Original completion ${result.reason}`);
        expect(result.publication).toEqual(publication);
        expect(result.cost.inputKeys).toBeLessThanOrEqual(1000);
        for (const field of ['rows', 'statements', 'bytes', 'engineRequests'])
          expect(Reflect.get(result.cost, field)).toBeGreaterThan(0);
      },
    });
    expect(growth.samples.map(({ scale }) => scale)).toEqual([64, 512, 4096]);
    const equivalent = await consumer.operations.query(query.queried, readContext());
    expect(equivalent.status).toBe('queried');
    if (equivalent.status !== 'queried') throw new Error('Missing equivalent native execution');
    expect(equivalent.execution).not.toBe(query.execution);
    expect(
      (
        await readNativePublicFilterPublicationCompletion(
          restarted(),
          { ...publication, execution: equivalent.execution },
          readContext(),
        )
      ).status,
    ).not.toBe('complete');
    expect((await readNativePublicFilterPublicationCompletion(restarted(), { job }, readContext())).status).toBe(
      'complete',
    );
    await consumer.recreate();
    expect((await readNativePublicFilterPublicationCompletion(restarted(), { job }, readContext())).status).not.toBe(
      'complete',
    );
  } finally {
    try {
      await consumer?.close();
    } finally {
      await f.close();
    }
  }
}, 300000);

test('only a reconciled generation may extend and verify its private custody population beyond a serving build', async () => {
  const { createPublicFilterCustody, readGenerationPublicationCustody } =
    await import('../../src/search/public-filter-custody.ts');
  const { createOpenSearch } = await import('../../src/search/opensearch.ts');
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture({ isolated: true }),
    search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `private-population-${crypto.randomUUID().slice(0, 8)}-`,
    index = subjectIndexName(prefix, 1);
  const custody = createPublicFilterCustody(f.db.pool);
  try {
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const source = publicFilterSource(f.config),
      capture = { sort: 'id' as const, size: 10, filterDocument: undefined, text: undefined };
    const resolved = await binding.resolve({ source, meaning: f.meaning, capture }, readContext());
    if (resolved.status !== 'resolved') throw new Error(resolved.reason);
    await createSubjectIndex(search, prefix, 1);
    const reg = await custody.register(
      {
        definition: resolved.definition,
        physicalTarget: index,
        consumerGeneration: '1',
        projectionGeneration: resolved.definition.readDefinition,
      },
      search,
      readContext(),
    );
    if (reg.status !== 'registered') throw new Error(reg.reason);
    const populationJob = await publicationJob(f, source, reg.consumer, true);
    const cut = await prepareSource(
      f,
      binding,
      {
        source,
        meaning: f.meaning,
        capture,
        consumer: reg.consumer,
        snapshot: 'prepared',
      },
      true,
    );
    if (cut.status !== 'begun') throw new Error('Expected the actual sealed Source cut');
    const build = cut.bootstrap.id,
      scope = { registration: reg.registration, consumer: reg.consumer, build, generation: 1n };
    const materializing = await custody.openPit(
      { registration: reg.registration, covered: cut.bootstrap.covered, keepAliveMs: 1 },
      search,
      readContext(),
    );
    if (materializing.status !== 'retained') throw new Error(materializing.reason);
    const work = encodeSearch({
      bootstrap: { id: build },
      registration: reg.registration,
      materializing: materializing.queried,
      queried: null,
      adopted: false,
    });
    // A generation resumes its original registered work. A pinned or ordinary read still needs a live observation.
    await f.db.pool.query(
      `UPDATE search.public_filter_registration SET consumer_bootstrap=$2,consumer_work=$3
      WHERE partition_no=0 AND id=$1`,
      [reg.registration.id, build, work],
    );
    await Bun.sleep(10);
    expect(await readGenerationPublicationCustody(f.db.pool, reg.consumer, 0, readContext())).toMatchObject({
      reason: 'observation_lost',
    });
    expect(
      await readGenerationPublicationCustody(
        f.db.pool,
        reg.consumer,
        0,
        readContext(),
        materializing.queried.snapshot.observation,
        'population',
      ),
    ).toMatchObject({ reason: 'observation_lost' });
    expect(
      await readGenerationPublicationCustody(f.db.pool, reg.consumer, 0, readContext(), undefined, 'population'),
    ).toMatchObject({ registrationWork: work, queried: null });
    expect((await custody.closeObservation(materializing.queried, search, readContext())).status).toBe('closed');
    // Exercise the private segment writer while the generation remains unadopted.
    let raw = 0,
      output = 0;
    let after: readonly (string | number | null)[] | undefined;
    while (raw < 1023) {
      const count = Math.min(100, 1023 - raw),
        expected = { rawCount: raw, outputCount: output, after };
      const entries = Array.from({ length: count }, () => {
        const rawOrdinal = raw++,
          id = String(rawOrdinal);
        return {
          rawOrdinal,
          outputOrdinal: rawOrdinal % 2 === 0 ? output++ : null,
          payload: { hit: { id }, owner: { original: id, terminal: id } },
        };
      });
      after = [raw];
      const input = { ...scope, expected, entries, after, rawExhausted: raw === 1023 };
      if (raw > 1000) {
        expect((await custody.appendPreparationSegment(input, readContext())).status).toBe('unready');
        expect(
          (await custody.appendPreparationSegment({ ...input, populationJob: crypto.randomUUID() }, readContext()))
            .status,
        ).toBe('unready');
      }
      expect((await custody.appendPreparationSegment({ ...input, populationJob }, readContext())).status).toBe(
        'appended',
      );
    }
    const retained = await custody.retainPreparedSegments(
      {
        ...scope,
        populationJob,
        covered: cut.bootstrap.covered,
        rawCount: raw,
        outputCount: output,
        expiresAt: Date.now() + 60_000,
      },
      readContext(),
    );
    if (retained.status !== 'retained') throw new Error(retained.reason);
    const verify = () =>
      custody.completePreparationBuild(
        { queried: retained.queried, populationJob, rawCount: raw, outputCount: output },
        readContext(),
      );
    expect((await verify()).status).toBe('verifying');
    const key = [reg.registration.id, build];
    const erased = await f.db.pool.query(
      `DELETE FROM search.public_filter_preparation_segment
      WHERE (partition_no,registration,build,generation,raw_ordinal)=(0,$1,$2,1,12) RETURNING *`,
      key,
    );
    expect((await verify()).status).toBe('unready');
    await f.db.pool.query(
      `INSERT INTO search.public_filter_preparation_segment SELECT * FROM
      jsonb_populate_record(NULL::search.public_filter_preparation_segment,$1::jsonb)`,
      [erased.rows[0]],
    );
    for (let i = 0; i < 10; i++) expect((await verify()).status).toBe('verifying');
    expect((await verify()).status).toBe('complete');
    const use = await custody.acquire(retained.queried, readContext());
    if (use.status !== 'acquired') throw new Error(use.reason);
    try {
      expect(
        (
          await custody.readPreparedWindow(
            { queried: retained.queried, use: use.use, afterOutputOrdinal: 0, size: 1 },
            readContext(),
          )
        ).status,
      ).toBe('missing');
    } finally {
      await custody.release(use.use, readContext());
    }
    expect(
      (
        await f.db.pool.query(
          'SELECT phase,bootstrap,observation,execution,fence FROM search.generation_publication WHERE job=$1',
          [populationJob],
        )
      ).rows[0],
    ).toEqual({ phase: 'reconciled', bootstrap: null, observation: null, execution: null, fence: null });
  } finally {
    await custody.close();
    await search.request('DELETE', `/${index}`).catch(() => {});
    await f.close();
  }
}, 300000);

test('native Source replays its original creation window after the same home advances', async () => {
  const { createPublicFilterCustody, decodePublicFilterNativeState } =
    await import('../../src/search/public-filter-custody.ts');
  const { createOpenSearch } = await import('../../src/search/opensearch.ts');
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture({ isolated: true });
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = `source-window-${crypto.randomUUID().slice(0, 8)}-`;
  const index = subjectIndexName(prefix, 1);
  const custody = createPublicFilterCustody(f.db.pool);
  let created = false;
  try {
    const binding = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const source = publicFilterSource(f.config);
    const capture = {
      sort: 'id' as const,
      size: 10,
      filterDocument: undefined,
      text: undefined,
    };
    const resolved = await binding.resolve({ source, meaning: f.meaning, capture }, readContext());
    if (resolved.status !== 'resolved') throw new Error(resolved.reason);
    await createSubjectIndex(search, prefix, 1);
    created = true;
    const registered = await custody.register(
      {
        definition: resolved.definition,
        physicalTarget: index,
        consumerGeneration: '1',
        projectionGeneration: resolved.definition.readDefinition,
      },
      search,
      readContext(),
    );
    if (registered.status !== 'registered') throw new Error(registered.reason);
    const author = await f.create('schema:Person');
    const execution = await publicationJob(f, source, registered.consumer);
    const begun = await prepareSource(f, binding, {
      source,
      meaning: f.meaning,
      capture,
      consumer: registered.consumer,
      snapshot: 'prepared',
    });
    if (begun.status !== 'begun') throw new Error(begun.reason);
    const retained = await custody.retainPrepared(
      {
        registration: registered.registration,
        covered: begun.bootstrap.covered,
        build: begun.bootstrap.id,
        generation: 1n,
        rows: [],
        expiresAt: Date.now() + 600000,
      },
      readContext(),
    );
    if (retained.status !== 'retained') throw new Error(retained.reason);
    expect(
      (await binding.adopt({ bootstrap: begun.bootstrap.id, queried: retained.queried }, readContext())).status,
    ).toBe('adopted');
    let callerQueries = 0;
    const ownCustody = await withQueryAccounting(
      {
        query: (_statement, _operands, dispatch) => {
          callerQueries++;
          return dispatch();
        },
        connection: (dispatch) => dispatch(),
      },
      () => custody.read({ queried: retained.queried }, readContext()),
    );
    expect(ownCustody.status).toBe('found');
    expect(ownCustody.cost.statements).toBeGreaterThan(0);
    expect(callerQueries).toBe(0);
    const acquired = await custody.acquire(retained.queried, readContext());
    if (acquired.status !== 'acquired') throw new Error(acquired.reason);
    try {
      expect(
        (
          await custody.appendExecution(
            {
              use: acquired.use,
              execution: {
                id: execution,
                start: begun.bootstrap.covered,
                ownRows: [],
              },
            },
            readContext(),
          )
        ).status,
      ).toBe('appended');
    } finally {
      await custody.release(acquired.use, readContext());
    }
    const request = {
      bootstrap: begun.bootstrap.id,
      queried: retained.queried,
      execution,
      frontier: null,
      inputLimit: 64,
      homeLimit: 128,
    };
    expect(
      await readNativePublicFilterPublicationCompletion(binding, { ...request, job: execution }, readContext()),
    ).toMatchObject({ status: 'pending', publication: { execution } });
    const page = await binding.repairPage(request, readContext());
    expect(page.status).toBe('progress');
    if (page.status !== 'progress') throw new Error('Native Source step did not persist');
    const read = {
      bootstrap: begun.bootstrap.id,
      queried: retained.queried,
      execution,
      predecessor: null,
    };
    expect(await binding.readRepairStep(read, readContext())).toMatchObject({
      status: 'verified',
      step: page.frontier,
      predecessor: null,
      frontier: page.frontier,
      complete: false,
      receipts: [],
    });
    const recovered = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
    const replay = await recovered.repairPage(request, readContext());
    expect(replay.status).toBe('progress');
    if (replay.status !== 'progress') throw new Error('Lost-response replay did not resolve the stored step');
    expect(replay.frontier).toBe(page.frontier);
    expect(await recovered.readRepairStep(read, readContext())).toMatchObject({
      status: 'verified',
      step: page.frontier,
      receipts: [],
    });
    const openHome = 40;
    const changedHomes = [openHome - 2, openHome - 1];
    const appendUnrelated = (partition: number) =>
      runCommand(f.db.pool, { partition }, async () => ({
        value: null,
        events: [{ type: 'com.rezics.fixture.created.v1', data: null }],
      }));
    for (const home of changedHomes) await appendUnrelated(home);
    let key = 0;
    while (
      key < 65536 &&
      partitionOf(subjectTarget(f.config.routeKey, f.accounts.editor, String(key)).route) !== openHome
    )
      key++;
    expect(key).toBeLessThan(65536);
    const book = await f.create('schema:Book', {}, String(key));
    expect(partitionOf(routeOf(book)!)).toBe(openHome);
    await runCommand(
      f.db.pool,
      { partition: openHome, deadline: readContext().deadline, clock: f.config.clock },
      async () => ({ value: null, events: [{ type: 'com.rezics.fixture.created.v1', data: null }] }),
    );

    await f.propose(book, author);
    let nextKey = key + 1;
    while (partitionOf(subjectTarget(f.config.routeKey, f.accounts.editor, String(nextKey)).route) !== openHome)
      nextKey++;
    const second = await f.create('schema:Person', {}, String(nextKey));

    let checkedRange = false;
    let frontier: string | null = page.frontier;
    let prefixPredecessor: string | null | undefined;
    let fallbackPredecessor: string | undefined;
    let closedWithEvents = false;
    for (let turn = 0; turn < 80; turn++) {
      const nextRequest = { ...request, frontier };
      const next = await recovered.repairPage(nextRequest, readContext());
      if (next.status !== 'progress' && next.status !== 'complete')
        throw new Error(`Original Source continuation ${turn}: ${next.reason}`);
      const stepRequest = { ...read, predecessor: frontier };
      const row = next.frontier
        ? (
            await f.db.pool.query<{ state: string }>(
              `SELECT state FROM semantic.public_filter_repair_step
         WHERE (partition_no,bootstrap,execution,step)=(0,$1,$2,$3)`,
              [request.bootstrap.slice(2), execution, next.frontier],
            )
          ).rows[0]
        : undefined;
      const window =
        row &&
        decodePublicFilterNativeState<{
          windowBatch?: { from: number; examined: number; through?: string[] };
          bridgeEvents?: { count?: number; envelopes?: string };
          input: { bridge?: PublicFilterCreationWindow };
          next: {
            phase: string;
            partition: number;
            bridge?: { partition: number };
            subject: string | null;
            bridgeThrough?: bigint;
            resumeBridge?: PublicFilterCreationWindow;
          };
        }>(row.state);
      if (window?.windowBatch?.through && window.windowBatch.from + window.windowBatch.examined === openHome) {
        prefixPredecessor = frontier;
        const { from, through } = window.windowBatch;
        expect(from).toBeLessThanOrEqual(changedHomes[0]!);
        const prefixInput = { bootstrap: request.bootstrap.slice(2), from, inputLimit: request.inputLimit };
        async function readPrefix(retainedThrough?: readonly string[]) {
          const dispatches: string[] = [];
          const meter = { inputKeys: 0, rows: 0, dependencyPoints: 0 };
          const windows = await withQueryAccounting(
            {
              query: (sql, parameters, dispatch) => {
                if (sql.includes('core.outbox') && parameters[0] !== openHome) dispatches.push(sql);
                return dispatch();
              },
              connection: (dispatch) => dispatch(),
            },
            () =>
              readPublicFilterCreationPrefix(
                f.db.pool,
                { ...prefixInput, ...(retainedThrough === undefined ? {} : { through: retainedThrough }) },
                readContext(),
                meter,
              ),
          );
          return { windows, dispatches, inputs: meter.inputKeys };
        }
        const original = await readPrefix();
        expect(original.windows.map(({ window }) => String(window.through))).toEqual(through);
        expect(original.dispatches).toHaveLength(changedHomes.length);
        await appendUnrelated(changedHomes[0]!);
        const replayed = await readPrefix(through);
        expect(replayed.windows).toEqual(original.windows);
        expect(replayed.inputs).toBe(through.length + changedHomes.length);
        expect(replayed.dispatches).toHaveLength(1);
        expect(replayed.dispatches[0]).toContain('jsonb_to_recordset');
        const lost = await recovered.repairPage(nextRequest, readContext());
        expect(lost).toMatchObject({ status: 'progress', frontier: next.frontier, repairs: next.repairs });
      }
      const fallback = !fallbackPredecessor && window && window.windowBatch?.from === openHome;
      if (fallback && window?.windowBatch) {
        if (frontier === null || prefixPredecessor === undefined) throw new Error('Missing verified creation prefix');
        fallbackPredecessor = frontier;
        expect(window.windowBatch.through).toBeUndefined();
        expect(window.windowBatch.examined).toBe(1);
        expect(window.next.bridge?.partition).toBe(openHome);
        await runCommand(
          f.db.pool,
          { partition: openHome, deadline: readContext().deadline, clock: f.config.clock },
          async () => ({ value: null, events: [{ type: 'com.rezics.fixture.created.v1', data: null }] }),
        );
        expect(await recovered.repairPage({ ...request, frontier: prefixPredecessor }, readContext())).toMatchObject({
          status: 'progress',
          frontier: fallbackPredecessor,
        });
      }
      if (window && window.input.bridge && window.next.subject === book) {
        const original = window.input.bridge;
        const successor = window.next.resumeBridge!;
        const keys = { bootstrap: request.bootstrap.slice(2), window: original, accounts: false, subjectRange: true };
        const meter = { inputKeys: 0, rows: 0, dependencyPoints: 0 };
        const range = await readPublicFilterCreationEvents(
          f.db.pool,
          { ...keys, inputLimit: 64 },
          readContext(),
          meter,
        );
        expect(window.bridgeEvents?.envelopes).toBe(range.packed);
        expect(range.next).toEqual(successor);
        expect(range.envelopes.filter(({ subject }) => subject === book).length).toBeGreaterThan(1);
        expect(window.next.bridgeThrough).toBe(BigInt(range.envelopes.at(-1)!.position));
        expect(meter.inputKeys).toBe(3 + range.envelopes.length + 1);
        const lookahead = await readPublicFilterCreationEvents(
          f.db.pool,
          { ...keys, window: successor, inputLimit: 1 },
          readContext(),
          meter,
        );
        expect(lookahead.event.subject).toBe(second);
        const capped = await readPublicFilterCreationEvents(
          f.db.pool,
          { ...keys, inputLimit: 1 },
          readContext(),
          meter,
        );
        expect(capped.envelopes).toEqual(range.envelopes.slice(0, 1));
        expect(capped.next.position <= successor.position).toBe(true);
        const restarted = createPublicFilterSourceBinding(f.db.pool, f.config.routeKey, f.config.access);
        expect(await restarted.repairPage(nextRequest, readContext())).toMatchObject({
          status: 'progress',
          frontier: next.frontier,
        });
        expect(await restarted.readRepairStep(stepRequest, readContext())).toMatchObject({
          status: 'verified',
          frontier: next.frontier,
        });
        checkedRange = true;
      }
      const verified = await recovered.readRepairStep(stepRequest, readContext());
      if (window && window.input.bridge?.partition === openHome && window.next.phase === 'window') {
        if (window.input.bridge.position <= window.input.bridge.through)
          expect(window.bridgeEvents?.count).toBeGreaterThan(0);
        else expect(window.bridgeEvents).toBeUndefined();
        expect(window.next.partition).toBe(openHome + 1);
        expect(await recovered.repairPage(nextRequest, readContext())).toMatchObject({
          status: 'progress',
          frontier: next.frontier,
        });
        closedWithEvents = true;
      }
      if (fallback) {
        const replay = await recovered.repairPage(nextRequest, readContext());
        expect([verified, replay]).toMatchObject([
          { status: 'verified', step: next.frontier, frontier: next.frontier, receipts: [], cost: { candidates: 1 } },
          { status: 'progress', frontier: next.frontier, repairs: [], cost: { candidates: 1, frontierWrites: 0 } },
        ]);
      }
      expect(verified).toMatchObject({
        status: 'verified',
        frontier: next.frontier,
        complete: next.status === 'complete',
      });
      frontier = next.frontier;
      if (next.status === 'complete') break;
    }
    if (!fallbackPredecessor) throw new Error('Missing ordinary window replay');
    expect(closedWithEvents).toBe(true);
    expect(checkedRange).toBe(true);
    expect(frontier).toBeNull();
    const closed = await f.db.pool.query<{ verified_home: number }>(
      `SELECT verified_home FROM semantic.public_filter_repair_step
       WHERE (partition_no,bootstrap,execution)=(0,$1,$2) AND verified_home=$3 AND verified_root IS NOT NULL`,
      [request.bootstrap.slice(2), execution, openHome],
    );
    expect(closed.rows).toEqual([{ verified_home: openHome }]);
    const windowRequest = { ...read, predecessor: fallbackPredecessor };
    await setNativePartitionEpochForFixture(f.db, openHome, 2);
    expect(await recovered.readRepairStep(windowRequest, readContext())).toMatchObject({
      status: 'unavailable',
      reason: 'owner_unavailable',
    });
    await setNativePartitionEpochForFixture(f.db, openHome, 1);
    expect(await recovered.readRepairStep(windowRequest, readContext())).toMatchObject({ status: 'verified' });
    // Model lost retention custody despite the normal checkpoint trigger.
    await withConnection(f.db.admin, async (admin) => {
      await admin.query('BEGIN');
      try {
        await admin.query("SET LOCAL session_replication_role='replica'");
        const removed = await admin.query(
          `DELETE FROM core.consumer_checkpoint c USING semantic.public_filter_home_enrollment e
           WHERE (e.partition_no,e.bootstrap)=($1,$2)
             AND (c.partition_no,c.consumer)=(e.partition_no,e.creation_consumer)`,
          [openHome, request.bootstrap.slice(2)],
        );
        expect(removed.rowCount).toBe(1);
        await admin.query('COMMIT');
      } catch (error) {
        await admin.query('ROLLBACK');
        throw error;
      }
    });
    expect(await recovered.readRepairStep(windowRequest, readContext())).toMatchObject({
      status: 'unavailable',
      reason: 'owner_unavailable',
    });
    const positions: bigint[] = [];
    const firstMixedHome = 4000;
    const accountHome = firstMixedHome + 47;
    for (let home = firstMixedHome; home <= accountHome; home++) {
      const id = newId(home * 16);
      const committed = await runCommand(f.db.pool, { partition: home }, async () => ({
        value: null,
        events: [
          home === accountHome
            ? { type: 'com.rezics.access.account-updated.v1', subject: id, data: { accountId: id } }
            : {
                type: 'com.rezics.semantic.canonical-generation.committed.v1',
                subject: id,
                data: { partition: home, generation: '1' },
              },
        ],
      }));
      positions.push(committed.position);
    }
    const mixedWindows = await readPublicFilterCreationPrefix(
      f.db.pool,
      { bootstrap: request.bootstrap.slice(2), from: firstMixedHome, inputLimit: 128, accounts: true },
      readContext(),
      { inputKeys: 0, rows: 0, dependencyPoints: 0 },
    );
    expect(mixedWindows.map(({ window }) => [window.partition, window.through])).toEqual(
      positions.slice(0, 32).map((position, offset) => [firstMixedHome + offset, position]),
    );
    const wider = await readPublicFilterCreationPrefix(
      f.db.pool,
      { bootstrap: request.bootstrap.slice(2), from: firstMixedHome, inputLimit: 192, accounts: true },
      readContext(),
      { inputKeys: 0, rows: 0, dependencyPoints: 0 },
    );
    expect(wider.map(({ window }) => [window.partition, window.through])).toEqual(
      positions.slice(0, -1).map((position, offset) => [firstMixedHome + offset, position]),
    );
  } finally {
    await custody.close();
    if (created) await search.request('DELETE', `/${index}`);
    await f.close();
  }
}, 300000);
