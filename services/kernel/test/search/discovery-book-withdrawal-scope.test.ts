import { test } from 'bun:test';
import pg from 'pg';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { nativeSourceQuery } from '../../src/database/native-source-query.ts';
import mixedBookRenewal from '../../src/semantic/public-filter-mixed-book-renewal.sql';
import { newId } from '../../src/route/route.ts';
import { decode, encode, encodeRetainedWindow, tree } from '../../src/search/public-filter-codec.ts';
import { createPublicFilterCustody } from '../../src/search/public-filter-custody.ts';
import { bookRankTermRunSql } from '../../src/search/stock-book-rank-window.ts';
import {
  bookReservedWindowDispatch,
  closeExhaustedBookFirstWindow,
  completeBookContinuationWindow,
  completeStableBookFirstWindow,
  completeStableRetainedBookFirstWindow,
  sealExhaustedBookFirstWindow,
  singlePageControls,
  type ControlRow,
} from '../../src/search/book-page-controls.ts';
import {
  withBookRankFinalCuts,
  withBookRankStableSeal,
  withPublicFilterCoverageStart,
  withPublicFilterRoleClient,
} from '../../src/search/public-filter-coverage-page.ts';
import { createSearchSourceBindingAdapter } from '../../src/search/source-binding-adapter.ts';
import { readDiscoveryBookRankDelta } from '../../src/search/discovery-book-rank-delta.ts';
import { closeBookRankParentSql, readBookRankParentSql } from '../../src/search/book-rank-window-reader.ts';
import type { DiscoveryConsumerCaptureInput, DiscoveryRegistry } from '../../src/search/discovery.ts';
import type { PublicFilterProjectionMeaning } from '../../src/semantic/index.ts';
import {
  readHandedOffDiscoveryStart,
  readPublicFilterPopulation,
  retainCleanDiscoveryResume,
} from '../../src/semantic/public-filter-coverage-population.ts';
import {
  handoffCleanDiscoveryBookPitForPage,
  handoffDiscoveryBookPitForPage,
} from '../../src/semantic/public-filter-source-binding.ts';
import {
  PUBLIC_FILTER_CATALOGUE_TEXT_KEYS,
  publicFilterCoverageKeys,
} from '../../src/semantic/public-filter-coverage-pending.ts';
import {
  discoveryBookAttachment,
  captureDiscoveryBookWithdrawals,
  captureDiscoveryBookWithdrawalsOnReadyPlacement,
  currentDiscoveryBookWithdrawalCoverage,
  discoveryBookWithdrawalCaptureCost,
  discoveryBookWithdrawalScope,
} from '../../src/semantic/public-filter-discovery-book-withdrawals.ts';
import { retainDiscoveryCopyIntent, settleDiscoveryBookWithdrawal } from '../../src/search/discovery-copy-intent.ts';

const keyedAssetCoverage = readFileSync(
  new URL('../../src/semantic/public-filter-asset-coverage.sql-fragment', import.meta.url),
  'utf8',
);
const mixedReconciliation = readFileSync(
  new URL('../../src/semantic/public-filter-mixed-reconcile.sql-fragment', import.meta.url),
  'utf8',
);
const mixedPendingOriginal = readFileSync(
  new URL('../../src/semantic/public-filter-mixed-pending-original.sql-fragment', import.meta.url),
  'utf8',
);

