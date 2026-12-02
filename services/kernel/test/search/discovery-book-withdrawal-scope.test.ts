import { test } from 'bun:test';
import pg from 'pg';
import assert from 'node:assert/strict';
import { newId } from '../../src/route/route.ts';
import { encode } from '../../src/search/public-filter-codec.ts';
import {
  captureDiscoveryBookWithdrawals,
  currentDiscoveryBookWithdrawalCoverage,
  discoveryBookWithdrawalScope,
} from '../../src/semantic/public-filter-discovery-book-withdrawals.ts';
import { retainDiscoveryCopyIntent, settleDiscoveryBookWithdrawal } from '../../src/search/discovery-copy-intent.ts';

test('attaches an exact settled Book withdrawal to distinct guest definitions on the named parent', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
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
  const release = 'sha256:' + uid().replaceAll('-', '').repeat(2),
    root = 'b'.repeat(64),
    registration = uid();
  const define = (label: string, grouped: boolean, pageSize = 2) => {
    const clauses = [
      { type: { in: ['schema:Book'] } },
      { statement: { property: 'schema:keywords', in: [tagged] } },
      { statement: { property: 'schema:wordCount', range: { unit: '1', gte: 100 } } },
    ];
    return encode({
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
    });
  };
  const clauses = (definition: string) =>
    encode({
      physicalTarget,
      readDefinition: definition,
      projectionGeneration: definition,
      incarnation: target.uuid,
    });
  const releaseBody = {
    types: { 'schema:Book': { bases: ['schema:CreativeWork'] } },
    properties: {
      'schema:keywords': { datatype: 'wikibase-item', targets: ['skos:Concept'], qualifiers: ['fixture:scalar'] },
      'schema:wordCount': { datatype: 'quantity' },
      'fixture:scalar': { datatype: 'quantity' },
    },
  };
  const read = async (child = childId) =>
    (
      await q(
        discoveryBookWithdrawalScope('$1::text', '$2::text', '$3::uuid', '$4::uuid', '$5::text'),
        physicalTarget,
        target.uuid,
        child,
        parent,
        clauses(child),
      )
    ).rows;
  const readRetained = async (child: string, receipt: unknown, generation = 3) =>
    (
      await q(
        currentDiscoveryBookWithdrawalCoverage('$1', '$2', '$3', '$4', '$5', '$6', '$7'),
        physicalTarget,
        target.uuid,
        child,
        parent,
        clauses(child),
        JSON.stringify(receipt),
        generation,
      )
    ).rows;
  try {
    await q('BEGIN');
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
    for (const [id, capture, n] of [
      [namedId, define('book', false), 'a'],
      [childId, define('sea log', true), 'b'],
      [wideId, define('ocean log', false, 50), 'c'],
    ]) {
      assert.equal((await q('SELECT semantic.discovery_book_view_capture($1) AS ok', capture)).rows[0].ok, true);
      await q(
        "INSERT INTO semantic.public_filter_read_definition(partition_no,read_definition,source_id,configuration,release_digest,capture_digest,capture,dependency_keys,coverage_keys) VALUES(0,$1,$2,$3,$4,$5,$6,'[]',$7)",
        id,
        source,
        configuration,
        release,
        String(n).repeat(64),
        capture,
        ['["scope","subject"]', '["domain","accounts"]'],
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
    const attach = (definition: string, newId: string, consumerRegistration: string, epoch: number) =>
      q(
        captureDiscoveryBookWithdrawals,
        physicalTarget,
        target.uuid,
        definition,
        clauses(definition),
        newId,
        clauses(definition),
        epoch,
        consumerRegistration,
        9999999999999,
      );
    await q(
      "INSERT INTO search.public_filter_observation(partition_no,observation,registration,queried,covered,expires_at,state,consumer_bootstrap) VALUES(0,$1,$2,'fixture','fixture',9999999999999,'open',$1)",
      observation,
      registration,
    );
    await q(
      "INSERT INTO search.public_filter_execution(partition_no,observation,id,execution,repair_settlement) VALUES(0,$1,'execution','fixture',$2)",
      observation,
      encode({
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
      }),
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
    await q(
      "INSERT INTO editorial.write_basis(partition_no,transaction_id,epoch,position,principal_id,principal_kind) VALUES(0,$1,$2,2,'00000000-0000-0000-0000-000000000000','anonymous')",
      transaction,
      epoch,
    );
    await q(
      "INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,visibility,security_revision) VALUES (0,$1,'schema:Book',$2,'hidden',1),(1,$3,'skos:Concept',$2,'visible',0)",
      withdrawn,
      transaction,
      tagged,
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
    for (const id of [namedId, childId, wideId]) {
      const [proof] = await read(id);
      assert.equal(proof?.job, parent);
      assert.equal(proof.status, 'settled');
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
          tags: [tagged],
        },
      ]);
    }
    const wrong = uid();
    assert.equal((await attach(childId, wrong, wideId, epoch)).rows[0]?.bootstrap, null);
    assert.equal((await q('SELECT 1 FROM semantic.public_filter_bootstrap WHERE bootstrap=$1', wrong)).rowCount, 0);
    let lastReceipt: unknown;
    for (const child of [childId, wideId]) {
      const lease = uid();
      const {
        rows: [attached],
      } = await attach(child, lease, child, epoch);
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
      assert.equal((await readRetained(child, lastReceipt))[0]?.job, parent);
      assert.deepEqual(await readRetained(child, lastReceipt, 2), []);
    }
    // Exercise the release shape check independently of the pointer and identity checks.
    await q('SAVEPOINT item_qualifier');
    await q(
      `UPDATE semantic.definition_release
       SET body=jsonb_set(body,'{properties,fixture:scalar,datatype}','"wikibase-item"') WHERE (route,digest)=(0,$1)`,
      release,
    );
    assert.deepEqual(await read(), []);
    await q('ROLLBACK TO item_qualifier');
    await q(
      'INSERT INTO semantic.redirect(route,subject_id,sequence,target,recorded_transaction_id) VALUES(1,$1,1,$2,$3)',
      tagged,
      withdrawn,
      transaction,
    );
    assert.deepEqual(await read(), []);
    const redirected = uid();
    assert.equal((await attach(childId, redirected, childId, epoch)).rowCount, 0);
    assert.deepEqual(await readRetained(wideId, lastReceipt), []);
  } finally {
    await q('ROLLBACK');
    await client.end();
  }
});
