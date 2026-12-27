import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { releaseDigest } from '@rezics/definitions';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import type { PoolClient, QueryConfig } from 'pg';
import { createPool, withConnection } from '../../src/database/pool.ts';
import { withBookBindingSteps, type BindingOffer } from '../../src/request/book-binding-steps.ts';
import { newId } from '../../src/route/route.ts';
import { createPublicFilterCustody } from '../../src/search/public-filter-custody.ts';
import { pageControls } from '../../src/search/book-page-controls.ts';
import { decode, encode, encodeRetainedWindow } from '../../src/search/public-filter-codec.ts';
import { retainDiscoveryCopyIntent } from '../../src/search/discovery-copy-intent.ts';
import { compileDiscoveryConsumerCapture } from '../../src/search/discovery-filter.ts';
import { DISCOVERY_FORMAT_MAPPING_FIELDS, discoveryIndexDefinition } from '../../src/search/discovery-documents.ts';
import { lockPublicationFence } from '../../src/search/publication-admission.ts';
import { activeRelease } from '../../src/semantic/definitions.ts';
import { openRankedBookPitClaim, openScopedBookPitClaim } from '../../src/semantic/public-filter-source-binding.ts';
import type { RankedBookPitOwner } from '../../src/semantic/source-binding-port.ts';
import type { DiscoveryConsumerCaptureInput } from '../../src/search/discovery.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';

const completePitShards = { total: 2, successful: 2, skipped: 0, failed: 0 };

test('the admitted Book UUID replays only an exact registration and PIT opening still checks the live index', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const custody = createPublicFilterCustody(pool);
  const input = {
    physicalTarget: `book-register-${crypto.randomUUID().slice(0, 8)}-discovery-g1`,
    consumerGeneration: 'fixture',
    projectionGeneration: 'fixture',
  };
  const bookReplayIncarnation = 'expected-native-uuid';
  const replayInput = { ...input, bookReplayIncarnation };
  const bookType = bundledRelease.types['schema:Book']!;
  const release = {
    ...bundledRelease,
    types: {
      ...bundledRelease.types,
      'schema:Book': { ...bookType, labels: { ...bookType.labels, en: `Book ${crypto.randomUUID()}` } },
    },
  };
  const meaning = { digest: releaseDigest(release), release };
  const capture: DiscoveryConsumerCaptureInput = {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    filterDocument: { type: { in: ['schema:Book'] } },
    text: undefined,
    sort: 'id',
    size: 2,
    pageSize: 1,
  };
  const definition = {
    source: { id: crypto.randomUUID(), partition: 0, epoch: 1, configuration: crypto.randomUUID() },
    readDefinition: crypto.randomUUID(),
    meaning,
    capture,
    dependencyKeys: compileDiscoveryConsumerCapture(capture, meaning, undefined).dependencyKeys,
  };
  let engineUuid: string = bookReplayIncarnation;
  let checks = 0;
  const engine: OpenSearch = {
    async request<T>(method: string, path: string) {
      assert.equal(method, 'GET');
      assert.equal(path, `/${input.physicalTarget}/_settings`);
      checks++;
      return { status: 200, body: { [input.physicalTarget]: { settings: { index: { uuid: engineUuid } } } } as T };
    },
    async bulk() {
      throw new Error('Unexpected engine bulk');
    },
  };
  const context = () => ({ deadline: Date.now() + 15_000 });
  try {
    await pool.query(
      'INSERT INTO semantic.definition_release(route,digest,body,recorded_transaction_id) VALUES(0,$1,$2,$3)',
      [meaning.digest, release, crypto.randomUUID()],
    );
    const first = await custody.register({ ...replayInput, definition }, engine, context());
    assert.equal(first.status, 'registered', JSON.stringify(first));
    assert.equal(checks, 1);
    if (first.status !== 'registered') throw new Error('Expected a native registration');

    const baseline = await custody.register({ ...input, definition }, engine, context());
    const repeated = await custody.register({ ...replayInput, definition }, engine, context());
    assert.equal(baseline.status, 'registered');
    assert.equal(repeated.status, 'registered');
    assert.ok(baseline.cost.statements >= 2);
    assert.equal(repeated.cost.statements, 1);
    assert.deepEqual(repeated.registration, baseline.registration);
    assert.deepEqual(repeated.consumer, baseline.consumer);
    assert.deepEqual(repeated.bookRegistrationReplay, {
      registration: repeated.registration,
      registeredDefinition: (
        await pool.query('SELECT definition FROM search.public_filter_registration WHERE (partition_no,id)=(0,$1)', [
          repeated.registration.id,
        ])
      ).rows[0]?.definition,
    });
    assert.equal(checks, 2, 'the same registered definition must reuse the already observed UUID');
    assert.equal(repeated.cost.frontierWrites, 0);

    engineUuid = 'replacement-uuid';
    const opened = await custody.openPit(
      {
        registration: first.registration,
        covered: { observation: 'fixture' },
        keepAliveMs: 30_000,
      },
      engine,
      context(),
    );
    assert.ok('reason' in opened && opened.reason === 'binding_mismatch');
    assert.equal(checks, 3, 'the changed index must refuse before a physical PIT is opened');

    const miss = await custody.register(
      { ...replayInput, definition: { ...definition, readDefinition: crypto.randomUUID() } },
      engine,
      context(),
    );
    assert.ok('reason' in miss && miss.reason === 'binding_mismatch');
    assert.equal(checks, 4);

    engineUuid = bookReplayIncarnation;
    await withConnection(pool, async (client) => {
      await client.query('BEGIN');
      try {
        await client.query("SET LOCAL semantic.erasure_cleanup='on'");
        await client.query('DELETE FROM semantic.definition_release WHERE route=0 AND digest=$1', [meaning.digest]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    });
    const missingAuthority = await custody.register({ ...replayInput, definition }, engine, context());
    assert.ok('reason' in missingAuthority && missingAuthority.reason === 'binding_mismatch');
    const stored = await pool.query(
      `SELECT t.incarnation,r.id FROM search.public_filter_target t
      JOIN search.public_filter_registration r USING (partition_no,physical_target)
      WHERE (t.partition_no,t.physical_target)=(0,$1)`,
      [input.physicalTarget],
    );
    assert.deepEqual(stored.rows, [{ incarnation: bookReplayIncarnation, id: first.registration.id }]);
  } finally {
    await custody.close();
    await pool.end();
  }
});

test('Book registration reads the ready view and replay together and checks the index before returning or writing', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const custody = createPublicFilterCustody(pool);
  let checkouts = 0;
  pool.on('acquire', () => checkouts++);
  const bookScope = {
    prefix: `book-scope-${crypto.randomUUID().slice(0, 8)}-`,
    generation: 1,
    uuid: 'expected-native-uuid',
    incarnation: crypto.randomUUID(),
    kinds: ['schema:Book'],
  };
  const physicalTarget = bookScope.prefix + 'discovery-g1';
  const mappings = discoveryIndexDefinition().mappings;
  let engineUuid = bookScope.uuid;
  let validFormat = true;
  const calls: string[] = [];
  const engine: OpenSearch = {
    async request<T>(...[method, path, _body, options]: Parameters<OpenSearch['request']>) {
      assert.equal(method, 'GET');
      assert.equal(path, `/${physicalTarget}`);
      assert.deepEqual(options?.query, {
        filter_path: `*.settings.index.uuid,${DISCOVERY_FORMAT_MAPPING_FIELDS},error,status`,
      });
      calls.push(path);
      return {
        status: 200,
        body: {
          [physicalTarget]: {
            settings: { index: { uuid: engineUuid } },
            mappings: {
              ...mappings,
              _meta: {
                ...mappings._meta,
                incarnation: bookScope.incarnation,
                comparator: validFormat ? 'mixed-public-v1' : 'unknown',
              },
            },
          },
        } as T,
      };
    },
    async bulk() {
      throw new Error('Unexpected engine bulk');
    },
  };
  try {
    let release = await activeRelease(pool);
    if (!release) {
      const command = crypto.randomUUID();
      await pool.query(
        `INSERT INTO semantic.definition_release(route,digest,body,recorded_transaction_id)
         VALUES(0,$1,$2,$3) ON CONFLICT DO NOTHING`,
        [bundledDigest, bundledRelease, command],
      );
      await pool.query(
        `INSERT INTO semantic.definition_activation(route,head,digest,recorded_transaction_id)
         VALUES(0,1,$1,$2)`,
        [bundledDigest, command],
      );
      release = await activeRelease(pool);
    }
    assert.ok(release);
    const meaning = { digest: release.digest, release: release.release };
    const capture: DiscoveryConsumerCaptureInput = {
      representation: 'discovery-v1',
      comparator: 'mixed-public-v1',
      filterDocument: { type: { in: ['schema:Book'] } },
      text: undefined,
      sort: 'id',
      size: 2,
      pageSize: 1,
    };
    const definition = {
      source: { id: crypto.randomUUID(), partition: 0, epoch: 1, configuration: crypto.randomUUID() },
      readDefinition: crypto.randomUUID(),
      meaning,
      capture,
      dependencyKeys: compileDiscoveryConsumerCapture(capture, meaning, undefined).dependencyKeys,
    };
    await pool.query(
      `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,state,kinds)
       VALUES($1,1,$2,$3,'active',$4)`,
      [bookScope.prefix, bookScope.uuid, bookScope.incarnation, bookScope.kinds],
    );
    await pool.query(
      `INSERT INTO search.discovery_book_view
       (prefix,generation,index_uuid,incarnation,release_head,release_digest,registration,definition,bootstrap,receiver_receipt)
       VALUES($1,1,$2,$3,$4,$5,'fixture',$6,$7,'fixture')`,
      [
        bookScope.prefix,
        bookScope.uuid,
        bookScope.incarnation,
        release.head,
        release.digest,
        definition.readDefinition,
        crypto.randomUUID(),
      ],
    );
    const register = (scope = bookScope, readDefinition = definition.readDefinition) =>
      custody.register(
        {
          definition: { ...definition, readDefinition },
          physicalTarget,
          consumerGeneration: 'fixture',
          projectionGeneration: readDefinition,
          bookScope: scope,
        },
        engine,
        { deadline: Date.now() + 10_000 },
        engine,
      );

    const cold = await register();
    if (cold.status !== 'registered') throw new Error(JSON.stringify(cold));
    assert.deepEqual(calls.splice(0), [`/${physicalTarget}`]);
    const beforeWarm = checkouts;
    const warm = await register();
    if (warm.status !== 'registered') throw new Error(JSON.stringify(warm));
    assert.deepEqual(warm.registration, cold.registration);
    assert.deepEqual(warm.consumer, cold.consumer);
    assert.equal(warm.cost.statements, 1);
    assert.equal(checkouts - beforeWarm, 1);
    assert.equal(warm.cost.frontierWrites, 0);
    assert.deepEqual(calls.splice(0), [`/${physicalTarget}`]);

    const kinds = await register({ ...bookScope, kinds: ['schema:Book', 'schema:Book'] });
    assert.ok('bookScopeFailure' in kinds && kinds.bookScopeFailure === 'dependency_unavailable');
    const missing = await register({ ...bookScope, incarnation: crypto.randomUUID() });
    assert.ok('bookScopeFailure' in missing && missing.bookScopeFailure === 'incarnation_changed');
    await pool.query('UPDATE search.discovery_book_view SET release_head=release_head+1 WHERE prefix=$1', [
      bookScope.prefix,
    ]);
    const staleRelease = await register();
    assert.ok('bookScopeFailure' in staleRelease && staleRelease.bookScopeFailure === 'incarnation_changed');
    assert.deepEqual(calls, []);
    await pool.query('UPDATE search.discovery_book_view SET release_head=$2 WHERE prefix=$1', [
      bookScope.prefix,
      release.head,
    ]);

    validFormat = false;
    const malformed = await register();
    assert.ok('bookScopeFailure' in malformed && malformed.bookScopeFailure === 'incarnation_changed');
    assert.deepEqual(calls.splice(0), [`/${physicalTarget}`]);
    validFormat = true;
    engineUuid = 'replacement-native-uuid';
    const changed = await register(bookScope, crypto.randomUUID());
    assert.ok('bookScopeFailure' in changed && changed.bookScopeFailure === 'incarnation_changed');
    assert.deepEqual(calls, [`/${physicalTarget}`]);
    const stored = await pool.query(
      `SELECT t.incarnation,r.id FROM search.public_filter_target t
       JOIN search.public_filter_registration r USING(partition_no,physical_target)
       WHERE t.partition_no=0 AND t.physical_target=$1`,
      [physicalTarget],
    );
    assert.deepEqual(stored.rows, [{ incarnation: bookScope.uuid, id: cold.registration.id }]);
  } finally {
    await custody.close();
    await pool.end();
  }
});