test('native Discovery shape preserves mixed page eligibility and capture refusals', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const tag = newId(16);
  const makeCapture = (size: number | string, pageSize: number) => ({
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    sort: 'relevance',
    size,
    pageSize,
    text: { kind: 'term', value: 'night train' },
    query: { match: { search_text: { _name: 't0', operator: 'and', query: 'night train' } } },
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
  const encodeCapture = (size: number | string, pageSize: number) =>
    JSON.stringify(tree(makeCapture(size, pageSize), 'value'));
  const withLeadingSize = (size: number | string) => {
    const [encoding, members] = tree(makeCapture(21, 10), 'value');
    return JSON.stringify([encoding, [['size', ['value', size]], ...(members as unknown[])]]);
  };
  const withMalformedQuery = (size: number) => {
    const [encoding, members] = tree(makeCapture(size, 10), 'value');
    return JSON.stringify([
      encoding,
      (members as [string, unknown][]).map((member) => (member[0] === 'query' ? ['query', ['object', false]] : member)),
    ]);
  };
  try {
    const { rows } = await pool.query(
      `SELECT shape.domain, shape.rank_predicate
       FROM unnest($1::text[]) WITH ORDINALITY AS inputs(capture,ordinal)
       LEFT JOIN LATERAL semantic.discovery_book_view_shape(inputs.capture,true) shape ON true
       ORDER BY ordinal`,
      [
        [
          encodeCapture(21, 10),
          encodeCapture(200, 100),
          encodeCapture(201, 100),
          encodeCapture('21', 10),
          encodeCapture(3, 0),
          withLeadingSize(22),
          withLeadingSize(20),
          withLeadingSize('22'),
          withMalformedQuery(22),
        ],
      ],
    );
    const admitted = {
      domain: { kinds: ['schema:Book'], complete: true },
      rank_predicate: { keywords: [tag], wordCount: { unit: '1', gte: 100 } },
    };
    const refused = { domain: null, rank_predicate: null };
    assert.deepEqual(rows, [admitted, admitted, refused, refused, refused, refused, admitted, admitted, refused]);
    await assert.rejects(
      pool.query('SELECT * FROM semantic.discovery_book_view_shape($1,true)', [withMalformedQuery(21)]),
      { code: '22023' },
    );
  } finally {
    await pool.end();
  }
});

async function exerciseMixedCoverage(
  isolation: 'REPEATABLE READ' | 'READ COMMITTED',
  population: 'book' | 'home' | 'shelves' = 'book',
) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const client = await pool.connect();
  const q = (sql: string, ...args: unknown[]) => client.query(sql, args);
  const uid = () => crypto.randomUUID();
  const target = { prefix: 'withdrawal-' + uid() + '-', generation: 2, uuid: 'book-uuid', incarnation: uid() };
  const physicalTarget = target.prefix + 'discovery-g2';
  const namedId = uid(),
    childId = uid(),
    wideId = uid(),
    source = uid(),
    configuration = uid(),
    parent = uid(),
    transaction = uid();
  const observation = '0:' + parent;
  const route = 0,
    home = 0,
    tagged = newId(1),
    withdrawn = newId(route);
  const account = newId(0);
  const erasedTag: string = (await q('SELECT semantic.personal_agent_id($1) AS id', account)).rows[0].id;
  const wideTags = [tagged, erasedTag, ...Array.from({ length: 62 }, (_, i) => newId((i + 2) * 16))];
  const allVersionEightTags = wideTags.map((tag) => tag.slice(0, 14) + '8' + tag.slice(15));
  const cost = (tags: string[], ready: boolean) =>
    discoveryBookWithdrawalCaptureCost({ statement: { property: 'schema:keywords', in: tags } }, ready);
  assert.equal(cost(wideTags, true) + 2, 139);
  assert.equal(cost(wideTags, false) + 2, 331);
  assert.equal(cost(allVersionEightTags, true) + 2, 139);
  assert.equal(cost([...wideTags, tagged], true), cost(wideTags, true));
  const unrelatedTag = newId(1);
  const release = 'sha256:' + uid().replaceAll('-', '').repeat(2),
    root = 'b'.repeat(64),
    registration = uid();
  const shelves = population === 'shelves';
  const define = (label: string, grouped: boolean, pageSize = 2, tags = [tagged]) => {
    const clauses = [
      { type: { in: ['schema:Book'] } },
      { statement: { property: 'schema:keywords', in: tags } },
      { statement: { property: 'schema:wordCount', range: { unit: '1', gte: 100 } } },
    ];
    const capture = {
      representation: 'discovery-v1',
      comparator: 'mixed-public-v1',
      sort: 'relevance',
      size: 2 * pageSize + 1,
      pageSize,
      text: { kind: 'term', value: label },
      query: { match: { search_text: { _name: 't0', operator: 'and', query: label } } },
      filter: { bool: { filter: [{ terms: { kind: ['schema:Book'] } }, { match_all: {} }] } },
      filterDocument: { and: grouped ? [{ and: clauses }] : clauses },
      overflowProperties: ['schema:keywords', 'schema:wordCount'],
    };
    return shelves
      ? JSON.stringify(tree({ ...capture, populationCoverage: 'intrinsic-v2' }, 'value'))
      : encode(capture);
  };
  const consumer = (definition: string) => ({
    physicalTarget,
    readDefinition: definition,
    projectionGeneration: definition,
    incarnation: target.uuid,
    consumerGeneration: configuration,
    catalogue: null,
    meaningDigest: release,
  });
  const clauses = (definition: string) => encode(consumer(definition));
  const shelfInputs = [
    { kind: 'order', order: 'name' },
    { kind: 'property', property: 'schema:keywords' },
    { kind: 'property', property: 'schema:genre' },
  ] as const;
  const coverage = (inputs: Parameters<typeof publicFilterCoverageKeys>[0]) =>
    [...publicFilterCoverageKeys(inputs), '["domain","accounts"]'].sort();
  const keys = coverage(shelves ? shelfInputs : []);
  const shelf = (property: string, tag: string) =>
    JSON.stringify(
      tree(
        {
          representation: 'discovery-v1',
          comparator: 'mixed-public-v1',
          sort: 'name',
          size: 21,
          pageSize: 10,
          text: undefined,
          filter: { bool: { filter: [{ terms: { kind: ['schema:Book'] } }, { match_all: {} }] } },
          filterDocument: { and: [{ type: { in: ['schema:Book'] } }, { statement: { property, in: [tag] } }] },
          overflowProperties: [property],
        },
        'value',
      ),
    );
  const releaseBody = {
    types: { 'schema:Book': { bases: ['schema:CreativeWork'] } },
    properties: {
      'schema:keywords': { datatype: 'wikibase-item', targets: ['skos:Concept'], qualifiers: ['fixture:scalar'] },
      ...(shelves && { 'schema:genre': { datatype: 'wikibase-item', relation: { group: 'classification' } } }),
      'schema:wordCount': { datatype: 'quantity' },
      'fixture:scalar': { datatype: 'quantity' },
    },
  };
  const routeKey = new Uint8Array(32);
  const startPage = async (
    child: string,
    lease: string,
    capture: string,
    generation: string | number,
    epoch: number,
    withdrawn: boolean,
    registrationId = child,
  ) => {
    // The ordinary and shared roles must start the same page from the same
    // retained PIT, with an exact live reference and the native adopted cut.
    const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
    const routeDigest = hash(routeKey);
    const definition = {
      source: { id: source, partition: 0, configuration, epoch },
      readDefinition: child,
      meaning: { digest: release, release: releaseBody },
      capture: decode(capture),
      dependencyKeys: [],
    };
    const registered = encode({ digest: hash(encode(definition)), data: definition });
    const obs = '0:' + lease;
    const queried = {
      consumer: consumer(child),
      snapshot: { kind: 'pit' as const, observation: obs, pit: 'fixture' },
    };
    const covered = encode({ observation: obs });
    const now = Date.now();
    const context = Object.freeze({ deadline: now + 60_000 });
    const ref = uid(),
      pageId = uid();
    await q('SAVEPOINT before_page_handoff');
    await q('UPDATE semantic.public_filter_source SET route_digest=$1 WHERE source_id=$2', routeDigest, source);
    await q('UPDATE search.public_filter_registration SET definition=$1 WHERE id=$2', registered, registrationId);
    await q(
      "UPDATE search.public_filter_pit_claim SET state='retained',consumer_work='previous' WHERE bootstrap=$1",
      lease,
    );
    await q(
      "INSERT INTO search.public_filter_observation(partition_no,observation,registration,queried,covered,expires_at,state) VALUES(0,$1,$2,$3,$4,$5,'open')",
      obs,
      registrationId,
      encode(queried),
      covered,
      context.deadline,
    );
    await q('SAVEPOINT hand_and_start');
    const moved = await q(
      withdrawn ? handoffDiscoveryBookPitForPage : handoffCleanDiscoveryBookPitForPage,
      lease,
      registrationId,
      obs,
      now,
      'previous',
      'adopted',
      encode(queried),
      covered,
      clauses(child),
      child,
      parent,
      generation,
      release,
      capture,
      '[]',
      routeDigest,
      source,
      configuration,
      physicalTarget,
      clauses(child),
      registered,
      target.uuid,
      [...PUBLIC_FILTER_CATALOGUE_TEXT_KEYS],
    );
    assert.equal(moved.rows[0]?.bootstrap, lease);
    const proof: string = moved.rows[0]?.proof;
    assert.equal(typeof proof, 'string');
    await q(
      'INSERT INTO search.public_filter_reference(partition_no,observation,token,expires_at) VALUES(0,$1,$2,$3)',
      obs,
      ref,
      context.deadline,
    );
    assert.equal(
      (await q(singlePageControls.plan.text, 0, obs, pageId, ref, now, context.deadline, null, 0, null, 303, 'fixture'))
        .rows[0]?.id,
      pageId,
    );
    const search = createSearchSourceBindingAdapter();
    const access = {
      requireDeadline: (deadline: number) => assert.ok(deadline > Date.now()),
      classifyUnavailability: () => undefined,
    };
    const request = { kind: 'population' as const, queried, start: null, context };
    const sharedStart = (value = proof) =>
      readHandedOffDiscoveryStart(pool, routeKey, request, search, access, { client, pageId, proof: value });
    const ordinaryStart = () =>
      withPublicFilterRoleClient(context, pool, client, () =>
        withPublicFilterCoverageStart(context, pageId, () =>
          readPublicFilterPopulation(pool, routeKey, request, search, access),
        ),
      );
    const resumeStart = (bootstrap: string, namedOpening = child === namedId) => {
      retainCleanDiscoveryResume(context, {
        pool,
        queried: encode(queried),
        bootstrap,
        ...(namedOpening && { namedOpening: true as const }),
      });
      return ordinaryStart();
    };
    const receipt = JSON.parse(proof);
    assert.equal((await sharedStart(JSON.stringify({ ...receipt, observation }))).status, 'unready');
    assert.equal(
      (
        await sharedStart(
          JSON.stringify({ ...receipt, child_consumer: clauses(child === namedId ? childId : namedId) }),
        )
      ).status,
      'unready',
    );
    await q('SAVEPOINT missing_page_reference');
    await q('DELETE FROM search.public_filter_reference WHERE observation=$1 AND token=$2', obs, ref);
    assert.equal((await sharedStart()).status, 'unready');
    await q('ROLLBACK TO missing_page_reference');
    if (!withdrawn) {
      await q('SAVEPOINT fence_clean_page_start');
      await q('UPDATE semantic.public_filter_privacy_head SET population_fenced=true WHERE partition_no=0');
      assert.equal((await sharedStart()).status, 'unready');
      assert.equal((await resumeStart(lease)).status, 'unready');
      await q('ROLLBACK TO fence_clean_page_start');
    }
    if (child === namedId && !withdrawn) {
      await q('SAVEPOINT missing_named_start_tail');
      assert.equal(
        (
          await q(
            'DELETE FROM search.public_filter_coverage_baseline WHERE (partition_no,registration,bootstrap,source_home)=(0,$1,$2,4095)',
            registrationId,
            parent,
          )
        ).rowCount,
        1,
      );
      assert.equal((await ordinaryStart()).status, 'unready');
      assert.equal((await resumeStart(lease)).status, 'unready');
      await q('ROLLBACK TO missing_named_start_tail');
    }
    // Selecting the smaller statement cannot authorize a different bootstrap or a withdrawal cut.
    assert.equal((await resumeStart(withdrawn ? lease : uid())).status, 'unready');
    assert.equal(
      (await q('SELECT state FROM search.public_filter_coverage_page WHERE id=$1', pageId)).rows[0]?.state,
      'planned',
    );
    await q('SAVEPOINT compare_page_start');
    const original = await ordinaryStart();
    await q('ROLLBACK TO compare_page_start');
    if (!withdrawn) {
      const resumed = await resumeStart(lease);
      assert.equal(resumed.status, 'observed');
      assert.deepEqual({ ...resumed, cost: original.cost }, original);
      await q('ROLLBACK TO compare_page_start');
      if (child === namedId) {
        const generic = await resumeStart(lease, false);
        assert.deepEqual({ ...generic, cost: resumed.cost }, resumed);
        await q('ROLLBACK TO compare_page_start');
      }
    }
    const shared = await sharedStart();
    assert.equal(original.status, 'observed');
    assert.equal(shared.status, 'observed');
    assert.deepEqual({ ...shared, cost: original.cost }, original);
    if (withdrawn) assert.equal(original.cost.inputKeys - shared.cost.inputKeys, 41);
    else assert.equal(receipt.book_withdrawals, null);
    assert.equal(
      (await q('SELECT state FROM search.public_filter_coverage_page WHERE id=$1', pageId)).rows[0]?.state,
      'open',
    );
    const rollback = async () => {
      await q('ROLLBACK TO hand_and_start');
      assert.equal(
        (await q('SELECT state FROM search.public_filter_pit_claim WHERE bootstrap=$1', lease)).rows[0]?.state,
        'retained',
      );
      assert.equal((await q('SELECT 1 FROM semantic.public_filter_population_start WHERE id=$1', pageId)).rowCount, 0);
      await q('ROLLBACK TO before_page_handoff');
    };
    return { definition, obs, queried, context, now, ref, pageId, search, access, request, shared, rollback };
  };
  const read = async (child = childId, ready = false) =>
    (
      await q(
        discoveryBookWithdrawalScope('$1::text', '$2::text', '$3::uuid', '$4::uuid', '$5::text', ready),
        physicalTarget,
        target.uuid,
        child,
        parent,
        clauses(child),
      )
    ).rows;
  const readRetained = async (child: string, receipt: unknown, generation = 3, reuseOwner = false) => {
    const proof = currentDiscoveryBookWithdrawalCoverage(
      '$1',
      '$2',
      '$3',
      '$4',
      '$5',
      '$6',
      '$7',
      reuseOwner ? 'i.owner_epoch' : undefined,
    );
    const statement = reuseOwner
      ? `SELECT proof.* FROM (SELECT epoch AS owner_epoch FROM core.partition
          WHERE partition_no=0 AND write_state='active') i CROSS JOIN LATERAL (${proof}) proof`
      : proof;
    return (
      await q(
        statement,
        physicalTarget,
        target.uuid,
        child,
        parent,
        clauses(child),
        JSON.stringify(receipt),
        generation,
      )
    ).rows;
  };
  try {
    await q(`BEGIN ISOLATION LEVEL ${isolation}`);
    const epoch = (await q('SELECT epoch FROM core.partition WHERE partition_no=0')).rows[0].epoch;
    await q(
      'INSERT INTO semantic.definition_release(route,digest,body,recorded_transaction_id) VALUES(0,$1,$2,$3)',
      release,
      releaseBody,
      transaction,
    );
    const releaseHead = (
      await q('SELECT coalesce(max(head),0)+1 AS head FROM semantic.definition_activation WHERE route=0')
    ).rows[0].head;
    await q(
      'INSERT INTO semantic.definition_activation(route,head,digest,recorded_transaction_id) VALUES(0,$1,$2,$3)',
      releaseHead,
      release,
      transaction,
    );
    await q(
      "INSERT INTO semantic.public_filter_source(partition_no,source_id,configuration,route_digest,owner_epoch,family) VALUES(0,$1,$2,'fixture',$3,'global-subject-v1')",
      source,
      configuration,
      epoch,
    );
    const enrolledOrder = { kind: 'order', order: { key: 'title', direction: 'asc' } };
    const enrolledType = { kind: 'type' };
    const enrolledDependencies = shelves
      ? shelfInputs
      : isolation === 'READ COMMITTED'
        ? [enrolledOrder, enrolledType]
        : [];
    const primaryCapture =
      population === 'home'
        ? encode({
            representation: 'discovery-v1',
            comparator: 'mixed-public-v1',
            sort: 'name',
            size: 41,
            pageSize: 20,
            text: undefined,
            filter: { bool: { filter: [{ terms: { kind: ['schema:Book'] } }, { terms: { kind: ['schema:Book'] } }] } },
            filterDocument: { kind: { in: ['schema:Book'] } },
            overflowProperties: [],
          })
        : define('book', false);
    for (const [id, capture, n] of [
      [namedId, primaryCapture, 'a'],
      [childId, shelves ? shelf('schema:keywords', tagged) : define('sea log', true), 'b'],
      [wideId, shelves ? shelf('schema:genre', unrelatedTag) : define('ocean log', false, 50, wideTags), 'c'],
    ]) {
      const requested =
        shelves && id !== namedId ? [shelfInputs[0], id === childId ? shelfInputs[1] : shelfInputs[2]] : undefined;
      assert.equal(
        (await q('SELECT semantic.discovery_book_view_capture($1) AS ok', capture)).rows[0].ok,
        shelves ? id === namedId : population === 'book' || id !== namedId,
      );
      await q(
        'INSERT INTO semantic.public_filter_read_definition(partition_no,read_definition,source_id,configuration,release_digest,capture_digest,capture,dependency_keys,coverage_keys) VALUES(0,$1,$2,$3,$4,$5,$6,$7,$8)',
        id,
        source,
        configuration,
        release,
        String(n).repeat(64),
        capture,
        JSON.stringify(id === namedId ? enrolledDependencies : (requested ?? [])),
        requested ? coverage(requested) : keys,
      );
    }
    await q(
      "INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,state,kinds,capability) VALUES($1,2,$2,$3,'active',ARRAY['schema:Book'],$4)",
      target.prefix,
      target.uuid,
      target.incarnation,
      { physicalTarget, uuid: target.uuid, incarnation: target.incarnation },
    );
    await q(
      'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES(0,$1,$2)',
      physicalTarget,
      target.uuid,
    );
    await q(
      "INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state,coverage_generation) VALUES(0,$1,$2,$3,'fixture','active',3)",
      registration,
      physicalTarget,
      clauses(namedId),
    );
    for (const child of [childId, wideId])
      await q(
        "INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state) VALUES(0,$1,$2,$3,'fixture','active')",
        child,
        physicalTarget,
        clauses(child),
      );
    const attach = (definition: string, newId: string, consumerRegistration: string, epoch: number, ready = false) =>
      q(
        ready ? captureDiscoveryBookWithdrawalsOnReadyPlacement : captureDiscoveryBookWithdrawals,
        physicalTarget,
        target.uuid,
        definition,
        clauses(definition),
        newId,
        clauses(definition),
        epoch,
        consumerRegistration,
        9999999999999,
        'fixture',
      );
    const cleanAttach = (id: string, workParts?: readonly [string, string]) => {
      const { text, values } = discoveryBookAttachment(
        {
          target: physicalTarget,
          incarnation: target.uuid,
          definition: childId,
          text_keys: [],
          bootstrap: id,
          request_key: 'pit:' + id,
          consumer: clauses(childId),
          snapshot: 'pit',
          epoch,
          registration: childId,
          deadline: workParts ? Date.now() + 30_000 : 9999999999999,
          search_consumer: clauses(childId),
          registered_definition: 'fixture',
        },
        workParts,
      );
      return q(text, ...values);
    };
    const addCompetingRegistration = () =>
      q(
        `INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state)
         VALUES(0,$1,$2,$3,'fixture','active')`,
        uid(),
        physicalTarget,
        clauses(childId),
      );
    const assertNoAttachment = async (id: string) => {
      assert.equal((await q('SELECT FROM semantic.public_filter_bootstrap WHERE bootstrap=$1', id)).rowCount, 0);
      assert.equal((await q('SELECT FROM search.public_filter_pit_claim WHERE bootstrap=$1', id)).rowCount, 0);
    };
    const published = async () =>
      (
        await q(
          'SELECT withdrawal_generation::text,settled_withdrawal FROM search.discovery_book_view WHERE prefix=$1',
          target.prefix,
        )
      ).rows[0];
    await q(
      "INSERT INTO search.public_filter_observation(partition_no,observation,registration,queried,covered,expires_at,state,consumer_bootstrap) VALUES(0,$1,$2,'fixture','fixture',9999999999999,'open',$1)",
      observation,
      registration,
    );
    const settlement = {
      id: 'settlement',
      execution: 'execution',
      bootstrap: observation,
      closed: true,
      frontier: null,
      fence: {
        incarnation: target.uuid,
        allocation: target.incarnation,
        sourceEpoch: epoch,
        writeAlias: physicalTarget + '-write',
      },
    };
    await q(
      "INSERT INTO search.public_filter_execution(partition_no,observation,id,execution,repair_settlement) VALUES(0,$1,'execution','fixture',$2)",
      observation,
      encode(settlement),
    );
    await q(
      "INSERT INTO semantic.public_filter_bootstrap(partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,owner_epoch,source_position,state,account_after,queried,coverage_generation,coverage_after,coverage_root,coverage_sealed) VALUES(0,$1,$2,'fixture',$3,'pit',pg_current_snapshot(),$4,0,'adopted',4096,$5,2,4096,$6,true)",
      parent,
      namedId,
      clauses(namedId),
      epoch,
      observation,
      root,
    );
    await q(
      "INSERT INTO semantic.public_filter_repair_step(partition_no,bootstrap,execution,step,state,complete,verified_binding,verified_root,verified_ordinal,ack_after) VALUES(0,$1,'execution',$2,'fixture',true,$3,$3,1,4096)",
      parent,
      uid(),
      root,
    );
    await q(
      'INSERT INTO search.public_filter_coverage_preparation(partition_no,registration,bootstrap,definition,consumer,generation,after_home,root,population_protocol) VALUES(0,$1,$2,$3,$4,2,4096,$5,1)',
      registration,
      parent,
      namedId,
      clauses(namedId),
      root,
    );
    for (const h of [0, 4095])
      await q(
        'INSERT INTO search.public_filter_coverage_baseline(partition_no,registration,bootstrap,source_home,source_epoch,source_position,creation_position,native_enqueue_revision,receipt,predecessor,root) VALUES(0,$1,$2,$3,$4,0,0,0,$5,$5,$5)',
        registration,
        parent,
        h,
        epoch,
        root,
      );
    await q(
      "INSERT INTO search.public_filter_coverage_home(partition_no,registration,source_home,source_epoch,relevant_position,acknowledged_position,last_change_generation,behind,baseline_bootstrap,acknowledged_baseline,acknowledged_observation,acknowledged_execution,acknowledged_settlement) VALUES(0,$1,0,$2,1,0,3,true,$3,$3,$4,'execution','settlement')",
      registration,
      epoch,
      parent,
      observation,
    );
    if (population !== 'home') {
      await q(
        'INSERT INTO search.discovery_book_view(prefix,generation,index_uuid,incarnation,release_head,release_digest,registration,definition,bootstrap,receiver_receipt) VALUES($1,2,$2,$3,$4,$5,$6,$7,$8,$9)',
        target.prefix,
        target.uuid,
        target.incarnation,
        releaseHead,
        release,
        registration,
        namedId,
        parent,
        root,
      );
    }
    // Use this settled mixed fixture to exercise the two-key selector independently of Search admission.
    const keyedParent = async (
      ids: (string | null)[],
      requestedId = childId,
      consumerGeneration: string = configuration,
    ) =>
      (
        await q(
          keyedAssetCoverage,
          physicalTarget,
          target.uuid,
          requestedId,
          encode({ ...consumer(requestedId), consumerGeneration }),
          ids,
        )
      ).rows;
    if (shelves) assert.deepEqual(await keyedParent([registration, childId]), []);
    await q('SAVEPOINT clean_book_registration');
    await q(
      `UPDATE search.public_filter_coverage_home
       SET behind=false,relevant_position=acknowledged_position WHERE (partition_no,registration,source_home)=(0,$1,0)`,
      registration,
    );
    const readMixedParent = async (bootstrap: string | null, requestedId = population === 'home' ? namedId : childId) =>
      (
        await q(
          'SELECT * FROM semantic.public_filter_mixed_coverage($1,$2,$3,$4,$5)',
          physicalTarget,
          target.uuid,
          requestedId,
          bootstrap,
          clauses(requestedId),
        )
      ).rows;
    const originalParent = await readMixedParent(parent);
    assert.equal(originalParent.length, 1);
    assert.equal(originalParent[0]?.bootstrap, parent);
    assert.equal(originalParent[0]?.registration, registration);
    if (shelves) {
      assert.deepEqual(await keyedParent([registration, childId]), originalParent);
      assert.deepEqual(await keyedParent([registration], namedId), originalParent);
      assert.deepEqual(await keyedParent([null, registration], namedId), originalParent);
      assert.deepEqual(await keyedParent([null, childId, registration]), []);
      assert.deepEqual(await keyedParent([registration, childId], childId, 'other-' + configuration), []);
    }
    assert.deepEqual(await readMixedParent(null), originalParent);
    assert.deepEqual(await readMixedParent(uid()), []);
    const alreadyEnrolled = async () =>
      (await q(mixedReconciliation, physicalTarget, target.uuid, namedId, clauses(namedId))).rowCount === 1;
    assert.equal(await alreadyEnrolled(), true);
    if (shelves) {
      assert.deepEqual(await readMixedParent(null, wideId), originalParent);
      assert.deepEqual(await readMixedParent(parent, wideId), originalParent);
      // A stale pointer must not start a search through unrelated active registrations.
      await q('SAVEPOINT current_shelf_pointer');
      await q('UPDATE search.discovery_book_view SET bootstrap=$2 WHERE prefix=$1', target.prefix, uid());
      assert.deepEqual(await readMixedParent(null), []);
      assert.deepEqual(await readMixedParent(null, wideId), []);
      await q('ROLLBACK TO current_shelf_pointer');

      // A settled original at home zero cannot cover a later property removal.
      // Keep unrelated evidence and a different publication out of that decision.
      await q('SAVEPOINT shelf_reduction');
      const changed = 1797;
      const holder = newId(changed * 16);
      const head = (
        await q(
          'UPDATE semantic.public_filter_privacy_head SET position=position+1 WHERE partition_no=$1 RETURNING owner_epoch,position',
          changed,
        )
      ).rows[0];
      await q(
        `INSERT INTO search.public_filter_coverage_baseline
           (partition_no,registration,bootstrap,source_home,source_epoch,source_position,
            creation_position,native_enqueue_revision,receipt,predecessor,root)
         VALUES (0,$1,$2,$3,$4,$5::bigint-1,0,0,$6,$6,$6)`,
        registration,
        parent,
        changed,
        head.owner_epoch,
        head.position,
        root,
      );
      await q(
        `INSERT INTO search.public_filter_coverage_home
           (partition_no,registration,source_home,source_epoch,baseline_bootstrap,acknowledged_baseline,
            acknowledged_observation,acknowledged_execution,acknowledged_settlement,relevant_position,
            acknowledged_position,last_change_generation,behind)
         VALUES (0,$1,$2,$3,$4,$4,$5,'execution','settlement',$6,$6::bigint-1,3,true)`,
        registration,
        changed,
        head.owner_epoch,
        parent,
        observation,
        head.position,
      );
      const selection = (property: string) =>
        q(
          `INSERT INTO semantic.public_filter_privacy_log
           (partition_no,owner_epoch,position,transaction_id,cause,affected,impacts,recorded_at)
         VALUES ($1,$2,$3,$4,'selection',$5,$6,now())`,
          changed,
          head.owner_epoch,
          head.position,
          transaction,
          JSON.stringify([
            { kind: 'selection', route: changed * 16, subject: holder, slot: uid(), candidate: newId(changed * 16) },
          ]),
          JSON.stringify([
            { kind: 'keys', route: changed * 16, subject: holder, keys: [{ kind: 'property', property }] },
          ]),
        );
      await q('SAVEPOINT shelf_evidence');
      await selection('schema:illustrator');
      assert.equal(await alreadyEnrolled(), true);
      // An unrelated selection leaves the published population current, but
      // its retained projection can no longer attest the original home head.
      const renewal = (execution: string, position = BigInt(head.position) - 1n) =>
        nativeSourceQuery(client, mixedBookRenewal, {
          physical_target: physicalTarget,
          incarnation: target.uuid,
          read_definition: namedId,
          bootstrap: parent,
          consumer: clauses(namedId),
          registration,
          observation,
          execution,
          source_home: changed,
          source_epoch: head.owner_epoch,
          source_position: position.toString(),
        });
      assert.equal((await renewal('execution'))?.renew, false);
      await q(
        `UPDATE search.public_filter_coverage_home SET behind=false,relevant_position=acknowledged_position
         WHERE (partition_no,registration,source_home)=(0,$1,$2)`,
        registration,
        changed,
      );
      assert.equal(await alreadyEnrolled(), true);
      assert.deepEqual(await renewal('execution'), { renew: true, superseded: false });
      assert.equal((await renewal('other'))?.renew, false);
      assert.equal((await renewal('execution', BigInt(head.position)))?.renew, false);
      await q('UPDATE search.discovery_book_view SET bootstrap=$2 WHERE prefix=$1', target.prefix, uid());
      assert.deepEqual(await renewal('execution'), { renew: false, superseded: true });
      await q('ROLLBACK TO shelf_evidence');
      await selection('schema:keywords');
      assert.equal(await alreadyEnrolled(), false);
      assert.deepEqual(await readMixedParent(null), []);
      await q('UPDATE search.discovery_book_view SET bootstrap=$2 WHERE prefix=$1', target.prefix, uid());
      assert.equal(await alreadyEnrolled(), true);
      await q('ROLLBACK TO shelf_reduction');
      await q(
        'UPDATE search.public_filter_coverage_home SET behind=true,relevant_position=1 WHERE (partition_no,registration,source_home)=(0,$1,0)',
        registration,
      );
      assert.deepEqual(await readMixedParent(null, wideId), []);
      assert.deepEqual(await readMixedParent(parent, wideId), []);
      return;
    }
    await q('SAVEPOINT cold_book_reconciliation');
    await q(
      "UPDATE search.public_filter_observation SET consumer_work='fixture' WHERE (partition_no,observation)=(0,$1)",
      observation,
    );
    const setSourceAck = async (after: number) => {
      // The isolated fixture only seeds the selector's persisted ACK frontier.
      await q("SET LOCAL session_replication_role='replica'");
      await q(
        "UPDATE semantic.public_filter_repair_step SET ack_after=$2 WHERE (partition_no,bootstrap,execution)=(0,$1,'execution')",
        parent,
        after,
      );
      await q("SET LOCAL session_replication_role='origin'");
    };
    const pendingOriginal = async (reconcile: boolean) =>
      (await q(mixedPendingOriginal, registration, clauses(namedId), namedId, physicalTarget, target.uuid, reconcile))
        .rows;
    const retainedPartial = [{ bootstrap: parent, complete: false }];
    const changedHome = population === 'home' ? 20 : 11;
    await q('SAVEPOINT pending_account_fanout');
    assert.deepEqual(await pendingOriginal(false), []);
    await q('SELECT semantic.enqueue_account_public_filter($1,1,1)', changedHome);
    assert.deepEqual(
      await pendingOriginal(false),
      [{ bootstrap: parent, complete: true }],
      'a reader must preserve the settled original while the Account change awaits its receiver',
    );
    await q('ROLLBACK TO pending_account_fanout');
    await q('RELEASE pending_account_fanout');
    assert.deepEqual(await pendingOriginal(false), []);
    await q(
      `INSERT INTO search.public_filter_coverage_baseline
       (partition_no,registration,bootstrap,source_home,source_epoch,source_position,
        creation_position,native_enqueue_revision,receipt,predecessor,root)
       VALUES (0,$1,$2,$5,$3,0,0,0,$4,$4,$4)`,
      registration,
      parent,
      epoch,
      root,
      changedHome,
    );
    await q(
      `INSERT INTO search.public_filter_coverage_home
       (partition_no,registration,source_home,source_epoch,baseline_bootstrap,acknowledged_baseline,
        acknowledged_observation,acknowledged_execution,acknowledged_settlement,relevant_position,
        acknowledged_position,native_enqueue_revision,native_revision,last_change_generation,behind)
       VALUES (0,$1,$5,$2,$3,$3,$4,'execution','settlement',0,0,1,1,3,true)`,
      registration,
      epoch,
      parent,
      observation,
      changedHome,
    );
    // The ACK reader limits the ordered keys before fetching full receipts.
    // A settled home zero cannot conceal a later pending home.
    const pendingHomes = async (limit: number) =>
      (await q('SELECT * FROM semantic.public_filter_effective_homes($1,$2,NULL,$3)', registration, parent, limit))
        .rows;
    const currentHomes = async () =>
      (
        await q(
          `SELECT * FROM search.public_filter_coverage_home
        WHERE partition_no=0 AND registration=$1 AND behind ORDER BY source_home`,
          registration,
        )
      ).rows;
    const later = await currentHomes();
    assert.equal(later.length, 1);
    assert.deepEqual(await pendingHomes(1), later);
    await q('SAVEPOINT two_pending_homes');
    await q(
      `UPDATE search.public_filter_coverage_home
      SET behind=true,relevant_position=acknowledged_position+1 WHERE (partition_no,registration,source_home)=(0,$1,0)`,
      registration,
    );
    const both = await currentHomes();
    assert.equal(both.length, 2);
    assert.deepEqual(await pendingHomes(1), both.slice(0, 1));
    assert.deepEqual(await pendingHomes(2), both);
    await q('ROLLBACK TO two_pending_homes');
    await q('RELEASE two_pending_homes');
    if (population === 'home') {
      // A clean home zero can still locate a settled original after a different home advances.
      assert.deepEqual(await readMixedParent(null), originalParent);
      assert.equal(await alreadyEnrolled(), false, 'background Home must enroll a fresh baseline');
      assert.deepEqual(await pendingOriginal(true), []);
      await setSourceAck(changedHome + 1);
      assert.deepEqual(await pendingOriginal(true), retainedPartial, 'keep an unfinished Home repair');
      return;
    }
    assert.equal(await alreadyEnrolled(), true, 'an already published Book keeps its original baseline');
    await setSourceAck(12);
    assert.deepEqual(await pendingOriginal(true), retainedPartial, 'keep an already published partial Book ACK');
    await q('DELETE FROM search.discovery_book_view WHERE prefix=$1', target.prefix);
    assert.deepEqual(await pendingOriginal(false), retainedPartial, 'ordinary readers preserve exact repair custody');
    assert.deepEqual(
      await pendingOriginal(true),
      [],
      'background Book enrollment can progress past a stale partial ACK',
    );
    await setSourceAck(11);
    assert.deepEqual(
      await pendingOriginal(true),
      retainedPartial,
      'a home outside the Source ACK prefix cannot supersede it',
    );
    await setSourceAck(4096);
    assert.equal(
      (
        await q(
          'SELECT bootstrap FROM semantic.public_filter_mixed_coverage($1,$2,$3,NULL,$4)',
          physicalTarget,
          target.uuid,
          namedId,
          clauses(namedId),
        )
      ).rows[0]?.bootstrap,
      parent,
    );
    assert.equal(await alreadyEnrolled(), false, 'an unpublished dirty Book may enroll a new baseline');
    await q(
      'DELETE FROM search.public_filter_coverage_home WHERE partition_no=0 AND registration=$1 AND source_home=11',
      registration,
    );
    assert.equal(await alreadyEnrolled(), true, 'an unpublished clean baseline still proceeds to publication');
    await setSourceAck(12);
    assert.deepEqual(await pendingOriginal(true), retainedPartial, 'keep an unchanged partial Book ACK');
    await q('ROLLBACK TO cold_book_reconciliation');
    await q('RELEASE cold_book_reconciliation');
    const readNamedOriginal = async () =>
      (
        await q(
          'SELECT * FROM semantic.discovery_book_original_settlement($1,$2,$3,$4,$5)',
          physicalTarget,
          target.uuid,
          registration,
          namedId,
          parent,
        )
      ).rows;
    assert.deepEqual(await readNamedOriginal(), originalParent);
    await q('SAVEPOINT named_original_closed');
    await q(
      "UPDATE search.public_filter_observation SET state='closed' WHERE partition_no=0 AND observation=$1",
      observation,
    );
    assert.deepEqual(await readNamedOriginal(), []);
    await q('ROLLBACK TO named_original_closed');
    await q('RELEASE named_original_closed');
    await q('SAVEPOINT named_settlement_missing');
    await q(
      'UPDATE search.public_filter_execution SET repair_settlement=NULL WHERE partition_no=0 AND observation=$1',
      observation,
    );
    assert.deepEqual(await readNamedOriginal(), []);
    await q('ROLLBACK TO named_settlement_missing');
    await q('RELEASE named_settlement_missing');
    await q('SAVEPOINT original_on_ready_copy');
    await q("UPDATE search.discovery_generation SET state='ready' WHERE prefix=$1 AND generation=2", target.prefix);
    assert.deepEqual(await readNamedOriginal(), originalParent);
    await q('ROLLBACK TO original_on_ready_copy');
    await q('RELEASE original_on_ready_copy');
    await q('SAVEPOINT shared_book_request');
    const requestAttempt = uid();
    const visitorCapture = define('shore atlas', true, 1, [unrelatedTag]);
    const requestDeadline = Date.now() + 30_000;
    const {
      rows: [owner],
    } = await q('UPDATE core.partition SET position=position+1 WHERE partition_no=0 RETURNING epoch,position::text');
    const targetArgs = [target.prefix, target.generation, target.uuid, target.incarnation, 'fixture', release];
    const openParent = (capture: string, dependencies: readonly unknown[] = []) =>
      q(readBookRankParentSql, ...targetArgs, capture, JSON.stringify(dependencies), keys, releaseHead);
    const controlParent = (capture: string) =>
      q(
        'SELECT to_jsonb(p)::text AS parent FROM semantic.discovery_book_request_parent($1,$2,$3,$4,$5,$6,$7,$8,$9) p',
        ...targetArgs,
        capture,
        '[]',
        keys,
      );
    const closeParent = (
      proof: { domain: string; predicate: string; parent: string; source_stamp: string | null },
      raw: unknown[] = [],
      dependencies: readonly unknown[] = [],
    ) =>
      q(
        closeBookRankParentSql,
        ...targetArgs,
        proof.domain,
        proof.predicate,
        JSON.stringify(dependencies),
        keys,
        JSON.stringify(raw),
        releaseHead,
        proof.parent,
        proof.source_stamp,
      );
    const replaceSettlement = (value: string) =>
      q(
        "UPDATE search.public_filter_execution SET repair_settlement=$2 WHERE (partition_no,observation,id)=(0,$1,'execution')",
        observation,
        value,
      );
    const {
      rows: [legacyParent],
    } = await openParent(visitorCapture);
    assert.ok(legacyParent);
    const compact = encodeRetainedWindow(settlement);
    assert.equal(JSON.parse(compact)[0], 'value');
    assert.ok(Buffer.byteLength(compact) < Buffer.byteLength(encode(settlement)));
    const {
      rows: [equivalent],
    } = await q(
      'SELECT semantic.public_filter_native_json($1::jsonb)=semantic.public_filter_native_json($2::jsonb) AS equal',
      encode(settlement),
      compact,
    );
    assert.equal(equivalent?.equal, true);
    assert.equal((await replaceSettlement(compact)).rowCount, 1);
    assert.deepEqual((await openParent(visitorCapture)).rows, [legacyParent]);
    assert.deepEqual((await closeParent(legacyParent)).rows, [{ covered: true, examined: 0, read_only: false }]);
    await q('SAVEPOINT book_parent_command_advance');
    assert.equal(typeof legacyParent.source_stamp, 'string');
    await q('UPDATE core.partition SET position=position+1 WHERE partition_no=0');
    assert.deepEqual((await closeParent(legacyParent)).rows, [{ covered: true, examined: 0, read_only: false }]);
    assert.deepEqual((await closeParent({ ...legacyParent, source_stamp: null })).rows, []);
    assert.deepEqual(
      (
        await closeParent({
          ...legacyParent,
          parent: JSON.stringify({ ...JSON.parse(legacyParent.parent), job: uid() }),
        })
      ).rows,
      [],
    );
    await q(
      'UPDATE semantic.public_filter_privacy_head SET enrollment_generation=enrollment_generation+1 WHERE partition_no=0',
    );
    assert.deepEqual((await closeParent(legacyParent)).rows, []);
    await q('ROLLBACK TO book_parent_command_advance');
    await q('RELEASE book_parent_command_advance');
    assert.equal(
      (
        await replaceSettlement(
          encodeRetainedWindow({ ...settlement, fence: { ...settlement.fence, incarnation: uid() } }),
        )
      ).rowCount,
      1,
    );
    assert.deepEqual((await openParent(visitorCapture)).rows, []);
    assert.deepEqual((await closeParent(legacyParent)).rows, []);
    assert.equal((await replaceSettlement(compact)).rowCount, 1);
    for (const capture of [visitorCapture, define('another shore title', true, 1, [unrelatedTag])]) {
      const {
        rows: [opened],
      } = await openParent(capture);
      assert.ok(opened);
      assert.deepEqual((await controlParent(capture)).rows, [{ parent: opened.parent }]);
      assert.deepEqual((await closeParent(opened)).rows, [{ covered: true, examined: 0, read_only: false }]);
      if (enrolledDependencies.length) {
        const reordered = [enrolledType, enrolledOrder, enrolledType];
        assert.deepEqual((await openParent(capture, reordered)).rows, [opened]);
        assert.deepEqual((await closeParent(opened, [], reordered)).rows, [
          { covered: true, examined: 0, read_only: false },
        ]);
        const incomplete = [{ kind: 'order', order: { key: 'title' } }];
        assert.deepEqual((await openParent(capture, incomplete)).rows, []);
        assert.deepEqual((await closeParent(opened, [], incomplete)).rows, []);
      }
      assert.deepEqual((await closeParent({ ...opened, domain: '{}' })).rows, []);
      assert.deepEqual((await closeParent(opened, [{ id: newId(0), route: 0 }])).rows, [
        { covered: false, examined: 1, read_only: false },
      ]);
      await q('SAVEPOINT unrelated_population_fence');
      assert.equal(
        (await q('UPDATE semantic.public_filter_privacy_head SET population_fenced=true WHERE partition_no=4095'))
          .rowCount,
        1,
      );
      assert.deepEqual((await controlParent(capture)).rows, []);
      assert.deepEqual((await closeParent(opened)).rows, []);
      await q('ROLLBACK TO unrelated_population_fence');
      await q('RELEASE unrelated_population_fence');
    }
    const attachVisitor = (attempt: string, route = 'fixture', dependencies: unknown[] = []) =>
      q(
        'SELECT * FROM semantic.attach_discovery_book_request($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        target.prefix,
        target.generation,
        target.uuid,
        target.incarnation,
        route,
        release,
        visitorCapture,
        JSON.stringify(dependencies),
        keys,
        attempt,
        requestDeadline,
      );
    const refusedAttempt = uid();
    assert.equal((await attachVisitor(refusedAttempt, 'other-source')).rowCount, 0);
    assert.equal(
      (await attachVisitor(refusedAttempt, 'fixture', [{ kind: 'field', field: 'not-enrolled' }])).rowCount,
      0,
    );
    assert.equal(
      (await q('SELECT 1 FROM semantic.public_filter_bootstrap WHERE partition_no=0 AND bootstrap=$1', refusedAttempt))
        .rowCount,
      0,
    );
    const {
      rows: [shared],
    } = await attachVisitor(requestAttempt);
    assert.deepEqual(shared, {
      bootstrap: requestAttempt,
      read_definition: namedId,
      consumer: clauses(namedId),
      snapshot_kind: 'pit',
      owner_epoch: owner.epoch,
      state: 'begun',
      queried: null,
      coverage_publication: parent,
      coverage_generation: '3',
      withdrawal_digest: null,
      book_request_capture: visitorCapture,
      registration,
      registered_definition: 'fixture',
      source_id: source,
      configuration,
      release_digest: release,
      capture: define('book', false),
      dependency_keys: enrolledDependencies,
    });
    assert.equal(
      (
        await q(
          'SELECT source_position::text FROM semantic.public_filter_bootstrap WHERE partition_no=0 AND bootstrap=$1',
          requestAttempt,
        )
      ).rows[0]?.source_position,
      owner.position,
    );
    assert.equal(
      (
        await q(
          'SELECT 1 FROM semantic.public_filter_read_definition WHERE partition_no=0 AND capture=$1',
          visitorCapture,
        )
      ).rowCount,
      0,
    );
    await q('SAVEPOINT before_visitor_pending_copy');
    const expectedPredicate = { keywords: [unrelatedTag], wordCount: { unit: '1', gte: 100 } };
    assert.deepEqual(
      (
        await q(
          'SELECT book_rank_predicate FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap)=(0,$1)',
          requestAttempt,
        )
      ).rows,
      [{ book_rank_predicate: expectedPredicate }],
    );
    await q('SAVEPOINT visitor_proof');
    await assert.rejects(
      q(
        "UPDATE semantic.public_filter_bootstrap SET book_rank_predicate='{}' WHERE partition_no=0 AND bootstrap=$1",
        requestAttempt,
      ),
      { code: '23514' },
    );
    await q('ROLLBACK TO visitor_proof');
    assert.deepEqual(
      (
        await q(
          `UPDATE semantic.public_filter_bootstrap SET state='aborted' WHERE partition_no=0 AND bootstrap=$1
           RETURNING book_rank_predicate,book_request_capture`,
          requestAttempt,
        )
      ).rows,
      [{ book_rank_predicate: null, book_request_capture: null }],
    );
    await q('ROLLBACK TO visitor_proof');
    const alternateAttempt = uid();
    const alternateCapture = define('shore atlas', true, 1, [tagged]);
    assert.equal(
      (
        await q(
          'SELECT * FROM semantic.attach_discovery_book_request($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
          ...targetArgs,
          alternateCapture,
          '[]',
          keys,
          alternateAttempt,
          requestDeadline,
        )
      ).rowCount,
      1,
    );
    await q(
      `INSERT INTO search.discovery_copy
        (route,source_id,prefix,generation,kind,position,revision,deleted,settled,book_rank_filter,book_rank_previous_filter)
       VALUES (0,$1,$2,$3,'schema:Book',1,1,false,false,$4,$5)`,
      newId(0),
      target.prefix,
      target.generation,
      { keywords: [unrelatedTag], wordCount: [150, 150] },
      { keywords: [] },
    );
    assert.equal(
      (
        await q(
          'SELECT search.discovery_book_rank_registered_cut($1,$2,$3) AS cut',
          physicalTarget,
          target.uuid,
          clauses(namedId),
        )
      ).rows[0]?.cut.scope,
      true,
    );
    const openShared = (demand?: (number | string)[]) =>
      q(
        'SELECT * FROM search.open_ranked_book_pit_claim($1,$2,$3,$4,$5,$6,$7,true,$8)',
        registration,
        requestAttempt,
        clauses(namedId),
        Date.now(),
        clauses(namedId),
        target.uuid,
        'opening-shared',
        demand ? JSON.stringify(demand) : null,
      );
    const rankCut = async (capture: string, locator: string) =>
      (
        await q(
          'SELECT search.discovery_book_rank_registered_cut($1,$2,$3,$4,NULL,$5) AS cut',
          physicalTarget,
          target.uuid,
          clauses(namedId),
          capture,
          locator,
        )
      ).rows[0]?.cut;
    // The same parent has concurrent visitors whose predicates disagree on
    // this pending intent. A misplaced locator cannot substitute its predicate.
    await q(
      `INSERT INTO search.discovery_copy
        (route,source_id,prefix,generation,kind,position,revision,deleted,settled,book_rank_filter,book_rank_previous_filter)
       SELECT 0,id,$2,$3,'schema:Book',1,1,false,false,$4,$5 FROM unnest($1::uuid[]) AS more(id)`,
      Array.from({ length: 32 }, () => newId(0)),
      target.prefix,
      target.generation,
      { keywords: [unrelatedTag], wordCount: [150, 150] },
      { keywords: [] },
    );
    assert.equal((await rankCut(alternateCapture, alternateAttempt)).scope, true);
    assert.equal(await rankCut(visitorCapture, alternateAttempt), null);
    assert.equal(await rankCut(visitorCapture, requestAttempt), null);
    assert.deepEqual((await openShared()).rows, [{ consumer: null, cut: null }]);
    await q('ROLLBACK TO before_visitor_pending_copy');
    await q(
      `INSERT INTO search.discovery_copy
        (route,source_id,prefix,generation,kind,position,revision,deleted,settled,book_rank_filter,book_rank_previous_filter)
       VALUES (0,$1,$2,$3,'schema:Book',1,1,false,false,$4,$5)`,
      newId(0),
      target.prefix,
      target.generation,
      { keywords: [tagged], wordCount: [150, 150] },
      { keywords: [] },
    );
    await q('SAVEPOINT before_named_claim');
    const opened = (await openShared()).rows[0];
    assert.equal(opened?.consumer, clauses(namedId));
    assert.equal(opened.cut.scope, true);
    assert.deepEqual(await rankCut(visitorCapture, requestAttempt), opened.cut);
    // The ordinary four-entry history cannot certify a long disjoint run.
    // The new proof must preserve earlier matching candidates even after they
    // fall out of that history, including a previous matching image.
    await q('SAVEPOINT long_book_interval');
    const recordRank = (previous: object, planned: object, count = 1) =>
      q(
        'SELECT search.record_discovery_book_rank($1,0,$2,$3) FROM generate_series(1,$4::integer)',
        physicalTarget,
        previous,
        planned,
        count,
      );
    const facets = { keywords: [unrelatedTag], wordCount: [150, 150] };
    const short = { ...facets, terms: [1, 1] };
    const long = { ...facets, terms: [3, 1] };
    const digest = createHash('sha256').update(visitorCapture).digest('hex');
    const shore = createHash('sha256').update('shore').digest().readUInt16BE(0) >>> 4;
    const withDemand = (cut: typeof opened.cut, slot?: number) => ({
      ...cut,
      demand: slot === undefined ? [2, 0, digest] : [2, 0, digest, slot],
    });
    // Run the same continuity cases when count alone can exclude and
    // when every candidate has enough terms and only a slot can exclude.
    for (const { miss, hit, unknownImage, slot } of [
      { miss: short, hit: long, unknownImage: { keywords: [unrelatedTag] }, slot: undefined },
      {
        miss: { ...facets, terms: [2, 1], termSlots: [shore ^ 4095, shore ^ 4094, shore ^ 4093] },
        hit: { ...facets, terms: [2, 1], termSlots: [shore, 7, 13] },
        unknownImage: { ...facets, terms: [2, 1] },
        slot: shore,
      },
    ]) {
      await recordRank(miss, miss);
      const intervalStart = withDemand(await rankCut(visitorCapture, requestAttempt), slot);
      const proveInterval = async (capture = visitorCapture) => {
        const intervalEnd = withDemand(await rankCut(visitorCapture, requestAttempt), slot);
        const { rows } = await q(
          `SELECT ${bookRankTermRunSql('$1', '$2', '$3::jsonb', '$4::jsonb')} AS accepted,
          search.discovery_book_pit_open_excludes($1,$5,$3::jsonb,$4::jsonb,$2,$6) AS named`,
          physicalTarget,
          capture,
          intervalStart,
          intervalEnd,
          clauses(namedId),
          requestAttempt,
        );
        assert.equal(rows[0].named, rows[0].accepted);
        return rows[0].accepted;
      };
      for (const change of [
        'none',
        'winner',
        'withdrawn',
        'unknown',
        'unknownPrior',
        'gap',
        'lost',
        'empty',
        'stale',
      ] as const) {
        await q('SAVEPOINT competing_image');
        if (change === 'winner') await recordRank(miss, hit);
        if (change === 'withdrawn') await recordRank(hit, miss);
        if (change === 'unknown') await recordRank(miss, unknownImage);
        if (change === 'unknownPrior') await recordRank(unknownImage, miss);
        if (change === 'gap' || change === 'lost')
          await q('SELECT search.advance_discovery_book_rank($1,0,$2)', physicalTarget, change === 'lost');
        await recordRank(miss, miss, 12);
        if (change === 'empty' || change === 'stale')
          await q(
            `UPDATE search.public_filter_repair_authority SET book_rank_term_frontier=
            CASE WHEN $2 THEN '{}'::bigint[] ELSE ARRAY[book_rank_tip-1]||book_rank_term_frontier[2:7] END
            WHERE (physical_target,lane)=($1,0)`,
            physicalTarget,
            change === 'empty',
          );
        assert.equal(await proveInterval(), change === 'none', change);
        assert.equal(await proveInterval(define('other visitor', true)), false);
        await q('ROLLBACK TO competing_image');
        await q('RELEASE competing_image');
      }
    }
    await q('ROLLBACK TO long_book_interval');
    await q('RELEASE long_book_interval');
    await q('SAVEPOINT changed_meaning');
    const replacement = 'sha256:' + uid().replaceAll('-', '').repeat(2);
    await q(
      'INSERT INTO semantic.definition_release(route,digest,body,recorded_transaction_id) VALUES(0,$1,$2,$3)',
      replacement,
      releaseBody,
      transaction,
    );
    await q(
      'INSERT INTO semantic.definition_activation(route,head,digest,recorded_transaction_id) VALUES(0,$1,$2,$3)',
      releaseHead + 1,
      replacement,
      transaction,
    );
    assert.deepEqual((await openParent(visitorCapture)).rows, []);
    assert.deepEqual((await closeParent(legacyParent)).rows, []);
    await q('ROLLBACK TO changed_meaning');
    await q('RELEASE changed_meaning');
    if (isolation === 'READ COMMITTED') {
      const requestedObservation = '0:' + requestAttempt;
      const reference = uid();
      const pit = 'direct-named-pit';
      const queried = encode({
        consumer: consumer(namedId),
        snapshot: { kind: 'pit', observation: requestedObservation, pit },
      });
      const {
        rows: [authority],
      } = await q(
        `SELECT d.capture,d.dependency_keys,r.definition AS registered_definition
         FROM semantic.public_filter_read_definition d
         JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(d.partition_no,$2)
         WHERE (d.partition_no,d.read_definition)=(0,$1)`,
        namedId,
        registration,
      );
      const adoption = {
        ...authority,
        work: 'adopted-work',
        source_consumer: clauses(namedId),
        read_definition: namedId,
        publication: parent,
        generation: '3',
        release_digest: release,
        route_digest: 'fixture',
        source_id: source,
        configuration,
      };
      const item = {
        registration,
        bootstrap: requestAttempt,
        observation: requestedObservation,
        consumer: clauses(namedId),
        queried,
        covered: 'fixture',
        expires: requestDeadline,
        hash: createHash('sha256').update(pit).digest('hex'),
        pit,
        previous_work: 'opening-shared',
        book_rank_copy_cut: opened.cut,
        require_book_rank: true,
        reference_token: reference,
        reference_deadline: requestDeadline,
        request_capture: visitorCapture,
        adoption,
      };
      const retain = (request: typeof item & { allow_rank_history?: boolean }) =>
        q(
          'SELECT * FROM search.retain_serving_filter_pits($1,$2,$3)',
          physicalTarget,
          target.uuid,
          JSON.stringify([request]),
        );
      const state = async () =>
        (
          await q(
            `SELECT c.state AS claim,c.consumer_work AS claim_work,b.state AS source,b.queried AS source_observation,
            o.consumer_bootstrap,o.consumer_work,p.locator,f.token
           FROM search.public_filter_pit_claim c JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
           LEFT JOIN search.public_filter_observation o
             ON (o.partition_no,o.observation)=(c.partition_no,'0:'||c.bootstrap::text)
           LEFT JOIN search.public_filter_pit p ON (p.partition_no,p.observation)=(o.partition_no,o.observation)
           LEFT JOIN search.public_filter_reference f ON (f.partition_no,f.observation)=(o.partition_no,o.observation)
           WHERE (c.partition_no,c.bootstrap)=(0,$1)`,
            requestAttempt,
          )
        ).rows[0];
      const opening = {
        claim: 'opening',
        claim_work: 'opening-shared',
        source: 'begun',
        source_observation: null,
        consumer_bootstrap: null,
        consumer_work: null,
        locator: null,
        token: null,
      };
      await q('SAVEPOINT before_direct_adoption');
      assert.deepEqual((await retain({ ...item, previous_work: 'different' })).rows, []);
      assert.deepEqual((await retain({ ...item, request_capture: define('a different visitor', true) })).rows, []);
      // A caller cannot strengthen the original claim while handing over the PIT,
      // even with an exact digest of the visitor's canonical capture.
      const demand = [2, 0, createHash('sha256').update(visitorCapture).digest('hex')];
      assert.deepEqual((await retain({ ...item, book_rank_copy_cut: { ...opened.cut, demand } })).rows, []);
      assert.deepEqual((await retain({ ...item, adoption: { ...adoption, publication: uid() } })).rows, []);
      assert.deepEqual(await state(), opening);
      const laneRevision = async () =>
        (
          await q(
            'SELECT coalesce(sum(revision),0)::int AS revision FROM search.retained_copy_lane WHERE physical_target=$1',
            physicalTarget,
          )
        ).rows[0].revision;
      const before = await laneRevision();
      assert.deepEqual((await retain(item)).rows, [
        { id: requestedObservation, reference_token: reference, rank_scoped: true, rank_history_used: false },
      ]);
      assert.equal(await laneRevision(), before + 1);
      assert.deepEqual(await state(), {
        claim: 'handed',
        claim_work: null,
        source: 'adopted',
        source_observation: requestedObservation,
        consumer_bootstrap: requestedObservation,
        consumer_work: adoption.work,
        locator: pit,
        token: reference,
      });
      assert.deepEqual((await retain(item)).rows, []);
      await q('ROLLBACK TO before_direct_adoption');
      assert.deepEqual(await state(), opening);
      assert.equal(await laneRevision(), before);
      // Bind the demand on the original claim. Only funded retention can
      // cross the interval, even when the exact same PIT remains available.
      await q('ROLLBACK TO before_named_claim');
      await recordRank(short, short);
      const qualified = (await openShared(demand)).rows[0];
      assert.deepEqual(qualified.cut.demand, demand);
      await recordRank(short, short, 12);
      const moved = { ...item, book_rank_copy_cut: qualified.cut, allow_rank_history: true };
      assert.deepEqual((await retain({ ...moved, allow_rank_history: false })).rows, []);
      assert.deepEqual(await state(), opening);
      assert.deepEqual((await retain(moved)).rows, [
        { id: requestedObservation, reference_token: reference, rank_scoped: true, rank_history_used: true },
      ]);
      assert.equal((await state()).claim, 'handed');
      assert.equal(await laneRevision(), before + 1);
      return;
    }
    const page = await startPage(namedId, requestAttempt, define('book', false), 3, epoch, false, registration);
    await q(
      'UPDATE search.public_filter_observation SET book_rank_copy_cut=$2 WHERE observation=$1',
      page.obs,
      opened.cut,
    );
    const execution = uid();
    const payload = encode({ id: execution, start: page.shared.start, ownRows: [] });
    assert.equal(
      (
        await q(
          singlePageControls.reserve.text,
          0,
          page.pageId,
          page.obs,
          page.ref,
          page.now,
          execution,
          null,
          0,
          3,
          payload,
          'fixture',
          'adopted',
          'reserved',
          page.obs,
          1,
          3,
          true,
        )
      ).rows[0]?.id,
      page.pageId,
    );
    const finish = (
      consumed: number,
      exhausted = false,
      prefix = target.prefix,
      statement = exhausted ? sealExhaustedBookFirstWindow : completeStableBookFirstWindow,
      history = false,
    ) =>
      q(
        statement.text,
        0,
        page.pageId,
        execution,
        payload,
        encode({ raw: [], parent: null, consumed: 0, rounds: 1, charged: 0, exhausted: true }),
        3,
        'fixture',
        0,
        registration,
        page.obs,
        'reserved',
        exhausted ? null : 'completed',
        page.now,
        page.context.deadline,
        consumed,
        prefix,
        target.generation,
        target.uuid,
        target.incarnation,
        release,
        encode(page.queried),
        physicalTarget,
        true,
        ...(statement === completeStableRetainedBookFirstWindow || statement === sealExhaustedBookFirstWindow
          ? [history]
          : []),
      );
    const state = async () =>
      (
        await q(
          'SELECT state,pending,charged,revision FROM search.public_filter_coverage_page WHERE id=$1',
          page.pageId,
        )
      ).rows[0];
    const reservedFirstWindow = await state();
    await q('SAVEPOINT book_continuation_completion');
    const window = encode({ raw: [], parent: null, consumed: 0, rounds: 1, charged: 0, exhausted: true });
    const completeContinuation = (previous: string, child = execution, observation = page.obs) =>
      q(
        completeBookContinuationWindow.text,
        0,
        page.pageId,
        child,
        payload,
        window,
        3,
        'fixture',
        0,
        observation,
        previous,
        'completed',
        page.obs,
      );
    const completionState = async () =>
      (
        await q(
          `SELECT p.pending,p.tail,p.charged,o.consumer_work,e.page_status,e.consumer_window
         FROM search.public_filter_coverage_page p
         JOIN search.public_filter_observation o USING(partition_no,observation)
         JOIN search.public_filter_execution e USING(partition_no,observation)
         WHERE p.id=$1 AND e.id=$2`,
          page.pageId,
          execution,
        )
      ).rows[0];
    assert.equal((await completeContinuation('reserved', uid())).rowCount, 0);
    assert.equal((await completeContinuation('reserved', execution, `0:${uid()}`)).rowCount, 0);
    assert.deepEqual(await state(), reservedFirstWindow);
    assert.deepEqual((await completeContinuation('stale')).rows, [
      { id: page.pageId, saved: false, owner_busy: false },
    ]);
    const completed = { pending: null, tail: execution, charged: 0, page_status: 'complete', consumer_window: window };
    assert.deepEqual(await completionState(), { ...completed, consumer_work: 'reserved' });
    assert.equal((await completeContinuation('reserved')).rowCount, 0);
    assert.deepEqual(await completionState(), { ...completed, consumer_work: 'reserved' });
    await q('ROLLBACK TO book_continuation_completion');
    assert.deepEqual((await completeContinuation('reserved')).rows, [
      { id: page.pageId, saved: true, owner_busy: false },
    ]);
    assert.deepEqual(await completionState(), { ...completed, consumer_work: 'completed' });
    const sealNamedTail = () =>
      q(
        singlePageControls.sealStableBook.text,
        0,
        page.pageId,
        execution,
        page.context.deadline,
        'fixture',
        0,
        target.prefix,
        target.generation,
        target.uuid,
        target.incarnation,
        release,
        page.obs,
        encode(page.queried),
        physicalTarget,
        true,
      );
    const completedFirstWindow = await state();
    await q('SAVEPOINT mismatched_tail_parent');
    await q('UPDATE search.discovery_book_view SET bootstrap=$2 WHERE prefix=$1', target.prefix, uid());
    assert.equal((await sealNamedTail()).rowCount, 0);
    assert.deepEqual(await state(), completedFirstWindow);
    await q('ROLLBACK TO mismatched_tail_parent');
    const tail = (await sealNamedTail()).rows[0];
    assert.equal(tail?.book_bound, true);
    assert.equal(tail?.rank_seal_execution, execution);
    await q('ROLLBACK TO book_continuation_completion');
    await q('RELEASE book_continuation_completion');
    for (const column of ['registration', 'definition', 'bootstrap']) {
      await q('SAVEPOINT mismatched_first_parent');
      await q(`UPDATE search.discovery_book_view SET ${column}=$2 WHERE prefix=$1`, target.prefix, uid());
      assert.equal((await finish(0)).rowCount, 0);
      assert.equal((await finish(0, true)).rowCount, 0);
      assert.deepEqual(await state(), reservedFirstWindow);
      await q('ROLLBACK TO mismatched_first_parent');
      await q('RELEASE mismatched_first_parent');
    }
    // The supplied publication prefix and physical target can identify two different live views.
    await q('SAVEPOINT alternate_book_prefix');
    const alternatePrefix = target.prefix + 'other-';
    await q(
      `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,state,kinds,capability)
       SELECT $2,generation,index_uuid,incarnation,state,kinds,capability
       FROM search.discovery_generation WHERE prefix=$1 AND generation=$3`,
      target.prefix,
      alternatePrefix,
      target.generation,
    );
    await q(
      `INSERT INTO search.discovery_book_view(prefix,generation,index_uuid,incarnation,release_head,
         release_digest,registration,definition,bootstrap,receiver_receipt)
       SELECT $2,generation,index_uuid,incarnation,release_head,release_digest,registration,definition,$3,receiver_receipt
       FROM search.discovery_book_view WHERE prefix=$1`,
      target.prefix,
      alternatePrefix,
      uid(),
    );
    assert.equal((await finish(0, false, alternatePrefix)).rows[0]?.saved, true);
    await q('ROLLBACK TO alternate_book_prefix');
    await q('RELEASE alternate_book_prefix');
    assert.deepEqual(await state(), reservedFirstWindow);

    assert.equal((await finish(1)).rowCount, 0);
    await q('SAVEPOINT moved_pending_rank');
    await q(
      `UPDATE search.public_filter_observation SET book_rank_copy_cut=jsonb_set(book_rank_copy_cut,'{lanes,0}','"999"')
      WHERE observation=$1`,
      page.obs,
    );
    assert.equal((await finish(0)).rowCount, 0);
    assert.deepEqual(await state(), reservedFirstWindow);
    await q('ROLLBACK TO moved_pending_rank');
    const finishRetained = (history = true) =>
      finish(0, false, target.prefix, completeStableRetainedBookFirstWindow, history);
    await q('SAVEPOINT retained_observation_owned');
    await q(
      'UPDATE search.public_filter_observation SET stock_rank_execution=$2 WHERE observation=$1',
      page.obs,
      uid(),
    );
    assert.equal((await finishRetained()).rows[0]?.stock_rank_lock_lost, true);
    assert.deepEqual(await state(), reservedFirstWindow);
    await q('ROLLBACK TO retained_observation_owned');
    const assertPaidOpenWindow = async () => {
      assert.deepEqual(await state(), {
        state: 'open',
        pending: null,
        charged: 0,
        revision: (BigInt(reservedFirstWindow.revision) + 1n).toString(),
      });
      assert.deepEqual(await completionState(), {
        pending: null,
        tail: execution,
        charged: 0,
        consumer_work: 'completed',
        page_status: 'complete',
        consumer_window: window,
      });
      assert.equal(
        (await q('SELECT FROM search.public_filter_pit_claim WHERE bootstrap=$1', page.obs.slice(2))).rowCount,
        0,
      );
    };
    // The exhausted branch must prove the same interval before touching the
    // dispatched window. A miss must leave the ordinary resolver its original.
    const tryExhausted = async (eligible: boolean, funded: boolean, cut: unknown) => {
      await q('SAVEPOINT exhausted_interval');
      const trial = await finish(0, true, target.prefix, sealExhaustedBookFirstWindow, funded);
      if (eligible) {
        assert.equal(trial.rowCount, 1);
        assert.ok(trial.rows[0]?.observation_xmin);
        assert.deepEqual(trial.rows[0]?.rank_seal_cut, cut);
        assert.equal(trial.rows[0]?.rank_seal_execution, execution);
        assert.equal((await state()).state, 'sealed');
      } else {
        assert.equal(trial.rowCount, 0);
        assert.deepEqual(await state(), reservedFirstWindow);
      }
      await q('ROLLBACK TO exhausted_interval');
      await q('RELEASE exhausted_interval');
    };
    // The visitor uses unrelatedTag, unlike its retained registration. Qualify
    // a moved lane only from the complete interval on this visitor's capture.
    for (const scenario of ['disjoint', 'candidate', 'overrun', 'unfunded']) {
      await q('SAVEPOINT moved_window_interval');
      for (let step = 0; step < (scenario === 'overrun' ? 5 : 3); step++) {
        const keyword = scenario === 'candidate' && step === 1 ? unrelatedTag : tagged;
        await q(`SELECT search.record_discovery_book_rank($1,0,'{"keywords":[]}', $2::jsonb)`, physicalTarget, {
          keywords: [keyword],
          wordCount: [150, 150],
        });
      }
      await tryExhausted(scenario === 'disjoint', scenario !== 'unfunded', opened.cut);
      const completed = (await finishRetained(scenario !== 'unfunded')).rows[0];
      assert.equal(completed.saved, true);
      assert.equal(completed.rank_seal_execution, execution);
      assert.deepEqual(completed.rank_seal_cut, opened.cut);
      assert.equal(completed.book_window_unsealed, scenario !== 'disjoint');
      assert.equal(completed.book_rank_moved, scenario !== 'disjoint');
      if (scenario === 'disjoint') {
        assert.equal((await state()).state, 'sealed');
        assert.equal((await completionState()).consumer_window, window);
      } else await assertPaidOpenWindow();
      await q('ROLLBACK TO moved_window_interval');
      await q('RELEASE moved_window_interval');
    }
    // A paid complete First may seal past the four detailed transitions.
    // Any intervening possible winner, or missing funding, leaves it unsealed.
    for (const scenario of ['shortage', 'entrant', 'unfunded']) {
      await q('SAVEPOINT moved_term_interval');
      await recordRank(short, short);
      const original = withDemand(await rankCut(visitorCapture, requestAttempt));
      await q(
        'UPDATE search.public_filter_observation SET book_rank_copy_cut=$2 WHERE observation=$1',
        page.obs,
        original,
      );
      if (scenario === 'entrant') await recordRank(short, long);
      await recordRank(short, short, 12);
      await tryExhausted(scenario === 'shortage', scenario !== 'unfunded', original);
      const completed = (await finishRetained(scenario !== 'unfunded')).rows[0];
      assert.equal(completed.saved, true);
      assert.equal(completed.rank_seal_execution, execution);
      assert.deepEqual(completed.rank_seal_cut, original);
      assert.equal(completed.book_window_unsealed, scenario !== 'shortage');
      assert.equal(completed.book_rank_moved, scenario !== 'shortage');
      if (scenario === 'shortage') {
        assert.equal((await state()).state, 'sealed');
        assert.equal((await completionState()).consumer_window, window);
      } else await assertPaidOpenWindow();
      await q('ROLLBACK TO moved_term_interval');
      await q('RELEASE moved_term_interval');
    }
    await q('SAVEPOINT forward_rank_change');
    await q('SELECT search.advance_discovery_book_rank($1,0,false)', physicalTarget);
    const advanced = (await finishRetained()).rows[0];
    assert.equal(advanced?.saved, true);
    assert.equal(advanced?.book_window_unsealed, true);
    assert.equal(advanced?.book_rank_moved, true);
    await assertPaidOpenWindow();
    await q('ROLLBACK TO forward_rank_change');
    await q('SAVEPOINT unproved_rank_change');
    await q(
      `UPDATE search.public_filter_observation SET book_rank_copy_cut=jsonb_set(book_rank_copy_cut,'{lanes,0}','"999"')
      WHERE observation=$1`,
      page.obs,
    );
    const unproved = (await finishRetained()).rows[0];
    assert.equal(unproved?.saved, true);
    assert.equal(unproved?.book_window_unsealed, true);
    assert.equal(unproved?.book_rank_moved, false);
    await assertPaidOpenWindow();
    await q('ROLLBACK TO unproved_rank_change');
    await q('SAVEPOINT before_fused_window');
    const sealed = (await finishRetained()).rows[0];
    assert.equal(sealed?.stock_rank_lock_lost, false);
    assert.equal(sealed?.saved, true);
    assert.equal(sealed.rank_seal_execution, execution);
    assert.deepEqual(await state(), {
      state: 'sealed',
      pending: null,
      charged: 0,
      revision: (BigInt(reservedFirstWindow.revision) + 1n).toString(),
    });
    assert.equal((await finish(0)).rowCount, 0);
    let checkedPendingKeys = false;
    const countedFinalSearch: typeof page.search = {
      ...page.search,
      encodedStateByteLength(value) {
        if (Array.isArray(value) && value.length === 1 && Array.isArray(value[0]?.pending_keys)) {
          const row = value[0];
          assert.deepEqual(row.coverage_keys, keys);
          assert.deepEqual(row.pending_keys, keys);
          checkedPendingKeys = true;
        }
        return page.search.encodedStateByteLength(value);
      },
    };
    const finishSealedPage = (start = page.shared.start, seal = sealed) =>
      withPublicFilterRoleClient(
        page.context,
        pool,
        client,
        () =>
          withBookRankStableSeal(
            page.context,
            pool,
            client,
            page.queried,
            execution,
            {
              page: page.pageId,
              transaction: seal.rank_seal_transaction,
              cut: seal.rank_seal_cut,
            },
            () =>
              readPublicFilterPopulation(
                pool,
                routeKey,
                { ...page.request, start, execution },
                start === page.shared.start ? countedFinalSearch : page.search,
                page.access,
              ),
          ),
        'REPEATABLE READ',
      );
    const sealedState = await state();
    await q('SAVEPOINT named_final_authority');
    // The same native start locator without its request-local plan hint uses the ordinary role.
    const ordinaryFinal = await finishSealedPage({ ...page.shared.start });
    assert.equal(ordinaryFinal.status, 'observed');
    const finishedState = await state();
    await q('ROLLBACK TO named_final_authority');

    const readSettledOwner = () =>
      q(
        'SELECT * FROM semantic.discovery_book_original_binding($1,$2,$3,$4,$5)',
        physicalTarget,
        target.uuid,
        registration,
        namedId,
        parent,
      );
    const assertVisitorWithheld = async () => {
      assert.equal((await readSettledOwner()).rowCount, 1);
      assert.equal((await finishSealedPage({ ...page.shared.start })).status, 'unready');
      assert.equal((await finishSealedPage()).status, 'unready');
      assert.deepEqual(await state(), sealedState);
      await q('ROLLBACK TO named_final_authority');
    };
    const addPending = (key: string) =>
      q(
        `INSERT INTO semantic.public_filter_privacy_pending
          (partition_no,input_key,owner_epoch,first_position,through_position,enqueue_revision)
         VALUES(0,$1,$2,1,1,1)`,
        key,
        epoch,
      );
    await addPending('["scope","subject"]');
    await assertVisitorWithheld();
    await addPending('["field","unrelated"]');
    const unrelatedPending = await finishSealedPage();
    assert.equal(unrelatedPending.status, 'observed');
    assert.deepEqual({ ...unrelatedPending, cost: ordinaryFinal.cost }, ordinaryFinal);
    assert.deepEqual(await state(), finishedState);
    await q('ROLLBACK TO named_final_authority');
    // The parent can remain settled while the exact visitor or its route changes.
    await q(
      'UPDATE semantic.public_filter_bootstrap SET owner_epoch=owner_epoch+1 WHERE (partition_no,bootstrap)=(0,$1)',
      page.obs.slice(2),
    );
    await assertVisitorWithheld();
    await q(
      'UPDATE semantic.public_filter_source SET route_digest=$1 WHERE (partition_no,source_id,configuration)=(0,$2,$3)',
      'different-route-digest',
      source,
      configuration,
    );
    await assertVisitorWithheld();

    assert.equal(
      (
        await q(
          'DELETE FROM search.public_filter_coverage_baseline WHERE (partition_no,registration,bootstrap,source_home)=(0,$1,$2,4095)',
          registration,
          parent,
        )
      ).rowCount,
      1,
    );
    assert.equal((await finishSealedPage({ ...page.shared.start })).status, 'unready');
    assert.equal((await finishSealedPage()).status, 'unready');
    assert.deepEqual(await state(), sealedState);
    await q('ROLLBACK TO named_final_authority');

    // The physical tail still exists, but a subscribed receiver must supply the logical tail.
    const subjectJob = uid();
    await q(
      `INSERT INTO search.generation_publication(job,physical_target,consumer,prefix,generation,family,
        native_incarnation,activated_at,kinds,source_home,binding,ack_protocol,subscription_protocol)
      VALUES($1,$2,'{}',$3,2,'subjects',$4,'fixture',ARRAY['schema:Book'],0,'{}',1,1)`,
      subjectJob,
      physicalTarget,
      target.prefix,
      target.uuid,
    );
    await q(
      `INSERT INTO core.subject_subscription_v1(birth,job,bootstrap,source_id,configuration,definition,key_count,
        meaning,consumer,generation,physical_target,incarnation,registration_generation,restore_generation)
      SELECT coalesce(max(birth),0)+1,$1,$2,$3,$4,$5,1,$6,'{}',2,$7,$8,$9,$10 FROM core.subject_subscription_v1`,
      subjectJob,
      parent,
      source,
      configuration,
      namedId,
      release,
      physicalTarget,
      target.uuid,
      uid(),
      uid(),
    );
    assert.equal(
      (
        await q(
          'SELECT * FROM semantic.discovery_book_original_settlement($1,$2,$3,$4,$5)',
          physicalTarget,
          target.uuid,
          registration,
          namedId,
          parent,
        )
      ).rowCount,
      1,
    );
    assert.equal((await finishSealedPage({ ...page.shared.start })).status, 'unready');
    assert.equal((await finishSealedPage()).status, 'unready');
    assert.deepEqual(await state(), sealedState);
    await q('ROLLBACK TO named_final_authority');

    await q(
      'UPDATE search.public_filter_execution SET repair_settlement=NULL WHERE partition_no=0 AND observation=$1',
      observation,
    );
    assert.equal((await finishSealedPage()).status, 'unready');
    assert.deepEqual(await state(), sealedState);
    await q('ROLLBACK TO named_final_authority');
    await q('UPDATE semantic.public_filter_privacy_head SET population_fenced=true WHERE partition_no=0');
    assert.equal((await finishSealedPage()).status, 'unready');
    assert.deepEqual(await state(), sealedState);
    await q('ROLLBACK TO named_final_authority');
    await q('RELEASE named_final_authority');
    const observed = await finishSealedPage();
    assert.equal(observed.status, 'observed');
    assert.equal(checkedPendingKeys, true);
    assert.deepEqual({ ...observed, cost: ordinaryFinal.cost }, ordinaryFinal);
    assert.deepEqual(await state(), finishedState);
    await q('ROLLBACK TO before_fused_window');
    assert.deepEqual(await state(), reservedFirstWindow);

    const custodyState = async () =>
      (
        await q(
          `SELECT o.state,o.consumer_work,
          EXISTS (SELECT FROM search.public_filter_pit_claim c
            WHERE (c.partition_no,c.bootstrap,c.registration)=(o.partition_no,substr(o.observation,3)::uuid,o.registration)) AS claim,
          ARRAY(SELECT token::text FROM search.public_filter_reference f
            WHERE (f.partition_no,f.observation)=(o.partition_no,o.observation) ORDER BY token) AS references
         FROM search.public_filter_observation o WHERE (o.partition_no,o.observation)=(0,$1)`,
          page.obs,
        )
      ).rows[0];
    const sibling = uid();
    await q(
      'INSERT INTO search.public_filter_reference(partition_no,observation,token,expires_at) VALUES(0,$1,$2,$3)',
      page.obs,
      sibling,
      page.context.deadline,
    );
    const beforeExhausted = await custodyState();
    // Even after the detailed history rolls over, the mandatory lexical
    // slot may prove that no earlier or proposed image could have matched.
    const slotMiss = { ...facets, terms: [2, 1], termSlots: [shore ^ 4095, shore ^ 4094, shore ^ 4093] };
    const slotMatch = { ...facets, terms: [2, 1], termSlots: [shore, 7, 13] };
    for (const scenario of ['entry', 'withdrawal', 'unknown', 'gap', 'wrong-demand', 'disjoint']) {
      await q('SAVEPOINT exhausted_movement');
      await recordRank(slotMiss, slotMiss);
      const original = withDemand(await rankCut(visitorCapture, requestAttempt), shore);
      await q(
        'UPDATE search.public_filter_observation SET book_rank_copy_cut=$2 WHERE observation=$1',
        page.obs,
        scenario === 'wrong-demand' ? { ...original, demand: [2, 0, 'f'.repeat(64), shore] } : original,
      );
      if (scenario === 'entry') await recordRank(slotMiss, slotMatch);
      if (scenario === 'withdrawal') await recordRank(slotMatch, slotMiss);
      if (scenario === 'unknown') await recordRank(slotMiss, { ...facets, terms: [2, 1] });
      if (scenario === 'gap') await q('SELECT search.advance_discovery_book_rank($1,0,true)', physicalTarget);
      await recordRank(slotMiss, slotMiss, 25);
      const before = await completionState();
      const attempt = await finish(0, true, target.prefix, sealExhaustedBookFirstWindow, true);
      assert.deepEqual(await custodyState(), beforeExhausted);
      if (scenario === 'disjoint') {
        const seal = attempt.rows[0];
        assert.ok(seal?.observation_xmin);
        assert.deepEqual(seal.rank_seal_cut, original);
        assert.equal((await finishSealedPage(page.shared.start, seal)).status, 'observed');
        assert.equal((await close(seal.rank_seal_transaction, seal.observation_xmin)).rowCount, 1);
        assert.deepEqual((await custodyState()).references, [sibling]);
      } else {
        assert.equal(attempt.rowCount, 0, scenario);
        assert.deepEqual(await state(), reservedFirstWindow);
        assert.deepEqual(await completionState(), before);
      }
      await q('ROLLBACK TO exhausted_movement');
      await q('RELEASE exhausted_movement');
    }
    await q('SAVEPOINT before_exhausted_close');
    assert.equal((await finish(1, true)).rowCount, 0);
    const exhausted = (await finish(0, true)).rows[0];
    assert.ok(exhausted?.observation_xmin);
    assert.deepEqual(await custodyState(), beforeExhausted);
    function close(transactionId: string, xmin: string) {
      return q(
        closeExhaustedBookFirstWindow.text,
        0,
        page.pageId,
        execution,
        page.obs,
        registration,
        encode(page.queried),
        page.ref,
        transactionId,
        xmin,
        'completed',
      );
    }
    const xid = exhausted.rank_seal_transaction;
    const xmin = exhausted.observation_xmin;
    assert.deepEqual((await close(xid, xmin)).rows, []);
    const exhaustedFinal = await finishSealedPage(page.shared.start, exhausted);
    assert.deepEqual({ ...exhaustedFinal, cost: observed.cost }, observed);
    assert.deepEqual((await close('0', xmin)).rows, []);
    assert.deepEqual((await close(xid, '0')).rows, []);
    assert.deepEqual(await custodyState(), beforeExhausted);
    assert.deepEqual((await close(xid, xmin)).rows, [{ id: page.pageId }]);
    assert.deepEqual(await custodyState(), {
      state: 'closing',
      consumer_work: 'completed',
      claim: false,
      references: [sibling],
    });
    assert.deepEqual((await close(xid, xmin)).rows, []);
    await q('ROLLBACK TO before_exhausted_close');
    assert.deepEqual(await state(), reservedFirstWindow);
    assert.deepEqual(await custodyState(), beforeExhausted);
    await q('ROLLBACK TO shared_book_request');

    await q('SAVEPOINT moved_named_parent');
    await q('UPDATE search.discovery_book_view SET bootstrap=$1 WHERE prefix=$2', uid(), target.prefix);
    assert.deepEqual(await readMixedParent(parent), originalParent);
    assert.deepEqual(await readNamedOriginal(), []);
    await q("UPDATE search.discovery_generation SET state='ready' WHERE prefix=$1 AND generation=2", target.prefix);
    assert.deepEqual(await readMixedParent(parent), []);
    await q('ROLLBACK TO moved_named_parent');
    await q('RELEASE moved_named_parent');

    await q('SAVEPOINT pinned_receiver_behind');
    await q(
      `UPDATE search.public_filter_coverage_home
       SET behind=true,relevant_position=acknowledged_position+1 WHERE (partition_no,registration,source_home)=(0,$1,0)`,
      registration,
    );
    assert.deepEqual(await readMixedParent(parent), []);
    assert.deepEqual(await readNamedOriginal(), []);
    await q('ROLLBACK TO pinned_receiver_behind');
    await q('RELEASE pinned_receiver_behind');

    const clean = uid();
    const cleanAttachment = (await cleanAttach(clean)).rows[0];
    assert.equal(cleanAttachment?.bootstrap, clean);
    // The outer fixture uses repeatable read for the page proof. A combined
    // request cannot grant there because it needs a fresh post-attachment snapshot.
    const ranked = uid();
    const rankedAttachment = (await cleanAttach(ranked, ['before:', ':after'])).rows[0];
    assert.equal(rankedAttachment?.bootstrap, ranked);
    assert.equal(rankedAttachment?.coverage_publication, cleanAttachment.coverage_publication);
    assert.equal(rankedAttachment?.rank_status, null);
    assert.deepEqual(
      (await q('SELECT state,consumer_work FROM search.public_filter_pit_claim WHERE bootstrap=$1', ranked)).rows[0],
      { state: 'new', consumer_work: null },
    );
    const cleanPage = await startPage(
      childId,
      clean,
      define('sea log', true),
      cleanAttachment.coverage_generation,
      epoch,
      false,
    );
    const firstChild = uid();
    const initialExecution = encode({ id: firstChild, start: cleanPage.shared.start, ownRows: [] });
    const reserved = await q(
      singlePageControls.reserve.text,
      0,
      cleanPage.pageId,
      cleanPage.obs,
      cleanPage.ref,
      cleanPage.now,
      firstChild,
      null,
      0,
      3,
      initialExecution,
      'fixture',
      'adopted',
      'reserved',
      cleanPage.obs,
      1,
      3,
      true,
    );
    assert.deepEqual(reserved.rows, [{ id: cleanPage.pageId, rounds: 1, charged: 3 }]);
    assert.deepEqual(
      (
        await q(
          `SELECT e.page_engine_started AS fenced,e.execution=$3 AS exact_execution
                FROM search.public_filter_execution e JOIN semantic.public_filter_population_start s
                  ON (s.partition_no,s.id)=(e.partition_no,e.page_id)
                WHERE (e.partition_no,e.observation,e.id)=(0,$1,$2)`,
          cleanPage.obs,
          firstChild,
          initialExecution,
        )
      ).rows,
      [{ fenced: true, exact_execution: true }],
    );
    const firstDispatch = () =>
      q(
        bookReservedWindowDispatch.text,
        target.prefix,
        target.generation,
        target.uuid,
        target.incarnation,
        release,
        cleanPage.pageId,
        cleanPage.obs,
        cleanPage.ref,
        firstChild,
        encode(cleanPage.queried),
      );
    assert.equal((await firstDispatch()).rows[0]?.reserved, true);
    await q('SAVEPOINT release_first_dispatch_reference');
    await q(
      'UPDATE search.public_filter_reference SET expires_at=1 WHERE observation=$1 AND token=$2',
      cleanPage.obs,
      cleanPage.ref,
    );
    assert.equal((await firstDispatch()).rows[0]?.reserved, false);
    await q(
      'DELETE FROM search.public_filter_reference WHERE observation=$1 AND token=$2',
      cleanPage.obs,
      cleanPage.ref,
    );
    assert.equal((await firstDispatch()).rows[0]?.reserved, false);
    await q('ROLLBACK TO release_first_dispatch_reference');
    await cleanPage.rollback();
    assert.equal(
      (
        await q(
          'SELECT 1 FROM search.public_filter_execution WHERE (partition_no,observation,id)=(0,$1,$2)',
          cleanPage.obs,
          firstChild,
        )
      ).rowCount,
      0,
    );
    assert.equal(
      (await q('SELECT registration FROM search.public_filter_pit_claim WHERE bootstrap=$1', clean)).rows[0]
        ?.registration,
      childId,
    );
    await q('SAVEPOINT changed_book_registration');
    await q(
      `UPDATE search.public_filter_registration SET definition='superseded' WHERE (partition_no,id)=(0,$1)`,
      childId,
    );
    const wrongDefinition = uid();
    assert.equal((await cleanAttach(wrongDefinition)).rows[0]?.registration_bound, false);
    await assertNoAttachment(wrongDefinition);
    await q('ROLLBACK TO changed_book_registration');
    await q('SAVEPOINT changed_book_target');
    await q(
      `UPDATE search.public_filter_target SET incarnation='replacement' WHERE (partition_no,physical_target)=(0,$1)`,
      physicalTarget,
    );
    const movedTarget = uid();
    assert.equal((await cleanAttach(movedTarget)).rows[0]?.registration_bound, false);
    await assertNoAttachment(movedTarget);
    await q('ROLLBACK TO changed_book_target');
    await addCompetingRegistration();
    const competingClean = uid();
    assert.equal((await cleanAttach(competingClean)).rows[0]?.registration_bound, false);
    await assertNoAttachment(competingClean);
    await q('ROLLBACK TO clean_book_registration');

    await q(
      "INSERT INTO editorial.write_basis(partition_no,transaction_id,epoch,position,principal_id,principal_kind) VALUES(0,$1,$2,2,'00000000-0000-0000-0000-000000000000','anonymous')",
      transaction,
      epoch,
    );
    await q(
      "INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,visibility,security_revision) VALUES (0,$1,'schema:Book',$2,'hidden',1)",
      withdrawn,
      transaction,
    );
    await q(
      `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id)
       SELECT get_byte(uuid_send(id),10)*256+get_byte(uuid_send(id),11),id,'skos:Concept',$2
       FROM unnest($1::uuid[]) tag(id)`,
      [...wideTags, unrelatedTag],
      transaction,
    );
    const affected = JSON.stringify([{ kind: 'subject', route, subject: withdrawn }]);
    await q(
      "INSERT INTO semantic.public_filter_privacy_log(partition_no,owner_epoch,position,transaction_id,cause,affected,impacts,recorded_at) VALUES(0,$1,1,$2,'subject',$3,$3,now())",
      epoch,
      transaction,
      affected,
    );
    await q(
      'INSERT INTO semantic.public_filter_privacy_subject(partition_no,route,subject_id,owner_epoch,position) VALUES(0,0,$1,$2,1)',
      withdrawn,
      epoch,
    );
    await q(
      "INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data) VALUES(0,2,0,1,$1,$2,'com.rezics.subject.visibility_changed.v1',$3,$4)",
      epoch,
      uid(),
      withdrawn,
      { id: withdrawn, visibility: 'hidden', security_revision: 1 },
    );
    await q('UPDATE semantic.public_filter_privacy_head SET position=1 WHERE partition_no=0');
    const kind = 'schema:Book';
    await retainDiscoveryCopyIntent(client, { route, id: withdrawn, kind }, target, {
      position: 2n,
      revision: 0n,
      deleted: true,
      repair: false,
    });
    assert.equal((await read())[0]?.status, 'awaiting');
    assert.deepEqual(await published(), { withdrawal_generation: null, settled_withdrawal: null });
    const unready = uid();
    assert.equal((await attach(childId, unready, childId, epoch)).rows[0]?.bootstrap, null);
    assert.equal((await q('SELECT 1 FROM search.public_filter_pit_claim WHERE bootstrap=$1', unready)).rowCount, 0);
    await q('SAVEPOINT legacy_copy');
    await q(
      'UPDATE search.discovery_copy SET settled=true WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,$4,$5)',
      route,
      withdrawn,
      target.prefix,
      target.generation,
      kind,
    );
    assert.equal((await read())[0]?.status, 'unclassified');
    await q('ROLLBACK TO legacy_copy');
    await settleDiscoveryBookWithdrawal(client, { route, id: withdrawn }, target, 2n);
    const ready = {
      withdrawal_generation: '3',
      settled_withdrawal: {
        home,
        epoch,
        position: '1',
        route,
        id: withdrawn,
        visibility: 'hidden',
        revision: '1',
        command: '2',
      },
    };
    assert.deepEqual(await published(), ready);
    // A lost reply after copy settlement can retry the independent publication.
    await q(
      'UPDATE search.discovery_book_view SET withdrawal_generation=NULL,settled_withdrawal=NULL WHERE prefix=$1',
      target.prefix,
    );
    await settleDiscoveryBookWithdrawal(client, { route, id: withdrawn }, { ...target, incarnation: uid() }, 2n);
    assert.deepEqual(await published(), { withdrawal_generation: null, settled_withdrawal: null });
    await settleDiscoveryBookWithdrawal(client, { route, id: withdrawn }, target, 2n);
    assert.deepEqual(await published(), ready);
    // The repair can re-dispatch the same durable delete. The old proof cannot
    // serve while the copy is pending, and the verified settlement must restore it.
    const replayDelete = await retainDiscoveryCopyIntent(client, { route, id: withdrawn, kind }, target, {
      position: 2n,
      revision: 0n,
      deleted: true,
      repair: true,
    });
    assert.equal(replayDelete?.retained, true);
    assert.equal((await read(childId))[0]?.status, 'awaiting');
    assert.equal((await read(wideId, true))[0]?.status, 'awaiting');
    await settleDiscoveryBookWithdrawal(client, { route, id: withdrawn }, target, 2n);
    assert.deepEqual(await published(), ready);
    assert.equal((await q('SELECT ready FROM core.partition_coverage WHERE singleton')).rows[0]?.ready, true);
    for (const id of [namedId, childId, wideId]) {
      const [proof] = await read(id);
      if (id === wideId) assert.deepEqual(await read(id, true), [proof]);
      assert.equal(proof?.job, parent);
      assert.equal(proof.status, 'settled');
      assert.equal(proof.from_publication, true);
      const tagCut = proof.withdrawals[0].tagCut;
      assert.match(tagCut.placement, /^[a-f0-9-]{36}$/);
      assert.equal(tagCut.revisions.length, 8);
      assert.ok(tagCut.revisions.every((value: unknown) => typeof value === 'string' && /^\d+$/.test(value)));
      assert.deepEqual(proof.withdrawals, [
        {
          home,
          epoch,
          position: '1',
          route,
          id: withdrawn,
          visibility: 'hidden',
          revision: '1',
          command: '2',
          family: 'discovery-book',
          releaseHead,
          tags: id === wideId ? wideTags.toSorted() : [tagged],
          tagCut,
        },
      ]);
    }
    const wrong = uid();
    assert.equal((await attach(childId, wrong, wideId, epoch)).rows[0]?.bootstrap, null);
    assert.equal((await q('SELECT 1 FROM semantic.public_filter_bootstrap WHERE bootstrap=$1', wrong)).rowCount, 0);
    await q('SAVEPOINT competing_withdrawal_registration');
    await addCompetingRegistration();
    assert.equal((await read(childId, true))[0]?.status, 'settled');
    const competingWithdrawal = uid();
    assert.equal((await attach(childId, competingWithdrawal, childId, epoch, true)).rows[0]?.bootstrap, null);
    await assertNoAttachment(competingWithdrawal);
    await q('ROLLBACK TO competing_withdrawal_registration');
    let lastReceipt: unknown;
    for (const child of [childId, wideId]) {
      const lease = uid();
      const {
        rows: [attached],
      } = await attach(child, lease, child, epoch, child === wideId);
      assert.equal(attached?.bootstrap, lease);
      assert.deepEqual(attached.withdrawn_ids, [withdrawn]);
      assert.equal(attached.coverage_publication, parent);
      assert.equal(attached.coverage_generation, '3');
      const {
        rows: [claim],
      } = await q(
        'SELECT registration,bootstrap,target_prefix FROM search.public_filter_pit_claim WHERE bootstrap=$1',
        lease,
      );
      assert.deepEqual(claim, { registration: child, bootstrap: lease, target_prefix: target.prefix });
      const {
        rows: [cut],
      } = await q('SELECT book_withdrawals FROM semantic.public_filter_bootstrap WHERE bootstrap=$1', lease);
      lastReceipt = cut!.book_withdrawals;
      const [retained] = await readRetained(child, lastReceipt);
      assert.equal(retained?.job, parent);
      assert.equal(retained.tag_change_keys, 0);
      assert.deepEqual(await readRetained(child, lastReceipt, 3, true), [retained]);
      assert.deepEqual(await readRetained(child, lastReceipt, 2), []);
      if (child !== wideId) continue;

      const capture = define('ocean log', false, 50, wideTags);
      const { definition, obs, queried, context, now, ref, pageId, search, access, request, shared, rollback } =
        await startPage(child, lease, capture, 3, epoch, true);
      assert.equal(
        (
          await q(
            `UPDATE search.public_filter_observation SET book_rank_copy_cut=search.discovery_book_rank_copy_cut($2,$3)
           WHERE (partition_no,observation)=(0,$1) RETURNING book_rank_copy_cut IS NOT NULL AS bracketed`,
            obs,
            physicalTarget,
            target.uuid,
          )
        ).rows[0]?.bracketed,
        true,
      );
      const execution = 'ranked';
      const payload = encode({ id: execution, start: shared.start, ownRows: [] });
      const emptyWindow = encode({ raw: [], parent: null, consumed: 0, rounds: 1, charged: 0, exhausted: true });
      const control = (phase: keyof typeof singlePageControls, ...args: unknown[]) =>
        q(singlePageControls[phase].text, ...args);
      assert.equal(
        (
          await control(
            'reserve',
            0,
            pageId,
            obs,
            ref,
            now,
            execution,
            null,
            0,
            1,
            payload,
            'fixture',
            'adopted',
            'reserved',
            obs,
            1,
            1,
            true,
          )
        ).rows[0]?.id,
        pageId,
      );
      assert.equal(
        (
          await control(
            'completeFirstWindow',
            0,
            pageId,
            execution,
            payload,
            emptyWindow,
            1,
            'fixture',
            0,
            child,
            obs,
            'reserved',
            'completed',
            now,
          )
        ).rows[0]?.saved,
        true,
      );
      let omittedTailBytes = 0;
      const finalSearch: typeof search = {
        ...search,
        encodedStateByteLength(value) {
          const bytes = search.encodedStateByteLength(value);
          if (Array.isArray(value) && value.length === 1 && value[0]?.page_children?.length) {
            const [row] = value;
            const tail = row.page_children.at(-1);
            assert.equal(row.execution, null);
            assert.equal(row.consumer_window, null);
            assert.equal(tail.id, execution);
            assert.equal(tail.execution, payload);
            assert.equal(tail.consumer_window, emptyWindow);
            omittedTailBytes =
              search.encodedStateByteLength([
                { ...row, execution: tail.execution, consumer_window: tail.consumer_window },
              ]) - bytes;
          }
          return bytes;
        },
      };
      const submitFinal = () =>
        readPublicFilterPopulation(pool, routeKey, { ...request, start: shared.start, execution }, finalSearch, access);
      const readFinal = () => withPublicFilterRoleClient(context, pool, client, submitFinal);
      const compareStableFinal = async (row: ControlRow, controls = false) => {
        assert.equal(row.id, pageId);
        assert.equal(row.book_bound, true);
        assert.equal(row.book_rank_moved, false);
        assert.equal(row.rank_seal_execution, execution);
        assert.ok(typeof row.rank_seal_transaction === 'string');
        assert.ok(row.rank_seal_cut && typeof row.rank_seal_cut === 'object');
        const seal = { page: pageId, transaction: row.rank_seal_transaction, cut: row.rank_seal_cut };
        const stableFinal = (receipt = seal) =>
          withPublicFilterRoleClient(
            context,
            pool,
            client,
            () => withBookRankStableSeal(context, pool, client, queried, execution, receipt, submitFinal),
            'REPEATABLE READ',
          );
        await q('SAVEPOINT compare_rank_final');
        const ordinary = await readFinal();
        assert.equal(ordinary.status, 'observed');
        assert.ok(omittedTailBytes > 0);
        await q('ROLLBACK TO compare_rank_final');
        if (controls) {
          assert.equal(
            (await stableFinal({ ...seal, transaction: String(BigInt(seal.transaction) + 1n) })).status,
            'unready',
          );
          await q('ROLLBACK TO compare_rank_final');
          await q(
            `UPDATE search.public_filter_observation SET book_rank_copy_cut=jsonb_set(book_rank_copy_cut,'{lanes,0}','"999"')
             WHERE (partition_no,observation)=(0,$1)`,
            obs,
          );
          assert.equal((await stableFinal()).status, 'unready');
          await q('ROLLBACK TO compare_rank_final');
          await q('UPDATE semantic.public_filter_privacy_head SET population_fenced=true WHERE partition_no=0');
          assert.equal((await stableFinal()).status, 'unready');
          assert.equal(
            (await q('SELECT state FROM search.public_filter_coverage_page WHERE id=$1', pageId)).rows[0]?.state,
            'sealed',
          );
          await q('ROLLBACK TO compare_rank_final');
        }
        const reused = await stableFinal();
        assert.deepEqual({ ...reused, cost: ordinary.cost }, ordinary);
        assert.equal(ordinary.cost.inputKeys - reused.cost.inputKeys, 9);
        assert.ok('statements' in ordinary.cost && 'statements' in reused.cost);
        assert.equal(ordinary.cost.statements, reused.cost.statements);
        if (controls) {
          const custody = createPublicFilterCustody(pool);
          try {
            const fence = await custody.fenceExhaustedBook(queried, { observation: obs, token: ref }, client, context);
            assert.equal(fence.status, 'fenced');
            assert.equal(
              (await q('SELECT state FROM search.public_filter_observation WHERE observation=$1', obs)).rows[0]?.state,
              'closing',
            );
            assert.equal((await q('SELECT 1 FROM search.public_filter_reference WHERE token=$1', ref)).rowCount, 0);
          } finally {
            await custody.close();
          }
        }
        await q('ROLLBACK TO compare_rank_final');
        if (controls) {
          assert.equal(
            (await q('SELECT state FROM search.public_filter_observation WHERE observation=$1', obs)).rows[0]?.state,
            'open',
          );
          assert.equal((await q('SELECT 1 FROM search.public_filter_reference WHERE token=$1', ref)).rowCount, 1);
        }
      };
      const scopedSeal = (scoped: boolean) =>
        control(
          'sealStableBook',
          0,
          pageId,
          execution,
          context.deadline,
          'fixture',
          0,
          target.prefix,
          target.generation,
          target.uuid,
          target.incarnation,
          release,
          obs,
          encode(queried),
          physicalTarget,
          scoped,
        );
      await q('SAVEPOINT strict_book_seal');
      await compareStableFinal((await scopedSeal(false)).rows[0]);
      await q('ROLLBACK TO strict_book_seal');
      await q('SAVEPOINT scoped_book_seal');
      const disjointOperands = JSON.stringify({ keywords: [unrelatedTag], wordCount: [150, 300] });
      await q(
        `INSERT INTO search.discovery_copy
          (route,source_id,prefix,generation,kind,position,revision,deleted,settled,book_rank_filter,book_rank_previous_filter)
         VALUES($1,$2,$3,$4,'schema:Book',1,1,false,false,$5::jsonb,$5::jsonb)`,
        route,
        newId(route),
        target.prefix,
        target.generation,
        disjointOperands,
      );
      const scopedCut = await q(
        `UPDATE search.public_filter_observation SET book_rank_copy_cut=search.discovery_book_rank_registered_cut($2,$3,$4)
         WHERE (partition_no,observation)=(0,$1) RETURNING book_rank_copy_cut->'scope' AS scoped`,
        obs,
        physicalTarget,
        target.uuid,
        clauses(child),
      );
      assert.equal(scopedCut.rows[0]?.scoped, true);
      assert.deepEqual((await scopedSeal(false)).rows, []);
      await compareStableFinal((await scopedSeal(true)).rows[0], true);
      await q('ROLLBACK TO scoped_book_seal');
      assert.equal((await control('seal', 0, pageId, execution, context.deadline, 'fixture', 0)).rows[0]?.id, pageId);
      const rankDelta = (scoped = false, remainingInputs = 52) =>
        readDiscoveryBookRankDelta({
          queried,
          target,
          registry: { entries: [{ owner: 'semantic', kind: 'schema:Book' }] } as unknown as DiscoveryRegistry,
          capture: decode<DiscoveryConsumerCaptureInput>(capture),
          meaning: definition.meaning as unknown as PublicFilterProjectionMeaning,
          read: (statement, values) => q(statement.text, ...values),
          remainingInputs,
          scoped,
          reserve: () => {},
          search: {
            async request() {
              assert.fail('This cut only has changes outside the query');
            },
            async bulk() {
              assert.fail('Ranking never writes to the index');
            },
          },
        });
      assert.deepEqual(await rankDelta(), { status: 'stable' });
      await q('SAVEPOINT stable_book_rank');
      assert.equal(
        (
          await retainDiscoveryCopyIntent(client, { id: withdrawn, route, kind: 'account' }, target, {
            position: 1n,
            revision: 1n,
            deleted: false,
            repair: false,
          })
        )?.retained,
        true,
      );
      assert.deepEqual(await rankDelta(), { status: 'stable' });
      assert.equal((await readFinal()).status, 'observed');
      await q('ROLLBACK TO stable_book_rank');

      const predicate = { keywords: wideTags, wordCount: { unit: '1', gte: 100 } };
      assert.deepEqual(
        (await q('SELECT search.book_rank_registered_predicate($1) AS predicate', clauses(child))).rows[0]?.predicate,
        predicate,
      );
      for (const [evidence, excluded] of [
        [{ keywords: [unrelatedTag], wordCount: null }, true],
        [{ keywords: null, wordCount: [10, 99] }, true],
        [{ keywords: [tagged], wordCount: [10, 100] }, false],
        [{ keywords: null, wordCount: [150, 100] }, false],
        [{ keywords: [unrelatedTag, null], wordCount: null }, false],
        [{ keywords: null, wordCount: null }, false],
      ] as const) {
        assert.equal(
          (
            await q(
              'SELECT search.book_rank_filter_excludes($1::jsonb,$2::jsonb) AS excluded',
              JSON.stringify(evidence),
              JSON.stringify(predicate),
            )
          ).rows[0]?.excluded,
          excluded,
        );
      }
      await q('SAVEPOINT settled_disjoint_book');
      const outsideIntent = {
        deleted: false,
        repair: false,
        bookRankFilter: { keywords: [unrelatedTag], wordCount: [150, 300] as const },
      };
      const outsideBook = newId(route);
      const outsideKey = { id: outsideBook, route, kind: 'schema:Book' };
      assert.equal(
        (
          await retainDiscoveryCopyIntent(client, outsideKey, target, {
            ...outsideIntent,
            position: 1n,
            revision: 1n,
          })
        )?.retained,
        true,
      );
      assert.deepEqual(await rankDelta(), { status: 'unproven' });
      assert.equal(
        (
          await q(
            `UPDATE search.discovery_copy SET settled=true
             WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,$4,'schema:Book')`,
            route,
            outsideBook,
            target.prefix,
            target.generation,
          )
        ).rowCount,
        1,
      );
      const outside = await rankDelta();
      assert.equal(outside.status, 'disjoint');
      await q('SAVEPOINT outside_is_settled');
      assert.equal(
        (await withBookRankFinalCuts(context, queried, execution, outside.cuts, readFinal)).status,
        'observed',
      );
      await q('ROLLBACK TO outside_is_settled');
      const edit = { ...outsideIntent, position: 2n, revision: 2n };
      assert.ok((await retainDiscoveryCopyIntent(client, outsideKey, target, edit))?.retained);
      assert.equal(
        (await q('SELECT search.discovery_book_rank_copy_cut($1,$2) AS cut', physicalTarget, target.uuid)).rows[0]?.cut,
        null,
      );
      const pendingOutside = await rankDelta();
      assert.equal(pendingOutside.status, 'disjoint');
      assert.equal(pendingOutside.cuts.current.scope, true);
      assert.deepEqual(await rankDelta(false, 45), { status: 'unproven' });
      assert.deepEqual(await rankDelta(true, 45), pendingOutside);
      const finishPending = () => withBookRankFinalCuts(context, queried, execution, pendingOutside.cuts, readFinal);
      await q('SAVEPOINT outside_is_pending');
      assert.equal((await finishPending()).status, 'observed');
      await q('ROLLBACK TO outside_is_pending');
      await q('SAVEPOINT retained_scoped_book_rank');
      await q(
        'UPDATE search.public_filter_observation SET book_rank_copy_cut=$2 WHERE (partition_no,observation)=(0,$1)',
        obs,
        pendingOutside.cuts.current,
      );
      assert.deepEqual(await rankDelta(true), { status: 'stable' });
      assert.equal((await readFinal()).status, 'observed');
      await q('ROLLBACK TO retained_scoped_book_rank');
      const readScopedCut = async () =>
        (
          await q(
            'SELECT search.discovery_book_rank_registered_cut($1,$2,$3) AS cut',
            physicalTarget,
            target.uuid,
            clauses(child),
          )
        ).rows[0]?.cut;
      await q('SAVEPOINT multiple_disjoint_pending_books');
      const insertPending = (previous: unknown, planned: unknown) =>
        q(
          `INSERT INTO search.discovery_copy
            (route,source_id,prefix,generation,kind,position,revision,deleted,settled,book_rank_filter,book_rank_previous_filter)
           VALUES($1,$2,$3,$4,'schema:Book',3,3,false,false,$5::jsonb,$6::jsonb)`,
          route,
          newId(route),
          target.prefix,
          target.generation,
          JSON.stringify(planned),
          previous === null ? null : JSON.stringify(previous),
        );
      const short = { keywords: [tagged], wordCount: [10, 99] };
      for (let i = 0; i < 12; i++) {
        const excluded = i % 2 ? edit.bookRankFilter : short;
        await insertPending(excluded, excluded);
      }
      assert.equal((await readScopedCut())?.scope, true);
      const large = await rankDelta();
      assert.equal(large.status, 'disjoint');
      await q('SAVEPOINT outside_backlog');
      assert.equal(
        (await withBookRankFinalCuts(context, queried, execution, large.cuts, readFinal)).status,
        'observed',
      );
      await q('ROLLBACK TO outside_backlog');
      const inclusive = { keywords: [tagged], wordCount: [10, 100] };
      for (const [previous, planned] of [
        [inclusive, short],
        [short, inclusive],
        [null, short],
      ]) {
        await insertPending(previous, planned);
        assert.equal(await readScopedCut(), null);
        assert.equal(
          (await withBookRankFinalCuts(context, queried, execution, large.cuts, readFinal)).status,
          'unready',
        );
        await q('ROLLBACK TO outside_backlog');
      }
      await q('ROLLBACK TO multiple_disjoint_pending_books');
      assert.ok(
        (
          await retainDiscoveryCopyIntent(client, outsideKey, target, {
            ...edit,
            position: 3n,
            revision: 3n,
            bookRankFilter: { ...edit.bookRankFilter, keywords: [tagged] },
          })
        )?.retained,
      );
      assert.deepEqual(await rankDelta(), { status: 'unproven' });
      assert.equal((await finishPending()).status, 'unready');
      await q('ROLLBACK TO settled_disjoint_book');
      // Changes after the PIT's retained cut must be rejected by the exact statement
      // that finishes the page, even when all existing Source evidence still holds.
      await q('SELECT search.advance_discovery_book_rank($1,1,false)', physicalTarget);
      assert.equal((await readFinal()).status, 'unready');
      assert.equal(
        (await q('SELECT state FROM search.public_filter_coverage_page WHERE id=$1', pageId)).rows[0]?.state,
        'sealed',
      );
      const delta = await rankDelta();
      assert.equal(delta.status, 'disjoint');
      assert.equal(
        (await withBookRankFinalCuts(context, queried, 'another-execution', delta.cuts, readFinal)).status,
        'unready',
      );
      const anotherPit = { ...queried, snapshot: { ...queried.snapshot, pit: 'another-pit' } };
      assert.equal(
        (await withBookRankFinalCuts(context, anotherPit, execution, delta.cuts, readFinal)).status,
        'unready',
      );
      const finishDisjoint = () => withBookRankFinalCuts(context, queried, execution, delta.cuts, readFinal);
      await q('SAVEPOINT disjoint_book_rank');
      assert.equal((await finishDisjoint()).status, 'observed');
      await q('ROLLBACK TO disjoint_book_rank');
      await q('SELECT search.advance_discovery_book_rank($1,1,true)', physicalTarget);
      assert.deepEqual(await rankDelta(), { status: 'unproven' });
      assert.equal((await finishDisjoint()).status, 'unready');
      assert.equal(
        (await q('SELECT state FROM search.public_filter_coverage_page WHERE id=$1', pageId)).rows[0]?.state,
        'sealed',
      );
      await rollback();
    }
    await q('SAVEPOINT changed_receiver');
    await q(
      'UPDATE search.public_filter_coverage_home SET native_enqueue_revision=native_enqueue_revision+1 WHERE partition_no=0 AND registration=$1 AND source_home=0',
      registration,
    );
    assert.deepEqual(await published(), ready);
    assert.equal((await read(wideId))[0]?.status, 'unclassified');
    assert.deepEqual(await readRetained(wideId, lastReceipt), []);
    const changed = uid();
    assert.equal((await attach(wideId, changed, wideId, epoch)).rows[0]?.bootstrap, null);
    assert.equal((await q('SELECT 1 FROM search.public_filter_pit_claim WHERE bootstrap=$1', changed)).rowCount, 0);
    await q('ROLLBACK TO changed_receiver');
    await q('SAVEPOINT mixed_placement');
    await q('UPDATE core.partition_coverage SET ready=false WHERE singleton');
    assert.equal((await q('SELECT ready FROM core.partition_coverage WHERE singleton')).rows[0]?.ready, false);
    assert.equal((await read(wideId))[0]?.status, 'settled');
    const placementMiss = uid();
    assert.equal((await attach(wideId, placementMiss, wideId, epoch, true)).rowCount, 0);
    assert.equal(
      (await q('SELECT 1 FROM search.public_filter_pit_claim WHERE bootstrap=$1', placementMiss)).rowCount,
      0,
    );
    await q('ROLLBACK TO mixed_placement');
    await q('SAVEPOINT dense_tag_exceptions');
    const unrelatedRedirects = Array.from({ length: 64 }, () => newId(1));
    const unrelatedAccounts = Array.from({ length: 64 }, () => newId(0));
    await q(
      `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id)
       SELECT 1,id,'skos:Concept',$2 FROM unnest($1::uuid[]) id`,
      unrelatedRedirects,
      transaction,
    );
    await q(
      `INSERT INTO semantic.redirect(route,subject_id,sequence,target,recorded_transaction_id)
       SELECT 1,id,1,$2,$3 FROM unnest($1::uuid[]) id`,
      unrelatedRedirects,
      withdrawn,
      transaction,
    );
    await q("SET LOCAL session_replication_role='replica'");
    await q(
      `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
       SELECT 0,id,'actor','deleted',$2 FROM unnest($1::uuid[]) id`,
      unrelatedAccounts,
      transaction,
    );
    await q(
      'INSERT INTO access.erasure(route,account_id,version,at) SELECT 0,id,1,now() FROM unnest($1::uuid[]) id',
      unrelatedAccounts,
    );
    await q("SET LOCAL session_replication_role='origin'");
    const dense = await read(wideId, true);
    assert.equal(dense[0]?.status, 'settled');
    assert.deepEqual(dense, await read(wideId));
    await q('ROLLBACK TO dense_tag_exceptions');
    const setRedirect = (id: string, sequence: number, target: string | null) =>
      q(
        'INSERT INTO semantic.redirect(route,subject_id,sequence,target,recorded_transaction_id) VALUES(1,$1,$2,$3,$4)',
        id,
        sequence,
        target,
        transaction,
      );
    await q('SAVEPOINT unrelated_tag');
    await setRedirect(unrelatedTag, 1, withdrawn);
    const [unrelated] = await readRetained(wideId, lastReceipt);
    assert.equal(unrelated?.job, parent);
    assert.equal(unrelated.tag_change_keys, 1);
    await q('ROLLBACK TO unrelated_tag');

    await q('SAVEPOINT v8_erasure');
    await q(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES(0,$1,'actor','deleted',$1)",
      account,
    );
    await q('INSERT INTO access.erasure(route,account_id,version,at) VALUES(0,$1,1,now())', account);
    assert.equal(
      (await q('SELECT visibility FROM semantic.search_subject WHERE route=0 AND subject_id=$1', erasedTag)).rows[0]
        ?.visibility,
      'hidden',
    );
    assert.deepEqual(await readRetained(wideId, lastReceipt), []);
    assert.deepEqual(await read(wideId, true), []);
    await q('ROLLBACK TO v8_erasure');

    await q('SAVEPOINT history_gap');
    for (let sequence = 1; sequence <= 9; sequence++) await setRedirect(unrelatedTag, sequence, withdrawn);
    assert.deepEqual(await readRetained(wideId, lastReceipt), []);
    await q('ROLLBACK TO history_gap');

    await q('SAVEPOINT changed_visibility');
    await q(
      "UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1 WHERE (route,subject_id)=(1,$1)",
      tagged,
    );
    assert.deepEqual(await readRetained(wideId, lastReceipt), []);
    await q('ROLLBACK TO changed_visibility');

    await q('SAVEPOINT moved_owner');
    await q("SET LOCAL session_replication_role='replica'");
    await q("UPDATE core.partition SET write_state='fenced' WHERE partition_no=2");
    await q("SET LOCAL session_replication_role='origin'");
    assert.deepEqual(await readRetained(wideId, lastReceipt), []);
    assert.deepEqual(await read(wideId), []);
    assert.deepEqual(await read(wideId, true), []);
    await q('ROLLBACK TO moved_owner');
    // Exercise the release shape check independently of the pointer and identity checks.
    await q('SAVEPOINT item_qualifier');
    await q(
      `UPDATE semantic.definition_release
       SET body=jsonb_set(body,'{properties,fixture:scalar,datatype}','"wikibase-item"') WHERE (route,digest)=(0,$1)`,
      release,
    );
    assert.deepEqual(await read(), []);
    await q('ROLLBACK TO item_qualifier');
    await setRedirect(tagged, 1, withdrawn);
    assert.deepEqual(await read(), []);
    assert.deepEqual(await read(childId, true), []);
    const redirected = uid();
    assert.equal((await attach(childId, redirected, childId, epoch)).rowCount, 0);
    assert.deepEqual(await readRetained(wideId, lastReceipt), []);
  } finally {
    await q('ROLLBACK');
    client.release();
    await pool.end();
  }
}

test('plain keyword and genre shelves share only a published current mixed Book population', () =>
  exerciseMixedCoverage('READ COMMITTED', 'shelves'));

test(
  'background Home replaces a settled baseline after a native enqueue outside home zero',
  () => exerciseMixedCoverage('READ COMMITTED', 'home'),
  15_000,
);

test(
  'attaches an exact settled Book withdrawal to distinct guest definitions on the named parent',
  () => exerciseMixedCoverage('REPEATABLE READ'),
  15_000,
);

test(
  'retains only the exact named Book opening directly in adopted custody',
  () => exerciseMixedCoverage('READ COMMITTED'),
  15_000,
);