test('a ranked PIT claim supplies the owner and cut, charges one opener and settles only definite absence', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const custody = createPublicFilterCustody(pool);
  const prefix = `rank-grant-${crypto.randomUUID().slice(0, 8)}-`;
  const physical = prefix + 'discovery-g1';
  const uuid = 'ranked-native-uuid';
  const registration = { partition: 0, id: createHash('sha256').update(physical).digest('hex') };
  const definition = crypto.randomUUID();
  const source = crypto.randomUUID();
  const configuration = crypto.randomUUID();
  const allocation = crypto.randomUUID();
  const digest = 'sha256:' + 'a'.repeat(64);
  const encodeConsumer = (readDefinition: string) =>
    encode({
      physicalTarget: physical,
      incarnation: uuid,
      readDefinition,
      consumerGeneration: configuration,
      projectionGeneration: readDefinition,
      meaningDigest: digest,
      catalogue: null,
    });
  const consumer = encodeConsumer(definition);
  const original = { registration, definition, consumer };
  const otherDefinition = crypto.randomUUID();
  const other = {
    registration: { partition: 0, id: createHash('sha256').update(otherDefinition).digest('hex') },
    definition: otherDefinition,
    consumer: encodeConsumer(otherDefinition),
  };
  const requestedTag = newId(0);
  const otherTag = newId(0);
  const q = (sql: string, ...values: unknown[]) => pool.query(sql, values);
  const state = (claim: string) =>
    q('SELECT state FROM search.public_filter_pit_claim WHERE partition_no=0 AND bootstrap=$1', claim).then(
      ({ rows }) => rows[0]?.state,
    );
  const active = (value: 'active' | 'quarantined') =>
    q('UPDATE search.discovery_generation SET state=$2 WHERE partition_no=0 AND prefix=$1', prefix, value);
  async function issue(claim: string, deadline = Date.now(), child = original, scoped = false) {
    const { rows } = await pool.query<RankedBookPitOwner | { consumer: null; cut: null }>({
      ...(scoped ? openScopedBookPitClaim : openRankedBookPitClaim),
      values: [child.registration.id, claim, child.consumer, deadline, child.consumer, uuid, 'initial'],
    });
    return rows[0];
  }
  async function seedClaim(deadline = Date.now() + 30_000, child = original) {
    const claim = crypto.randomUUID();
    await q(
      `INSERT INTO semantic.public_filter_bootstrap(partition_no,bootstrap,read_definition,request_key,consumer,
         snapshot_kind,native_snapshot,owner_epoch,source_position,state,coverage_generation,coverage_publication)
       SELECT 0,$1,$2,$3,$4,'pit',pg_current_snapshot(),epoch,0,'begun',1,$5 FROM core.partition WHERE partition_no=0`,
      claim,
      child.definition,
      'pit:' + claim,
      child.consumer,
      crypto.randomUUID(),
    );
    await q(
      `INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
       VALUES(0,$1,$2,$3,$4,$3)`,
      child.registration.id,
      claim,
      deadline,
      prefix,
    );
    return claim;
  }
  async function tryOpen(
    mode: 'control' | 'ready' | 'pending' | 'before' | 'lost_grant' | 'lost_post' | 'missing_locator' | 'changed',
    options: {
      child?: typeof original;
      scoped?: true;
      history?: true;
      duringOpen?: () => Promise<void>;
      cut?: RankedBookPitOwner['cut'];
      pitReceipt?: { _shards?: unknown };
    } = {},
  ) {
    const child = options.child ?? original;
    const claim = await seedClaim(undefined, child);
    const methods: string[] = [];
    let allowPartial: unknown;
    let charged = 0;
    const pit = 'ranked-' + claim;
    const search: OpenSearch = {
      async request<T>(method: string, _path: string, body?: unknown, request?: Parameters<OpenSearch['request']>[3]) {
        methods.push(method);
        if (method === 'GET')
          return {
            status: 200,
            body: { [physical]: { settings: { index: { uuid: mode === 'before' ? 'different' : uuid } } } } as T,
          };
        if (method === 'POST') {
          allowPartial = request?.query?.allow_partial_pit_creation;
          if (mode === 'lost_post') throw new Error('Unknown POST outcome');
          if (mode === 'missing_locator') return { status: 200, body: { _shards: completePitShards } as T };
          if (mode === 'changed') await active('quarantined');
          await options.duringOpen?.();
          return { status: 200, body: { pit_id: pit, ...(options.pitReceipt ?? { _shards: completePitShards }) } as T };
        }
        assert.equal(method, 'DELETE');
        assert.deepEqual(body, { pit_id: [pit] });
        return { status: 200, body: { pits: [{ pit_id: pit, successful: true }] } as T };
      },
      async bulk() {
        throw new Error('Unexpected bulk request');
      },
    };
    const observation = '0:' + claim;
    const fund = () => {
      charged++;
    };
    const result = await custody.openPit(
      {
        registration: child.registration,
        claim: observation,
        covered: { observation },
        keepAliveMs: 30_000,
        retainBookRankCopyCut: 'required',
        retainRankedPageUse: true,
      },
      search,
      { deadline: Date.now() + 10_000 },
      mode === 'control'
        ? async () => {
            await q(
              "UPDATE search.public_filter_pit_claim SET state='opening',consumer_work='initial' WHERE bootstrap=$1",
              claim,
            );
            return fund;
          }
        : undefined,
      {
        previous: 'initial',
        retained: () => 'retained',
        ...(mode !== 'control' && {
          async rankedOpen() {
            if (options.cut) {
              await q(
                "UPDATE search.public_filter_pit_claim SET state='opening',consumer_work='initial' WHERE bootstrap=$1",
                claim,
              );
              return { status: 'granted' as const, owner: { consumer: child.consumer, cut: options.cut }, fund };
            }
            const owner = await issue(claim, undefined, child, options.scoped);
            if (mode === 'lost_grant' || !owner) return;
            if (owner.consumer === null) return { status: 'rank_pending' as const };
            return {
              status: 'granted' as const,
              owner,
              fund,
              ...(options.history && { allowRankHistory: options.history }),
            };
          },
        }),
      },
    );
    return { result, claim, methods, charged, allowPartial };
  }
  try {
    await q(
      `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,state,kinds)
      VALUES ($1,1,$2,$3,'active',ARRAY['schema:Book'])`,
      prefix,
      uuid,
      allocation,
    );
    await q(
      'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES (0,$1,$2)',
      physical,
      uuid,
    );
    await q(
      `INSERT INTO semantic.public_filter_source(partition_no,source_id,configuration,route_digest,owner_epoch,family)
      SELECT 0,$1,$2,$3,epoch,'global-subject-v1' FROM core.partition WHERE partition_no=0`,
      source,
      configuration,
      createHash('sha256').update(source).digest('hex'),
    );
    for (const [child, tag] of [
      [original, requestedTag],
      [other, otherTag],
    ] as const) {
      const capture = encode({
        representation: 'discovery-v1',
        comparator: 'mixed-public-v1',
        sort: 'relevance',
        size: 5,
        pageSize: 2,
        text: { kind: 'term', value: 'ocean' },
        query: { match: { search_text: { _name: 't0', operator: 'and', query: 'ocean' } } },
        filter: { bool: { filter: [{ terms: { kind: ['schema:Book'] } }, { match_all: {} }] } },
        filterDocument: {
          and: [
            { type: { in: ['schema:Book'] } },
            { statement: { property: 'schema:keywords', in: [tag] } },
            { statement: { property: 'schema:wordCount', range: { unit: '1', gte: 100 } } },
          ],
        },
        overflowProperties: ['schema:keywords', 'schema:wordCount'],
      });
      await q(
        `INSERT INTO semantic.public_filter_read_definition(partition_no,read_definition,source_id,configuration,
        release_digest,capture_digest,capture,dependency_keys,coverage_keys)
        VALUES(0,$1,$2,$3,$4,$5,$6,'[]','{}')`,
        child.definition,
        source,
        configuration,
        digest,
        createHash('sha256').update(capture).digest('hex'),
        capture,
      );
      await q(
        `INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state)
        VALUES (0,$1,$2,$3,$4,'active')`,
        child.registration.id,
        physical,
        child.consumer,
        encode({}),
      );
    }

    const expired = await seedClaim(Date.now() - 5_000);
    assert.equal(await issue(expired, Date.now() - 15_000), undefined);
    assert.equal(await state(expired), 'new');
    const contested = await seedClaim();
    const grants = await Promise.all([issue(contested), issue(contested)]);
    assert.equal(grants.filter((owner) => owner?.consumer === consumer).length, 1);
    assert.equal(await state(contested), 'opening');

    const control = await tryOpen('control');
    const ready = await tryOpen('ready');
    if (control.result.status !== 'retained') throw new Error(JSON.stringify(control.result));
    if (ready.result.status !== 'retained') throw new Error(JSON.stringify(ready.result));
    assert.deepEqual(ready.result.queried.consumer, control.result.queried.consumer);
    assert.equal(ready.result.rankedPageUse?.observation, ready.result.queried.snapshot.observation);
    assert.deepEqual(ready.methods, ['GET', 'POST', 'GET']);
    assert.deepEqual(ready.methods, control.methods);
    assert.equal(control.result.cost.statements - ready.result.cost.statements, 1);
    assert.equal(await state(ready.claim), 'retained');
    const quiet = await tryOpen('ready', { scoped: true, history: true });
    assert.equal(quiet.result.status, 'retained');
    assert.equal(quiet.result.bookRankCut, 'strict');
    assert.equal(quiet.result.cost.inputKeys, ready.result.cost.inputKeys);
    assert.equal(quiet.result.cost.statements, ready.result.cost.statements);

    for (const pitReceipt of [
      { _shards: { failed: 0 } },
      {},
      { _shards: { ...completePitShards, total: 0, successful: 0 } },
      { _shards: { ...completePitShards, successful: 1 } },
      { _shards: { ...completePitShards, skipped: 1 } },
      { _shards: { ...completePitShards, failed: 1 } },
      { _shards: { ...completePitShards, failed: null } },
      { _shards: { ...completePitShards, failures: [{}] } },
    ]) {
      const invalid = await tryOpen('ready', { pitReceipt });
      assert.equal(invalid.result.status, 'unready', JSON.stringify(pitReceipt));
      assert.equal('reason' in invalid.result && invalid.result.reason, 'observation_lost');
      assert.deepEqual(invalid.methods, ['GET', 'POST', 'DELETE']);
      assert.equal(await state(invalid.claim), undefined);
      assert.equal(
        (await q('SELECT state FROM semantic.public_filter_bootstrap WHERE bootstrap=$1', invalid.claim)).rows[0]
          ?.state,
        'aborted',
      );
    }
    assert.equal(ready.allowPartial, 'false');

    await active('quarantined');
    const pending = await tryOpen('pending');
    assert.ok('reason' in pending.result && pending.result.reason === 'identity_pending');
    assert.deepEqual(pending.methods, []);
    assert.equal(await state(pending.claim), 'new');
    await active('active');

    const before = await tryOpen('before');
    assert.deepEqual(before.methods, ['GET']);
    assert.equal(before.charged, 1);
    assert.equal(await state(before.claim), undefined);
    assert.equal(
      (await q('SELECT state FROM semantic.public_filter_bootstrap WHERE bootstrap=$1', before.claim)).rows[0]?.state,
      'aborted',
    );
    const lostGrant = await tryOpen('lost_grant');
    assert.deepEqual(lostGrant.methods, []);
    assert.equal(lostGrant.charged, 0);
    assert.equal(await state(lostGrant.claim), 'opening');
    const lostPost = await tryOpen('lost_post');
    assert.deepEqual(lostPost.methods, ['GET', 'POST']);
    assert.equal(await state(lostPost.claim), 'opening');
    const missingLocator = await tryOpen('missing_locator');
    assert.equal(missingLocator.result.status, 'unready');
    assert.equal('reason' in missingLocator.result && missingLocator.result.reason, 'observation_lost');
    assert.deepEqual(missingLocator.methods, ['GET', 'POST']);
    assert.equal(await state(missingLocator.claim), 'opening');
    const changed = await tryOpen('changed');
    assert.ok('reason' in changed.result);
    assert.deepEqual(changed.methods, ['GET', 'POST', 'GET', 'DELETE']);
    assert.equal(await state(changed.claim), undefined);
    await active('active');

    const target = { prefix, generation: 1 };
    const book = { route: 0, id: newId(0), kind: 'schema:Book' };
    const take = (position: bigint, tag: string) =>
      retainDiscoveryCopyIntent(pool, book, target, {
        position,
        revision: position,
        deleted: false,
        repair: false,
        bookRankFilter: { keywords: [tag], wordCount: [100, 500] },
      });
    const settle = () =>
      q(
        'UPDATE search.discovery_copy SET settled=true WHERE (route,source_id,prefix,generation,kind)=(0,$1,$2,1,$3)',
        book.id,
        prefix,
        book.kind,
      );
    assert.ok((await take(1n, otherTag))?.retained);
    await settle();
    const storedCut = async (claim: string) =>
      (
        await q(
          'SELECT book_rank_copy_cut AS cut FROM search.public_filter_observation WHERE observation=$1',
          '0:' + claim,
        )
      ).rows[0]?.cut;
    const liveCut = async () =>
      (await q('SELECT search.discovery_book_rank_registered_cut($1,$2,$3) AS cut', physical, uuid, consumer)).rows[0]
        ?.cut;
    const becameScoped = await tryOpen('ready', {
      scoped: true,
      history: true,
      async duringOpen() {
        await q('SELECT search.advance_public_filter_repair_authority($1,0)', physical);
        assert.ok((await take(2n, otherTag))?.retained);
      },
    });
    assert.equal(becameScoped.result.status, 'retained');
    assert.equal(becameScoped.result.bookRankCut, 'scoped');
    assert.equal(becameScoped.result.cost.inputKeys - quiet.result.cost.inputKeys, 18);
    assert.deepEqual(await storedCut(becameScoped.claim), await liveCut());
    assert.deepEqual(becameScoped.methods, ['GET', 'POST', 'GET']);
    const becameStrict = await tryOpen('ready', {
      scoped: true,
      history: true,
      async duringOpen() {
        await settle();
      },
    });
    assert.equal(becameStrict.result.status, 'retained');
    assert.equal(becameStrict.result.bookRankCut, 'strict');
    assert.equal(becameStrict.result.cost.inputKeys - quiet.result.cost.inputKeys, 9);
    assert.deepEqual(await storedCut(becameStrict.claim), await liveCut());
    assert.ok((await take(3n, otherTag))?.retained);
    for (let i = 0; i < 3; i++) {
      await q(
        `INSERT INTO search.discovery_copy
          (route,source_id,prefix,generation,kind,position,revision,deleted,settled,book_rank_filter,book_rank_previous_filter)
         VALUES(0,$1,$2,1,'schema:Book',1,1,false,false,$3::jsonb,$3::jsonb)`,
        newId(0),
        prefix,
        JSON.stringify({ keywords: [requestedTag], wordCount: [10, 99] }),
      );
    }
    const outside = await tryOpen('ready', { scoped: true });
    assert.equal(outside.result.status, 'retained');
    assert.equal(outside.result.bookRankCut, 'scoped');
    assert.equal(outside.result.cost.inputKeys - quiet.result.cost.inputKeys, 4);
    assert.deepEqual(outside.methods, ['GET', 'POST', 'GET']);
    assert.equal(await state(outside.claim), 'retained');
    const use = await custody.acquire(outside.result.queried, { deadline: Date.now() + 10_000 });
    assert.equal(use.status, 'acquired');
    assert.equal(use.bookRankCut, 'scoped');
    await custody.release(use.use, { deadline: Date.now() + 10_000 });
    const matching = await tryOpen('pending', { child: other, scoped: true });
    assert.ok('reason' in matching.result && matching.result.reason === 'identity_pending');
    assert.deepEqual(matching.methods, []);
    assert.equal(await state(matching.claim), 'new');
    const cut = await storedCut(outside.claim);
    assert.equal(cut?.scope, true);
    const retainTogether = async <T>(run: () => Promise<T>) => {
      const offers: { offer: BindingOffer; answer: PromiseWithResolvers<unknown> }[] = [];
      const result = await withBookBindingSteps((step, offer) => {
        if (step !== 'retain') return;
        const answer = Promise.withResolvers<unknown>();
        offers.push({ offer, answer });
        if (offers.length === 2) {
          const settle = (async () => {
            assert.equal(offer.cohort, offers[0]!.offer.cohort);
            return offer.read(
              offers.map(({ offer }) => offer.input),
              Math.min(...offers.map(({ offer }) => offer.deadline)),
            );
          })();
          void settle.then(
            (rows) => offers.forEach(({ answer }, i) => answer.resolve(rows[i])),
            (error) => offers.forEach(({ answer }) => answer.reject(error)),
          );
        }
        return answer.promise;
      }, run);
      assert.equal(offers.length, 2);
      return result;
    };
    const [correctScope, wrongScope] = await retainTogether(() =>
      Promise.all([tryOpen('ready', { scoped: true }), tryOpen('ready', { child: other, cut })]),
    );
    assert.equal(correctScope.result.status, 'retained');
    assert.equal(await state(correctScope.claim), 'retained');
    assert.ok('reason' in wrongScope.result && wrongScope.result.reason === 'binding_mismatch');
    assert.deepEqual(wrongScope.methods, ['GET', 'POST', 'GET', 'DELETE']);
    assert.equal(await state(wrongScope.claim), undefined);
    // An actual matching intermediate effect must fail even when the entire
    // four-transition interval is still present and both endpoint cuts qualify.
    await settle();
    const beforeCrossing = await liveCut();
    const crossing = await tryOpen('ready', {
      scoped: true,
      history: true,
      async duringOpen() {
        assert.ok((await take(4n, requestedTag))?.retained);
        await settle();
        assert.ok((await take(5n, otherTag))?.retained);
        await settle();
        const current = await liveCut();
        assert.equal(current?.scope, true);
        assert.notDeepEqual(current?.lanes, beforeCrossing.lanes);
        const span = (
          await q(
            `SELECT cardinality(book_rank_history) AS width,(book_rank_history[4]).previous_tip::text AS oldest
           FROM search.public_filter_repair_authority WHERE (physical_target,lane)=($1,0)`,
            physical,
          )
        ).rows[0];
        assert.deepEqual(span, { width: 4, oldest: beforeCrossing.lanes[0] });
      },
    });
    assert.ok('reason' in crossing.result && crossing.result.reason === 'binding_mismatch');
    assert.deepEqual(crossing.methods, ['GET', 'POST', 'GET', 'DELETE']);
    assert.equal(await state(crossing.claim), undefined);
    assert.equal(
      (await q('SELECT state FROM semantic.public_filter_bootstrap WHERE bootstrap=$1', crossing.claim)).rows[0]?.state,
      'aborted',
    );
    const gap = await tryOpen('ready', {
      scoped: true,
      history: true,
      async duringOpen() {
        await q('SELECT search.advance_discovery_book_rank($1,1,true)', physical);
        assert.ok((await take(6n, otherTag))?.retained);
      },
    });
    assert.ok('reason' in gap.result && gap.result.reason === 'binding_mismatch');
    assert.deepEqual(gap.methods, ['GET', 'POST', 'GET', 'DELETE']);
    const overWindow = await tryOpen('ready', {
      scoped: true,
      history: true,
      async duringOpen() {
        await settle();
        for (const version of [7n, 8n]) {
          assert.ok((await take(version, otherTag))?.retained);
          await settle();
        }
      },
    });
    assert.ok('reason' in overWindow.result && overWindow.result.reason === 'binding_mismatch');
    assert.deepEqual(overWindow.methods, ['GET', 'POST', 'GET', 'DELETE']);

    assert.ok((await take(9n, newId(0)))?.retained);
    await settle();
    const applied = Promise.withResolvers<void>();
    let openers = 0;
    const duringOpen = async () => {
      if (++openers === 2) {
        try {
          assert.ok((await take(10n, requestedTag))?.retained);
          await settle();
          applied.resolve();
        } catch (error) {
          applied.reject(error);
        }
      }
      return applied.promise;
    };
    const [affected, disjoint] = await retainTogether(() =>
      Promise.all([
        tryOpen('ready', { scoped: true, history: true, duringOpen }),
        tryOpen('ready', { scoped: true, history: true, duringOpen, child: other }),
      ]),
    );
    assert.ok('reason' in affected.result && affected.result.reason === 'binding_mismatch');
    assert.deepEqual(affected.methods, ['GET', 'POST', 'GET', 'DELETE']);
    assert.equal(await state(affected.claim), undefined);
    assert.equal(disjoint.result.status, 'retained');
    assert.deepEqual(disjoint.methods, ['GET', 'POST', 'GET']);
    assert.equal(await state(disjoint.claim), 'retained');

    // The 'ocean' request requires one ASCII term. Equal non-text bounds alone
    // cannot rule out any of these pending copies, including each old image.
    const { capture } = (
      await q('SELECT capture FROM semantic.public_filter_read_definition WHERE read_definition=$1', definition)
    ).rows[0]!;
    const requestDigest = createHash('sha256').update(capture).digest('hex');
    const demand = [1, 0, requestDigest];
    const screened = async (terms = demand) =>
      (
        await q(
          'SELECT search.discovery_book_rank_registered_cut($1,$2,$3,$4,$5::jsonb) AS cut',
          physical,
          uuid,
          consumer,
          capture,
          JSON.stringify(terms),
        )
      ).rows[0]?.cut;
    const proof = async (previous: unknown, current: unknown) =>
      (
        await q(
          'SELECT search.discovery_book_pit_open_excludes($1,$2,$3::jsonb,$4::jsonb,$5) AS ok',
          physical,
          consumer,
          JSON.stringify(previous),
          JSON.stringify(current),
          capture,
        )
      ).rows[0]?.ok;
    const beforeTerms = await screened();
    assert.deepEqual(beforeTerms.demand, demand);
    assert.equal(await screened([0, 0, requestDigest]), null);
    assert.equal(await screened([1, 0, 'a'.repeat(64)]), null);
    const inserted = newId(0);
    const bounds = (terms?: number[], termSlots?: number[]) =>
      JSON.stringify({ keywords: [requestedTag], wordCount: [100, 500], terms, termSlots });
    // A matching attempt blocks retention even when its lane tip has not moved.
    const pendingBirth = await tryOpen('ready', {
      scoped: true,
      history: true,
      async duringOpen() {
        await q(
          `INSERT INTO search.discovery_copy
            (route,source_id,prefix,generation,kind,position,book_write_attempt,book_rank_previous_filter,book_rank_filter)
           VALUES (0,$1,$2,1,'schema:Book',1,gen_random_uuid(),'{"keywords":[],"wordCount":[]}', $3::jsonb)`,
          inserted,
          prefix,
          bounds([0, 8]),
        );
      },
    });
    assert.ok('reason' in pendingBirth.result && pendingBirth.result.reason === 'binding_mismatch');
    assert.deepEqual(pendingBirth.methods, ['GET', 'POST', 'GET', 'DELETE']);
    assert.equal(await state(pendingBirth.claim), undefined);
    assert.equal(await liveCut(), null);
    const during = await screened();
    assert.deepEqual(during.demand, demand);
    assert.deepEqual(during.lanes, beforeTerms.lanes);
    assert.equal(await proof(beforeTerms, during), true);
    assert.equal(await proof({ ...beforeTerms, demand: [2, 0, requestDigest] }, during), false);
    const finish = () =>
      q('UPDATE search.discovery_copy SET settled=true WHERE prefix=$1 AND source_id=$2', prefix, inserted);
    await finish();
    const after = await screened();
    assert.notDeepEqual(after.lanes, beforeTerms.lanes);
    assert.equal(await proof(beforeTerms, after), true);
    const update = (planned: number[] | undefined, slots?: number[]) =>
      q(
        `UPDATE search.discovery_copy SET settled=false,position=position+1,
        book_rank_previous_filter=book_rank_filter,book_rank_filter=$3::jsonb WHERE prefix=$1 AND source_id=$2`,
        prefix,
        inserted,
        bounds(planned, slots),
      );
    // Four detailed transitions cannot cover these disjoint old and new
    // images. The certified term interval still belongs to this allocation.
    for (let i = 0; i < 4; i++) {
      await update([0, i + 1]);
      await finish();
    }
    const disjointEnd = await screened();
    assert.equal(await proof(after, disjointEnd), true);
    assert.equal(await proof(disjointEnd, after), false);
    assert.equal(await proof({ ...after, allocation: crypto.randomUUID() }, disjointEnd), false);
    assert.equal(await proof(after, { ...disjointEnd, lineage: 'different' }), false);
    assert.equal(await proof({ ...after, demand: undefined }, { ...disjointEnd, demand: undefined }), false);
    await update([1, 8]);
    assert.equal(await screened(), null);
    await finish();
    await update([0, 8]);
    assert.equal(await screened(), null);
    await finish();
    assert.equal(await proof(after, await screened()), false);
    for (const unknown of [undefined, [0, -1], [0], [0, 0]]) {
      await update(unknown);
      assert.equal(await screened(), null);
      await finish();
      await update([0, 8]);
      assert.equal(await screened(), null);
      await finish();
    }
    assert.equal(await proof(beforeTerms, await screened()), false);
    // A possible winner cannot disappear when more than four transitions
    // overtake its change. Compare both old and proposed analyzed tokens.
    const slot = createHash('sha256').update('ocean').digest().readUInt16BE(0) >>> 4;
    const sameSize = [...demand, slot];
    const differentSlot = slot ^ 4095;
    await update([1, 0], [differentSlot]);
    await finish();
    const initial = await screened(sameSize);
    assert.ok(initial);
    assert.equal(await screened([...demand, 4096]), null);
    assert.equal(await screened([...demand, slot, 1]), null);
    for (let i = 0; i < 6; i++) {
      await update([1, 0], [differentSlot]);
      assert.equal(await screened(), null);
      assert.ok(await screened(sameSize));
      await finish();
    }
    assert.equal(await proof(initial, await screened(sameSize)), true);
    // Another token sharing one half of the fingerprint still leaves a
    // negative position in the other half. Both halves may collide.
    await update([1, 0], [slot ^ 1]);
    await finish();
    assert.equal(await proof(initial, await screened(sameSize)), true);
    await update([1, 0], [slot ^ 64]);
    await finish();
    assert.equal(await proof(initial, await screened(sameSize)), false);
    const beforeMatch = await screened(sameSize);
    await update([1, 0], [slot]);
    assert.equal(await screened(sameSize), null);
    await finish();
    await update([1, 0], [differentSlot]);
    assert.equal(await screened(sameSize), null);
    await finish();
    for (let i = 0; i < 5; i++) {
      await update([1, 0], [differentSlot]);
      await finish();
    }
    assert.equal(await proof(beforeMatch, await screened(sameSize)), false);
    for (const incomplete of [undefined, [], [-1], [4096], [slot, differentSlot]]) {
      await update([1, 0], incomplete);
      assert.equal(await screened(sameSize), null);
      await finish();
    }
    // The enclosing ranges overlap. Two gaps are provable. A third row
    // must survive as evidence of overflow, even if all three are gaps.
    assert.ok(slot > 0 && slot < 4095);
    for (let n = 1; n <= 3; n++) {
      await q(
        `INSERT INTO search.discovery_copy
          (route,source_id,prefix,generation,kind,position,book_rank_previous_filter,book_rank_filter)
         VALUES (0,$1,$2,1,'schema:Book',1,'{"keywords":[],"wordCount":[]}', $3::jsonb)`,
        newId(0),
        prefix,
        bounds([2, 0], [0, 4095]),
      );
      assert.equal(Boolean(await screened(sameSize)), n < 3);
    }
  } finally {
    await custody.close();
    await pool.end();
  }
});

test('the native PIT opener retains only a bracketed managed Book copy cut', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const custody = createPublicFilterCustody(pool);
  const q = (sql: string, ...args: unknown[]) => pool.query(sql, args);
  const target = {
    prefix: `pit-copy-cut-${crypto.randomUUID().slice(0, 8)}-`,
    generation: 1,
    uuid: 'test-index-uuid',
    incarnation: crypto.randomUUID(),
  };
  const physical = target.prefix + 'discovery-g1';
  const reg = createHash('sha256').update(physical).digest('hex');
  const definition = crypto.randomUUID();
  const source = crypto.randomUUID();
  const publication = crypto.randomUUID();
  const meaning = 'sha256:' + 'a'.repeat(64);
  const consumer = {
    physicalTarget: physical,
    incarnation: target.uuid,
    readDefinition: definition,
    consumerGeneration: 'fixture',
    projectionGeneration: definition,
    meaningDigest: meaning,
    catalogue: null,
  };
  const context = () => ({ deadline: Date.now() + 20_000 });
  const book = { route: 16, id: newId(16), kind: 'schema:Book' };
  const intent = (position: bigint) =>
    retainDiscoveryCopyIntent(pool, book, target, {
      position,
      revision: 0n,
      deleted: false,
      repair: false,
    });
  const settle = (kind = book.kind) =>
    q(
      `UPDATE search.discovery_copy SET settled=true WHERE
    (route,source_id,prefix,generation,kind)=($1,$2,$3,$4,$5)`,
      book.route,
      book.id,
      target.prefix,
      target.generation,
      kind,
    );
  const pendingWriter = async (physicalTarget: string) => {
    const plan = crypto.randomUUID();
    await q(
      `WITH prepared AS (
         INSERT INTO search.identity_receiving_native_plan
           (partition_no,plan_id,job_id,job_epoch,original_id,document_id,physical_target,
            effect_key,scope_digest,source,obligations,action_digest,transaction_id,initial_copy_count)
         VALUES(1,$1,$1,1,$2,$2,$3,'fixture',$4,'{}','{}',$4,$1,0)
         RETURNING partition_no,physical_target,plan_id
       ) INSERT INTO search.identity_receiving_native_pending SELECT * FROM prepared`,
      plan,
      book.id,
      physicalTarget,
      'a'.repeat(64),
    );
    return () => q('DELETE FROM search.identity_receiving_native_pending WHERE partition_no=1 AND plan_id=$1', plan);
  };
  const readCut = (observation: string) =>
    q(
      `SELECT book_rank_copy_cut AS cut FROM search.public_filter_observation
    WHERE (partition_no,observation)=(0,$1)`,
      observation,
    ).then(({ rows }) => rows[0]?.cut);
  const seedClaim = async () => {
    const id = crypto.randomUUID();
    await q(
      `INSERT INTO semantic.public_filter_bootstrap(partition_no,bootstrap,read_definition,request_key,consumer,
      snapshot_kind,native_snapshot,owner_epoch,source_position,state,coverage_generation,coverage_publication)
      VALUES(0,$1,$2,$3,$4,'pit',pg_current_snapshot(),1,0,'begun',1,$5)`,
      id,
      definition,
      'pit:' + id,
      encode(consumer),
      publication,
    );
    await q(
      `INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
      VALUES(0,$1,$2,$3,$4,$3)`,
      reg,
      id,
      Date.now() + 40_000,
      target.prefix,
    );
    return { id, observation: '0:' + id };
  };
  const fail = async (): Promise<never> => {
    throw new Error('Unexpected engine bulk');
  };
  const attemptOpen = async (
    track: boolean | 'required',
    duringOpen?: (claim: Awaited<ReturnType<typeof seedClaim>>) => Promise<unknown>,
    firstPage = false,
    owner = custody,
  ) => {
    const claim = await seedClaim();
    let calls = 0;
    let granted = false;
    const pit = 'fixture-' + claim.id;
    const deleted: string[] = [];
    const engine: OpenSearch = {
      bulk: fail,
      async request<T>(method: string, path: string, body?: unknown) {
        calls++;
        if (method === 'GET' && path === '/' + physical + '/_settings')
          return { status: 200, body: { [physical]: { settings: { index: { uuid: target.uuid } } } } as T };
        if (method === 'DELETE') {
          assert.equal(path, '/_search/point_in_time');
          assert.deepEqual(body, { pit_id: [pit] });
          deleted.push(pit);
          return { status: 200, body: { pits: [{ pit_id: pit, successful: true }] } as T };
        }
        assert.equal(method, 'POST');
        assert.equal(path, '/' + physical + '/_search/point_in_time?keep_alive=30000ms');
        assert.equal(granted, true);
        await duringOpen?.(claim);
        return { status: 200, body: { pit_id: pit, _shards: completePitShards } as T };
      },
    };
    const requestContext = context();
    const result = await owner.openPit(
      {
        registration: { partition: 0, id: reg },
        claim: claim.observation,
        covered: { observation: claim.observation },
        keepAliveMs: 30_000,
        ...(track && { retainBookRankCopyCut: track }),
        ...(firstPage && { retainRankedPageUse: true as const }),
      },
      engine,
      requestContext,
      async () => {
        await q(
          "UPDATE search.public_filter_pit_claim SET state='opening',consumer_work='initial' WHERE bootstrap=$1",
          claim.id,
        );
        return () => {
          granted = true;
        };
      },
    );
    return { result, claim, cut: await readCut(claim.observation), calls, granted, deleted, pit, requestContext };
  };
  const open = async (track: boolean | 'required', duringOpen?: () => Promise<unknown>) => {
    const { result, cut, calls } = await attemptOpen(track, duringOpen && (() => duringOpen()));
    if (result.status !== 'retained') throw new Error(JSON.stringify(result));
    assert.equal(calls, 3);
    assert.notEqual(cut, undefined);
    return { result, cut };
  };
  const expectRefused = async (opened: Awaited<ReturnType<typeof attemptOpen>>) => {
    assert.equal(opened.result.status, 'unready');
    if (opened.result.status === 'unready') assert.equal(opened.result.reason, 'binding_mismatch');
    assert.equal(opened.cut, undefined);
    assert.deepEqual(opened.deleted, [opened.pit]);
    assert.equal(
      (
        await q(
          'SELECT FROM search.public_filter_reference WHERE partition_no=0 AND observation=$1',
          opened.claim.observation,
        )
      ).rowCount,
      0,
    );
    assert.equal(
      (await q('SELECT state FROM semantic.public_filter_bootstrap WHERE bootstrap=$1', opened.claim.id)).rows[0]
        ?.state,
      'aborted',
    );
  };
  const openBehindPublication = async (whileWaiting: (client: PoolClient, bootstrap: string) => Promise<unknown>) => {
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(lockPublicationFence, [physical]);
      const posted = Promise.withResolvers<string>();
      const request = attemptOpen('required', async ({ id }) => posted.resolve(id), true);
      try {
        const bootstrap = await Promise.race([
          posted.promise,
          request.then(({ result }) => {
            throw new Error('Opener failed to dispatch: ' + JSON.stringify(result));
          }),
        ]);
        const limit = Date.now() + 3_000;
        while (true) {
          const waiting = await holder.query(`
            SELECT FROM pg_locks held JOIN pg_locks pending
              USING(locktype,database,classid,objid,objsubid)
            WHERE held.pid=pg_backend_pid() AND held.locktype='advisory' AND held.granted AND NOT pending.granted`);
          if (waiting.rowCount) break;
          assert.ok(Date.now() < limit, 'retention is waiting for the native publication lock');
          await Bun.sleep(10);
        }
        await whileWaiting(holder, bootstrap);
        await holder.query('COMMIT');
      } catch (error) {
        await holder.query('ROLLBACK');
        await request.catch(() => {});
        throw error;
      }
      return await request;
    } finally {
      holder.release();
    }
  };
  try {
    await q(
      `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,state,kinds)
      VALUES ($1,1,$2,$3,'active',ARRAY['schema:Book','account'])`,
      target.prefix,
      target.uuid,
      target.incarnation,
    );
    await q(
      'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES(0,$1,$2)',
      physical,
      target.uuid,
    );
    await q(
      `INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state)
      VALUES(0,$1,$2,$3,$4,'active')`,
      reg,
      physical,
      encode(consumer),
      encode({}),
    );
    await q(
      `INSERT INTO semantic.public_filter_source(partition_no,source_id,configuration,route_digest,owner_epoch,family)
      VALUES(0,$1,$2,$3,1,'global-subject-v1')`,
      source,
      crypto.randomUUID(),
      createHash('sha256').update(source).digest('hex'),
    );
    const capture = encode({});
    await q(
      `INSERT INTO semantic.public_filter_read_definition(partition_no,read_definition,source_id,configuration,
      release_digest,capture_digest,capture,dependency_keys,coverage_keys)
      SELECT 0,$1,source_id,configuration,$2,$3,$5,'[]',ARRAY['["type"]']
      FROM semantic.public_filter_source WHERE (partition_no,source_id)=(0,$4)`,
      definition,
      meaning,
      createHash('sha256').update(capture).digest('hex'),
      source,
      capture,
    );
    const ordinary = await open(false);
    assert.equal(ordinary.cut, null);
    const stable = await open('required');
    assert.equal(stable.cut.allocation, target.incarnation);
    assert.deepEqual(stable.cut.lanes, ['0', '0', '0', '0']);
    assert.equal(stable.result.cost.statements, ordinary.result.cost.statements);
    assert.equal(stable.result.cost.inputKeys - ordinary.result.cost.inputKeys, 18);
    const inline = await attemptOpen('required', undefined, true);
    assert.equal(inline.result.status, 'retained');
    if (inline.result.status !== 'retained' || !inline.result.rankedPageUse) throw new Error('Missing first-page use');
    const use = inline.result.rankedPageUse;
    assert.equal(use.observation, inline.claim.observation);
    assert.deepEqual(inline.cut, stable.cut);
    assert.equal(inline.result.cost.statements, 2, 'read the owner and retain the ranked reference');
    assert.deepEqual(
      (
        await q(
          'SELECT token,expires_at::float8 FROM search.public_filter_reference WHERE partition_no=0 AND observation=$1',
          use.observation,
        )
      ).rows,
      [{ token: use.token, expires_at: inline.requestContext.deadline }],
    );
    assert.equal((await custody.release(use, context())).status, 'released');
    await retainDiscoveryCopyIntent(pool, { ...book, kind: 'account' }, target, {
      position: 1n,
      revision: 1n,
      deleted: false,
      repair: false,
    });
    assert.equal(
      (await q('SELECT search.discovery_replacement_physical_pending($1,1,$2) AS pending', target.prefix, physical))
        .rows[0]?.pending,
      true,
    );
    const accountSettlesDuringOpen = await open('required', () => settle('account'));
    assert.deepEqual(accountSettlesDuringOpen.cut, stable.cut);
    assert.equal(
      (
        await q(
          'SELECT revision::text FROM search.public_filter_repair_authority WHERE physical_target=$1 AND lane=1',
          physical,
        )
      ).rows[0]?.revision,
      '2',
    );
    const moved = await open(true, async () => {
      await intent(1n);
      await settle();
    });
    assert.equal(moved.cut, null);
    await intent(2n);
    const pending = await open(true, settle);
    assert.equal(pending.cut, null);
    const current = await open(true);
    assert.deepEqual(current.cut.lanes, ['0', '6', '0', '0']);
    const subjectPending = await pendingWriter(target.prefix + 'subjects-g1');
    assert.deepEqual((await open(true)).cut, current.cut);
    await subjectPending();
    const opaqueRoundTrip = await open(true, async () => {
      const release = await pendingWriter(physical);
      assert.equal(
        (await q('SELECT search.discovery_book_rank_copy_cut($1,$2) AS cut', physical, target.uuid)).rows[0]?.cut,
        null,
      );
      await release();
    });
    assert.equal(opaqueRoundTrip.cut, null);
    const rankLane = async () =>
      (
        await q(
          'SELECT book_rank_tip::text AS tip,book_rank_floor::text AS floor FROM search.public_filter_repair_authority WHERE physical_target=$1 AND lane=1',
          physical,
        )
      ).rows[0];
    assert.deepEqual(await rankLane(), { tip: '8', floor: '8' });
    await q(
      "DELETE FROM search.discovery_copy WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,1,'schema:Book')",
      book.route,
      book.id,
      target.prefix,
    );
    assert.deepEqual(await rankLane(), { tip: '9', floor: '9' });
    const edit = { ...book, id: newId(book.route) };
    const prior = { keywords: [], wordCount: [] } as const;
    const possible = { keywords: [newId(0)], wordCount: [100, 500] } as const;
    const take = async (position: bigint, bookRankFilter: typeof prior | typeof possible, deleted = false) =>
      retainDiscoveryCopyIntent(pool, edit, target, { position, revision: 0n, deleted, repair: false, bookRankFilter });
    const booked = async () =>
      (
        await q(
          `SELECT book_rank_previous_filter AS prior,book_rank_filter AS intended,settled FROM search.discovery_copy
       WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,1,'schema:Book')`,
          edit.route,
          edit.id,
          target.prefix,
        )
      ).rows[0];
    const settleEdit = (position: bigint) =>
      q(
        `UPDATE search.discovery_copy SET settled=true
       WHERE (route,source_id,prefix,generation,kind,position)=($1,$2,$3,1,'schema:Book',$4)`,
        edit.route,
        edit.id,
        target.prefix,
        String(position),
      );
    await take(1n, prior);
    assert.deepEqual(await booked(), { prior: null, intended: prior, settled: false });
    const unknownBirth = await attemptOpen('required');
    assert.ok('reason' in unknownBirth.result && unknownBirth.result.reason === 'identity_pending');
    assert.equal(unknownBirth.cut, undefined);
    assert.equal(unknownBirth.calls, 0);
    assert.equal(unknownBirth.granted, false);
    await settleEdit(1n);
    const beforeDisjoint = await open('required');
    await take(2n, prior);
    const whileDisjoint = await open('required', () => settleEdit(2n));
    assert.deepEqual(whileDisjoint.cut, beforeDisjoint.cut);
    const crossing = await attemptOpen('required', async () => {
      await take(3n, possible);
      await take(3n, prior);
    });
    assert.ok('reason' in crossing.result && crossing.result.reason === 'binding_mismatch');
    assert.equal(crossing.cut, undefined);
    assert.deepEqual(crossing.deleted, [crossing.pit]);
    assert.equal(
      (await q('SELECT FROM search.public_filter_pit_claim WHERE bootstrap=$1', crossing.claim.id)).rowCount,
      0,
    );
    assert.equal(
      (await q('SELECT state FROM semantic.public_filter_bootstrap WHERE bootstrap=$1', crossing.claim.id)).rows[0]
        ?.state,
      'aborted',
    );
    await settleEdit(3n);
    await take(4n, possible);
    await take(4n, possible);
    assert.deepEqual(await booked(), { prior, intended: possible, settled: false });
    // The earlier possible match may already be visible even if its reply was lost.
    await take(4n, prior);
    assert.deepEqual(await booked(), { prior: null, intended: prior, settled: false });
    await take(5n, prior);
    assert.equal((await settleEdit(4n)).rowCount, 0);
    assert.deepEqual(await booked(), { prior: null, intended: prior, settled: false });
    await settleEdit(5n);
    await take(6n, possible, true);
    assert.deepEqual(await booked(), { prior, intended: prior, settled: false });
    await settleEdit(6n);
    assert.deepEqual(await booked(), { prior: null, intended: prior, settled: true });
    const lease = await custody.acquire(stable.result.queried, context());
    if (lease.status !== 'acquired') throw new Error(JSON.stringify(lease));
    const successor = await custody.retainPit(
      { queried: stable.result.queried, use: lease.use, pit: 'rotated-pit' },
      context(),
    );
    if (successor.status !== 'retained') throw new Error(JSON.stringify(successor));
    assert.equal(successor.queried.snapshot.observation, stable.result.queried.snapshot.observation);
    assert.deepEqual(await readCut(successor.queried.snapshot.observation), stable.cut);
    // The preflight reference can plan the same page even after PIT rotation.
    const page = crypto.randomUUID();
    const pageDeadline = context().deadline;
    const planned = await q(
      pageControls.plan(1),
      0,
      successor.queried.snapshot.observation,
      page,
      lease.use.token,
      Date.now(),
      pageDeadline,
      null,
      0,
      null,
      303,
      '{}',
    );
    assert.deepEqual(planned.rows, [{ id: page }]);
    const references = () =>
      q(
        'SELECT token FROM search.public_filter_reference WHERE partition_no=0 AND observation=$1',
        lease.use.observation,
      );
    assert.deepEqual((await references()).rows, [{ token: lease.use.token }]);
    const released = await custody.release(lease.use, context());
    assert.equal(released.status, 'released');
    assert.equal((await references()).rowCount, 0);
    const separate = await custody.acquire(current.result.queried, context(), true);
    if (separate.status !== 'acquired') throw new Error(JSON.stringify(separate));
    assert.equal(released.cost.inputKeys + separate.cost.inputKeys, 14);
    assert.equal(released.cost.statements + separate.cost.statements, 5);
    await custody.release(separate.use, context());

    const continued = current.result.queried;
    const observation = continued.snapshot.observation;
    const execution = crypto.randomUUID();
    const foreign = crypto.randomUUID();
    const window = encodeRetainedWindow({
      raw: [],
      before: [1, newId(0)],
      parent: null,
      rounds: 1,
      charged: 1,
      consumed: 0,
    });
    await q(
      `INSERT INTO search.public_filter_execution(partition_no,observation,id,execution,consumer_window)
       VALUES(0,$1,$2,$5,$6),(0,$3,$4,$5,$6)`,
      observation,
      execution,
      successor.queried.snapshot.observation,
      foreign,
      encode({}),
      window,
    );
    const previous = await q(pageControls.previousWindow(1), 0, observation, execution);
    const resumed = await custody.acquire(continued, context(), true, execution);
    if (resumed.status !== 'acquired') throw new Error(JSON.stringify(resumed));
    assert.equal(resumed.previousWindow, previous.rows[0]?.consumer_window);
    assert.equal(resumed.previousWindow, window);
    assert.equal(resumed.consumerWork, separate.consumerWork);
    assert.equal(resumed.bookRankCut, separate.bookRankCut);
    assert.equal(resumed.cost.statements, separate.cost.statements);
    assert.equal(resumed.cost.rows, separate.cost.rows + 1);
    const unrelated = await custody.acquire(continued, context(), true, foreign);
    if (unrelated.status !== 'acquired') throw new Error(JSON.stringify(unrelated));
    assert.equal(unrelated.previousWindow, null);
    await custody.release(unrelated.use, context());
    assert.equal((await custody.acquire(stable.result.queried, context(), true, foreign)).status, 'unready');

    const changed = encodeRetainedWindow({
      raw: [],
      before: [2, newId(0)],
      parent: null,
      rounds: 1,
      charged: 1,
      consumed: 0,
    });
    await q(
      `UPDATE search.public_filter_execution SET consumer_window=$3 WHERE (partition_no,observation,id)=(0,$1,$2)`,
      observation,
      execution,
      changed,
    );
    const planContinuation = (previousWindow: string) =>
      q(
        pageControls.plan(1),
        0,
        observation,
        crypto.randomUUID(),
        resumed.use.token,
        Date.now(),
        context().deadline,
        execution,
        0,
        previousWindow,
        303,
        '{}',
      );
    assert.equal((await planContinuation(window)).rowCount, 0);
    assert.equal((await planContinuation(changed)).rowCount, 1);
    await custody.release(resumed.use, context());

    await q(
      `INSERT INTO search.identity_writer_gate(partition_no,physical_target,consumer,incarnation,write_alias,owner_epoch)
       VALUES(0,$1,'discovery',$2,$1,1)`,
      physical,
      target.uuid,
    );
    const unpublished = await openBehindPublication((client) =>
      client.query(
        `UPDATE search.identity_writer_gate
         SET publication_fence=$2,publication_job=$2,publication_consumer='{}'::jsonb
         WHERE partition_no=0 AND physical_target=$1`,
        [physical, crypto.randomUUID()],
      ),
    );
    await expectRefused(unpublished);
    await q(
      'UPDATE search.identity_writer_gate SET publication_fence=NULL WHERE partition_no=0 AND physical_target=$1',
      physical,
    );
    const expired = await openBehindPublication(async (client, bootstrap) => {
      const { rows } = await client.query<{ deadline: number }>(
        `UPDATE search.public_filter_pit_claim SET deadline=floor(extract(epoch FROM clock_timestamp())*1000)::bigint+100
         WHERE (partition_no,registration,bootstrap)=(0,$1,$2)
         RETURNING deadline::float8`,
        [reg, bootstrap],
      );
      assert.equal(rows.length, 1);
      await client.query('SELECT pg_sleep_until(to_timestamp($1::float8/1000))', [rows[0]!.deadline]);
    });
    await expectRefused(expired);

    const fallbackPool = createPool(process.env.DATABASE_URL!, { max: 1 });
    const fallbackCustody = createPublicFilterCustody(fallbackPool);
    try {
      await fallbackPool.query('SET SESSION CHARACTERISTICS AS TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      const fallback = await attemptOpen('required', undefined, true, fallbackCustody);
      assert.equal(fallback.result.status, 'retained', JSON.stringify(fallback.result));
      if (fallback.result.status !== 'retained' || !fallback.result.rankedPageUse)
        throw new Error('Missing fallback use');
      assert.equal(fallback.result.cost.statements, 5);
      assert.deepEqual(fallback.deleted, []);
      assert.equal((await custody.release(fallback.result.rankedPageUse, context())).status, 'released');
    } finally {
      await fallbackCustody.close();
      await fallbackPool.end();
    }

    const lostPool = createPool(process.env.DATABASE_URL!);
    const lostCustody = createPublicFilterCustody(lostPool);
    const retained = Promise.withResolvers<{ use: { observation: string; token: string }; original: string }>();
    lostPool.on('connect', (client: PoolClient) => {
      const query = client.query;
      client.query = ((input: string | QueryConfig, ...args: unknown[]) => {
        const response = Reflect.apply(query, client, [input, ...args]);
        if (typeof input === 'string' || input.name !== 'search_retain_serving_pit_v7') return response;
        return response.then(async () => {
          const [item] = JSON.parse(input.values![2]);
          const queried = decode<Parameters<typeof custody.acquire>[0]>(item.queried);
          const sibling = await custody.acquire(queried, context(), true);
          if (sibling.status !== 'acquired') throw new Error(JSON.stringify(sibling));
          retained.resolve({ use: sibling.use, original: item.reference_token });
          throw new Error('Lost reply after durable retention');
        });
      }) as PoolClient['query'];
    });
    const lost = attemptOpen('required', undefined, true, lostCustody);
    try {
      const { use: sibling, original } = await Promise.race([
        retained.promise,
        lost.then(({ result }) => {
          throw new Error('Opener did not retain: ' + JSON.stringify(result));
        }),
      ]);
      try {
        assert.notEqual(sibling.token, original);
        const limit = Date.now() + 3_000;
        while (true) {
          const { rows } = await q(
            `SELECT o.state,r.token FROM search.public_filter_observation o
             LEFT JOIN search.public_filter_reference r USING(partition_no,observation)
             WHERE (o.partition_no,o.observation)=(0,$1) ORDER BY r.token`,
            sibling.observation,
          );
          if (rows[0]?.state === 'closing') {
            assert.deepEqual(rows, [{ state: 'closing', token: sibling.token }]);
            break;
          }
          assert.ok(Date.now() < limit, 'lost reply closes only its original reference');
          await Bun.sleep(10);
        }
      } finally {
        assert.equal((await custody.release(sibling, context())).status, 'released');
      }
      const abandoned = await lost;
      assert.equal(abandoned.result.status, 'unavailable');
      assert.deepEqual(abandoned.deleted, [abandoned.pit]);
      assert.equal(
        (
          await q(
            'SELECT state FROM search.public_filter_observation WHERE partition_no=0 AND observation=$1',
            sibling.observation,
          )
        ).rows[0]?.state,
        'closed',
      );
    } finally {
      await lost.catch(() => {});
      await lostCustody.close();
      await lostPool.end();
    }
  } finally {
    await custody.close();
    await pool.end();
  }
});

test('the Book seal refuses a moved publication even while its old physical generation stays active', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const custody = createPublicFilterCustody(pool);
  const prefix = `book-seal-${crypto.randomUUID().slice(0, 8)}-`;
  const target = prefix + 'discovery-g1';
  const uuid = 'native-book-seal';
  const allocation = crypto.randomUUID();
  const context = { deadline: Date.now() + 20_000 };
  const search: OpenSearch = {
    async request<T>(method: string) {
      const body =
        method === 'GET'
          ? { [target]: { settings: { index: { uuid } } } }
          : method === 'POST'
            ? { pit_id: 'book-seal-pit', _shards: completePitShards }
            : { pits: [{ pit_id: 'book-seal-pit', successful: true }] };
      return { status: 200, body: body as T };
    },
    async bulk() {
      throw new Error('Unexpected engine bulk');
    },
  };
  try {
    const capture: DiscoveryConsumerCaptureInput = {
      representation: 'discovery-v1',
      comparator: 'mixed-public-v1',
      filterDocument: { type: { in: ['schema:Book'] } },
      text: undefined,
      sort: 'id',
      size: 2,
      pageSize: 1,
    };
    const meaning = { digest: bundledDigest, release: bundledRelease };
    const registered = await custody.register(
      {
        definition: {
          source: { id: crypto.randomUUID(), partition: 0, epoch: 1, configuration: crypto.randomUUID() },
          readDefinition: crypto.randomUUID(),
          capture,
          dependencyKeys: compileDiscoveryConsumerCapture(capture, meaning, undefined).dependencyKeys,
          meaning,
        },
        physicalTarget: target,
        consumerGeneration: 'fixture',
        projectionGeneration: 'fixture',
      },
      search,
      context,
    );
    if (registered.status !== 'registered') throw new Error(JSON.stringify(registered));
    const opened = await custody.openPit(
      { registration: registered.registration, covered: { observation: 'seal' }, keepAliveMs: 30_000 },
      search,
      context,
    );
    if (opened.status !== 'retained') throw new Error(JSON.stringify(opened));
    const observation = opened.queried.snapshot.observation;
    const acquired = await custody.acquire(opened.queried, context);
    if (acquired.status !== 'acquired') throw new Error(JSON.stringify(acquired));

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const run = (sql: string, ...values: unknown[]) => client.query(sql, values);
      const page = crypto.randomUUID();
      const tail = crypto.randomUUID();
      const head = (
        await run('SELECT coalesce(max(head),0)+1 AS head FROM semantic.definition_activation WHERE route=0')
      ).rows[0]!.head;
      const command = crypto.randomUUID();
      await run(
        `INSERT INTO semantic.definition_release(route,digest,body,recorded_transaction_id)
         VALUES(0,$1,$2,$3) ON CONFLICT DO NOTHING`,
        bundledDigest,
        bundledRelease,
        command,
      );
      await run(
        'INSERT INTO semantic.definition_activation(route,head,digest,recorded_transaction_id) VALUES(0,$1,$2,$3)',
        head,
        bundledDigest,
        command,
      );
      await run(
        `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,state,kinds) VALUES
         ($1,1,$2,$3,'active',ARRAY['schema:Book']),($1,2,$4,$5,'ready',ARRAY['schema:Book'])`,
        prefix,
        uuid,
        allocation,
        'new-index',
        crypto.randomUUID(),
      );
      await run(
        `INSERT INTO search.discovery_book_view
         (prefix,generation,index_uuid,incarnation,release_head,release_digest,registration,definition,bootstrap,receiver_receipt)
         SELECT prefix,generation,index_uuid,incarnation,$2,$3,$4,$5,$6,'fixture'
         FROM search.discovery_generation WHERE prefix=$1 AND generation=2`,
        prefix,
        head,
        bundledDigest,
        registered.registration.id,
        registered.consumer.readDefinition,
        crypto.randomUUID(),
      );
      await run(
        pageControls.plan(1),
        0,
        observation,
        page,
        acquired.use.token,
        Date.now(),
        context.deadline,
        null,
        0,
        null,
        3,
        '{}',
      );
      await run(
        "UPDATE search.public_filter_coverage_page SET state='open',revision=revision+1 WHERE partition_no=0 AND id=$1",
        page,
      );
      await run(
        `UPDATE search.public_filter_coverage_page SET pending=$2,rounds=1,charged=2,revision=revision+1
         WHERE partition_no=0 AND id=$1`,
        page,
        tail,
      );
      await run(
        `INSERT INTO search.public_filter_execution(partition_no,observation,id,execution,page_id,page_ordinal,
          page_consumed,page_size,page_status,page_engine_started) VALUES(0,$1,$2,'{}',$3,1,0,2,'dispatched',false)`,
        observation,
        tail,
        page,
      );
      await run(pageControls.complete(1), 0, page, tail, '{}', '{"raw":["first","second"]}', 0, '{}', 2);
      const seal = (consumed: number, incarnation = allocation) =>
        run(
          pageControls.sealBook(1),
          0,
          page,
          tail,
          context.deadline,
          '{}',
          consumed,
          prefix,
          1,
          uuid,
          incarnation,
          bundledDigest,
        );
      const sealStable = (consumed: number, queried = encode(opened.queried)) =>
        run(
          pageControls.sealStableBook(1),
          0,
          page,
          tail,
          context.deadline,
          '{}',
          consumed,
          prefix,
          1,
          uuid,
          allocation,
          bundledDigest,
          observation,
          queried,
          target,
          false,
        );
      const unbound = async (replaced: boolean) => {
        assert.deepEqual((await seal(1)).rows, [
          { id: page, book_bound: false, book_replaced: replaced, book_release_head: null },
        ]);
        assert.deepEqual((await sealStable(1)).rows, [
          {
            id: page,
            book_bound: false,
            book_replaced: replaced,
            book_rank_moved: false,
            book_rank_strict_unavailable: false,
            rank_seal_execution: null,
            rank_seal_transaction: null,
            rank_seal_cut: null,
            book_release_head: null,
          },
        ]);
      };
      await unbound(true);
      assert.deepEqual(
        (
          await run(
            'SELECT state,tail_consumed FROM search.public_filter_coverage_page WHERE partition_no=0 AND id=$1',
            page,
          )
        ).rows,
        [{ state: 'open', tail_consumed: null }],
      );
      await run('SAVEPOINT no_book_publication');
      await run('DELETE FROM search.discovery_book_view WHERE prefix=$1', prefix);
      await unbound(false);
      await run('ROLLBACK TO SAVEPOINT no_book_publication');
      await run(
        'UPDATE search.discovery_book_view SET generation=1,index_uuid=$2,incarnation=$3 WHERE prefix=$1',
        prefix,
        uuid,
        allocation,
      );
      assert.deepEqual((await seal(1, crypto.randomUUID())).rows, [
        { id: page, book_bound: false, book_replaced: true, book_release_head: null },
      ]);
      await run(
        'INSERT INTO semantic.definition_activation(route,head,digest,recorded_transaction_id) VALUES(0,$1,$2,$3)',
        head + 1,
        bundledDigest,
        command,
      );
      await unbound(false);
      await run('UPDATE search.discovery_book_view SET release_head=$2 WHERE prefix=$1', prefix, head + 1);
      assert.deepEqual((await sealStable(1)).rows, []);
      const stored = await run(
        `UPDATE search.public_filter_observation SET book_rank_copy_cut=search.discovery_book_rank_copy_cut($2,$3)
         WHERE (partition_no,observation)=(0,$1) RETURNING book_rank_copy_cut`,
        observation,
        target,
        uuid,
      );
      const originalCut = stored.rows[0]?.book_rank_copy_cut;
      assert.ok(originalCut);
      const moved = {
        id: page,
        book_bound: true,
        book_replaced: false,
        book_rank_moved: true,
        book_rank_strict_unavailable: false,
        rank_seal_execution: null,
        rank_seal_transaction: null,
        rank_seal_cut: null,
        book_release_head: null,
      };
      await run(
        `UPDATE search.public_filter_observation SET book_rank_copy_cut=jsonb_set(book_rank_copy_cut,'{lanes,0}','"101"')
         WHERE (partition_no,observation)=(0,$1)`,
        observation,
      );
      assert.deepEqual((await sealStable(1)).rows, [moved]);
      assert.equal(
        (await run('SELECT state FROM search.public_filter_coverage_page WHERE id=$1', page)).rows[0]?.state,
        'open',
      );
      await run(
        'UPDATE search.public_filter_observation SET book_rank_copy_cut=$2 WHERE observation=$1',
        observation,
        originalCut,
      );
      await run('SAVEPOINT before_pending');
      assert.ok(
        (
          await retainDiscoveryCopyIntent(
            client,
            { route: 0, id: newId(0), kind: 'schema:Book' },
            { prefix, generation: 1 },
            { position: 1n, revision: 1n, deleted: false, repair: false },
          )
        )?.retained,
      );
      assert.equal(
        (await run('SELECT search.discovery_book_rank_copy_cut($1,$2) AS cut', target, uuid)).rows[0]?.cut,
        null,
      );
      assert.deepEqual((await sealStable(1)).rows, [{ ...moved, book_rank_strict_unavailable: true }]);
      assert.equal(
        (await run('SELECT state FROM search.public_filter_coverage_page WHERE id=$1', page)).rows[0]?.state,
        'open',
      );
      await run('ROLLBACK TO SAVEPOINT before_pending');
      assert.deepEqual((await sealStable(1, 'wrong-tuple')).rows, []);
      assert.deepEqual((await sealStable(3)).rows, []);
      await run('SAVEPOINT before_stable');
      const finishedSeal = (await sealStable(1)).rows[0];
      assert.equal(finishedSeal?.id, page);
      assert.equal(finishedSeal?.book_bound, true);
      assert.equal(finishedSeal?.book_replaced, false);
      assert.equal(finishedSeal?.book_rank_moved, false);
      assert.equal(finishedSeal?.book_rank_strict_unavailable, false);
      assert.equal(finishedSeal?.rank_seal_execution, tail);
      assert.match(finishedSeal?.rank_seal_transaction, /^[0-9]+$/);
      assert.deepEqual(finishedSeal?.rank_seal_cut, originalCut);
      assert.equal(finishedSeal?.book_release_head, head + 1);
      assert.deepEqual((await sealStable(1)).rows, []);
      await run('ROLLBACK TO SAVEPOINT before_stable');
      assert.deepEqual((await seal(3)).rows, []);
      assert.deepEqual((await seal(1)).rows, [
        { id: page, book_bound: true, book_replaced: false, book_release_head: head + 1 },
      ]);
      assert.deepEqual((await seal(1)).rows, []);
    } finally {
      await client.query('ROLLBACK');
      client.release();
      await custody.release(acquired.use, context);
      await custody.closeObservation(opened.queried, search, context);
    }
  } finally {
    await custody.close();
    await pool.end();
  }
});
