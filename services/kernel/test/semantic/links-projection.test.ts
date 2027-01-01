import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { CREDIT_HOLDER_REFRESH, LINKS_PROJECTED, LINKS_VISIBILITY_CHANGED, SUBJECT_REVISED } from '../../src/semantic/events.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import readSource from '../../src/semantic/effect-source.sql';
import { applyRelationProjection, LINKS_CONSUMER, linkProjection } from '../../src/semantic/links.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import deleteMovedAgentLinks from '../../src/semantic/account-agent-reversal-delete-links.sql';
import { runSemanticCopyCommand } from '../../src/semantic/erasure-producer.ts';
import listInboundKeyReemit from '../../src/semantic/list-inbound-key-reemit.sql';
import listOutboundKeyReemit from '../../src/semantic/list-outbound-key-reemit.sql';
import readOutboundForTargetReemit from '../../src/semantic/read-outbound-for-target-reemit.sql';
import { linkCursor } from '../../src/semantic/link-cursor.ts';
import { linkPageBinding } from '../../src/semantic/link-page-binding.ts';
import { linkScanLimit, linkWindow, type LinkKey } from '../../src/semantic/link-window.ts';
import listOutboundPage from '../../src/semantic/list-outbound-links-by-property.sql';
import listInboundPage from '../../src/semantic/list-inbound-links-by-property.sql';
import upsertInboundLinks from '../../src/semantic/upsert-inbound-links.sql';
import identityInbound from '../../src/semantic/identity-epoch-mapping-inbound.sql';
import readInboundArrivals from '../../src/semantic/read-inbound-arrivals.sql';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import { openSemanticTestDatabase } from './support/database.ts';

const { pool, admin } = openSemanticTestDatabase();
configureTestReceiptKeys(pool);

const projection = linkProjection(pool);
let nextPartition = 1024 + Math.floor(Math.random() * 2048);

type Draft = { type: string; subject?: string; data: unknown };

async function append(partition: number, events: Draft[]): Promise<bigint> {
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ epoch: number; position: string }>(
      'UPDATE core.partition SET position = position + 1 WHERE partition_no = $1 RETURNING epoch, position::text',
      [partition],
    );
    const { epoch, position } = rows[0]!;
    for (const [seq, event] of events.entries()) {
      await client.query(
        `INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          partition,
          position,
          seq,
          events.length,
          epoch,
          Bun.randomUUIDv7(),
          event.type,
          event.subject ?? null,
          JSON.stringify(event.data),
        ],
      );
    }
    await client.query('COMMIT');
    return BigInt(position);
  } finally {
    client.release();
  }
}

test('coordinate delivery reads each sibling revision by its exact consumer receipt', async () => {
  const partition = nextPartition++;
  const consumer = 'semantic_book_card_publication';
  const subjects = [newId(partition * 16), newId(partition * 16 + 1)];
  const position = await append(
    partition,
    subjects.map((subject) => ({ type: SUBJECT_REVISED, subject, data: { id: subject, revision: 2, kind: 'terms' } })),
  );
  const tx = await admin.connect();
  try {
    await tx.query('BEGIN');
    const { rows } = await tx.query<{ epoch: number }>('SELECT epoch FROM core.partition WHERE partition_no=$1', [
      partition,
    ]);
    const address = { epoch: rows[0]!.epoch, partition, position };
    const source = `urn:rezics:log:${partition}.${address.epoch}`;
    for (const seq of subjects.keys()) {
      await tx.query(
        `INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id)
         VALUES($1,$2,$3,$4,$5)`,
        [partition, position, seq, consumer, effectWorkflowId(address, seq, consumer)],
      );
    }
    for (const seq of [1, 0]) {
      const input = {
        workflow_id: effectWorkflowId(address, seq, consumer),
        consumer,
        source,
        position: position.toString().padStart(19, '0'),
        event_type: SUBJECT_REVISED,
      };
      expect(await readSource.run(tx, input)).toMatchObject({
        target: subjects[seq],
        subject: subjects[seq],
        state: 'open',
      });
      expect(await readSource.run(tx, { ...input, consumer: 'semantic_erasure_locator' })).toBeNull();
      expect(await readSource.run(tx, { ...input, source: `${source}0` })).toBeNull();
      expect(await readSource.run(tx, { ...input, position: '0' + input.position })).toBeNull();
    }
  } finally {
    await tx.query('ROLLBACK');
    tx.release();
  }
});

test('both receivers seek tied installs exactly once and preserve membership through key refresh and replay', async () => {
  const partition = nextPartition++;
  const route = partition << 4;
  const target = newId(route);
  const source = newId(route + 16);
  const zero = '00000000-0000-0000-0000-000000000000';
  const first = {
    subject_id: target,
    source_subject_id: source,
    statement_id: newId(route + 16),
    context_id: GLOBAL_CONTEXT,
    property: 'schema:exampleOfWork',
    filter_value: zero,
    source_type: 'bf:Instance',
    source_revision: 1,
    source_security_revision: 0,
    source_key_revision: 1,
    source_date_version: 1,
    outbound_order: 'date',
    order_key: '1',
    present: true,
    suppressed: false,
    erasure_roles: [],
  };
  const second = { ...first, source_subject_id: newId(route + 16), statement_id: newId(route + 16) };
  async function receive(changes: (typeof first & { refresh_keys?: boolean })[], identity = false) {
    await runSemanticCopyCommand(pool, { partition, clientId: 'arrival-install-fixture' }, async (tx, transaction_id) => {
      if (identity) await tx.query(identityInbound.sql, [route, transaction_id, JSON.stringify(changes)]);
      else await upsertInboundLinks.run(tx, { route, transaction_id, changes });
      return { value: null, events: [{ type: LINKS_PROJECTED, data: { subjects: [target] } }] };
    });
  }
  const head = async () =>
    (await admin.query<{ epoch: number; position: string }>(
      'SELECT epoch, position::text FROM core.partition WHERE partition_no=$1',
      [partition],
    )).rows[0]!;
  const before = await head();
  const scan = (after = before.position, holder = zero, statement = zero, epoch = before.epoch) =>
    readInboundArrivals.run(pool, {
      route,
      subject_id: target,
      property: first.property,
      epoch,
      through: '9223372036854775807',
      after_position: after,
      after_source: holder,
      after_statement: statement,
      page_limit: 3,
    });
  await receive([
    first,
    second,
    { ...first, context_id: newId(route) },
    { ...first, filter_value: newId(route) },
    { ...first, suppressed: true, statement_id: newId(route + 16) },
  ]);
  const installed = (await head()).position;
  const tied = await scan();
  expect(tied.map((row) => row.position)).toEqual([installed, installed]);
  expect(tied.map((row) => row.subject)).toEqual([source, second.source_subject_id].sort());
  expect(await scan(installed, tied[0]!.subject, tied[0]!.statement)).toEqual(tied.slice(1));
  expect(await scan(before.position, zero, zero, before.epoch + 1)).toEqual([]);
  await receive([{ ...first, refresh_keys: true, source_date_version: 2, order_key: '0backdated' }]);
  await receive([{ ...first, source_revision: 2 }], true);
  await receive([first]);
  expect(await scan()).toEqual(tied);
  await receive([{ ...first, source_revision: 3, present: false }]);
  expect((await scan()).map((row) => row.subject)).toEqual([second.source_subject_id]);
  await receive([{ ...first, source_revision: 4 }], true);
  const restored = (await head()).position;
  expect(BigInt(restored)).toBeGreaterThan(BigInt(installed));
  expect(await scan(restored)).toMatchObject([{ subject: source, position: restored, statement: first.statement_id }]);
});

test('hidden and restored targets nominate both pages of inverse holders without public endpoint keys', async () => {
  const partition = nextPartition++;
  const home = nextPartition++;
  const route = partition * 16;
  const target = newId(route);
  const holders = Array.from({ length: 101 }, () => newId(home * 16)).sort();
  const changes = holders.map((source_subject_id) => ({
    subject_id: target, source_subject_id, statement_id: newId(home * 16),
    context_id: GLOBAL_CONTEXT, property: 'schema:author',
    filter_value: '00000000-0000-0000-0000-000000000000',
    source_type: 'schema:Book', source_revision: 1, source_security_revision: 0, source_key_revision: 1,
    outbound_order: 'name', order_key: 'author', present: true, suppressed: false, erasure_roles: [],
  }));
  await runSemanticCopyCommand(pool, { partition, clientId: 'inverse-fixture' }, async (tx, transaction_id) => {
    await upsertInboundLinks.run(tx, { route, transaction_id, changes });
    return { value: null, events: [{ type: LINKS_PROJECTED, data: { subjects: [target] } }] };
  });
  for (const visible of [false, true]) {
    const before = await admin.query<{ position: string }>('SELECT position::text FROM core.partition WHERE partition_no=$1', [home]);
    await append(partition, [{
      type: LINKS_VISIBILITY_CHANGED,
      subject: target,
      data: {
        subject: target, revision: 1, security_revision: visible ? 2 : 1,
        visible, release: 'sha256:' + 'a'.repeat(64), cursor: [],
      },
    }]);
    await projection.run(partition);
    await projection.run(partition);
    const refreshed = await admin.query<{ subject: null; history_roles: number; data: { subjects: string[] } }>(
      'SELECT subject,history_roles,data FROM core.outbox WHERE partition_no=$1 AND position>$2 AND type=$3 ORDER BY position',
      [home, before.rows[0]!.position, CREDIT_HOLDER_REFRESH],
    );
    expect(refreshed.rows).toEqual([
      { subject: null, history_roles: 0, data: { subjects: holders.slice(0, 100) } },
      { subject: null, history_roles: 0, data: { subjects: holders.slice(100) } },
    ]);
  }
});

test("a batch's link changes apply out of order and twice and keep the newest state", async () => {
  const sourcePartition = nextPartition++;
  const targetPartition = nextPartition++;
  const sourceRoute = sourcePartition << 4;
  const targetRoute = targetPartition << 4;
  const sourceId = newId(sourceRoute);
  const targetId = newId(targetRoute);
  const statementA = newId(sourceRoute);
  const statementB = newId(sourceRoute);
  const statementC = newId(sourceRoute);
  expect(partitionOf(sourceRoute)).toBe(sourcePartition);
  expect(partitionOf(targetRoute)).toBe(targetPartition);

  const changed = (
    revision: number,
    changes: { property: string; statement: string; target: string; present: boolean }[],
  ) => ({
    type: 'com.rezics.semantic.links.changed.v1',
    subject: sourceId,
    data: { subject: sourceId, revision, security_revision: 0, changes },
  });
  const property = 'schema:exampleOfWork';
  await append(sourcePartition, [
    changed(4, [
      { property, statement: statementA, target: targetId, present: false },
      { property, statement: statementB, target: targetId, present: true },
    ]),
    { type: 'com.rezics.subject.created.v1', subject: sourceId, data: { id: sourceId } },
  ]);
  await append(sourcePartition, [
    changed(1, [
      { property, statement: statementA, target: targetId, present: true },
      { property, statement: statementC, target: targetId, present: true },
    ]),
  ]);
  await append(sourcePartition, [
    changed(3, [
      { property, statement: statementB, target: targetId, present: false },
      { property, statement: statementC, target: targetId, present: true },
    ]),
  ]);

  const applied = await projection.run(sourcePartition);
  expect(applied.status).toBe('read');
  const read = async () => {
    const { rows } = await admin.query<{
      statement_id: string;
      source_revision: number;
      present: boolean;
      recorded_transaction_id: string;
    }>(
      `SELECT statement_id::text, source_revision, present, recorded_transaction_id::text
       FROM semantic.inbound_link WHERE subject_id = $1 ORDER BY statement_id`,
      [targetId],
    );
    return rows;
  };
  const expected = [
    { statement_id: statementA, source_revision: 4, present: false },
    { statement_id: statementB, source_revision: 4, present: true },
    { statement_id: statementC, source_revision: 3, present: true },
  ].sort((left, right) => (left.statement_id < right.statement_id ? -1 : 1));
  const first = await read();
  expect(
    first.map(({ statement_id, source_revision, present }) => ({ statement_id, source_revision, present })),
  ).toEqual(expected);
  const transactions = first.map((row) => row.recorded_transaction_id);

  const again = await projection.run(sourcePartition);
  expect(again).toMatchObject({ status: 'read', envelopes: 0 });
  expect((await read()).map((row) => row.recorded_transaction_id)).toEqual(transactions);

  await admin.query(
    `UPDATE core.consumer_checkpoint SET epoch = NULL, position = 0
     WHERE consumer = $1 AND partition_no = $2`,
    [LINKS_CONSUMER, sourcePartition],
  );
  const replayed = await projection.run(sourcePartition);
  expect(replayed.status).toBe('read');
  if (replayed.status === 'read') expect(replayed.envelopes).toBeGreaterThan(0);
  const afterReplay = await read();
  expect(
    afterReplay.map(({ statement_id, source_revision, present }) => ({ statement_id, source_revision, present })),
  ).toEqual(expected);
  expect(afterReplay.map((row) => row.recorded_transaction_id)).toEqual(transactions);

  const projected = await admin.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM core.outbox WHERE partition_no = $1 AND type = $2',
    [targetPartition, LINKS_PROJECTED],
  );
  expect(projected.rows[0]!.count).toBe(2);
});

test('the relay writes mixed Context layers in one batch per receiver', async () => {
  const holderPartition = nextPartition++;
  const targetPartition = nextPartition++;
  const holderRoute = holderPartition << 4;
  const targetRoute = targetPartition << 4;
  const subject = newId(holderRoute);
  const target = newId(targetRoute);
  const suppressed = newId(holderRoute);
  const augmented = newId(holderRoute);
  const selected = newId(holderRoute);
  const extra = newId(holderRoute);
  const property = 'schema:author';
  const zero = '00000000-0000-0000-0000-000000000000';
  const change = {
    property,
    target,
    present: true,
    project_outbound: true,
    relation: true,
    slot_id: newId(holderRoute),
    source_type: 'schema:Book',
    filter_value: zero,
    outbound_order: 'position',
    outbound_order_key: '1',
  };
  await append(holderPartition, [
    {
      type: 'com.rezics.semantic.links.changed.v1',
      subject,
      data: {
        subject,
        revision: 1,
        security_revision: 0,
        changes: [
          { ...change, statement: selected },
          { ...change, statement: selected, context_id: suppressed, suppressed: true },
          { ...change, statement: extra, context_id: augmented },
        ],
      },
    },
  ]);

  let provenanceReads = 0;
  const result = await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, _parameters, dispatch) {
        if (sql.includes("l.store='candidate'") && sql.includes('semantic.erasure_locator')) provenanceReads++;
        return dispatch();
      },
    },
    () => projection.run(holderPartition),
  );
  expect(result).toMatchObject({ status: 'read' });
  expect(provenanceReads).toBe(2);
  const publishes = await admin.query<{ partition_no: number; count: number }>(
    `SELECT partition_no, count(*)::integer AS count FROM core.outbox
     WHERE partition_no=ANY($1::integer[]) AND type=$2 GROUP BY partition_no ORDER BY partition_no`,
    [[holderPartition, targetPartition], LINKS_PROJECTED],
  );
  expect(publishes.rows).toEqual([
    { partition_no: holderPartition, count: 1 },
    { partition_no: targetPartition, count: 1 },
  ]);
  for (const [context_id, want] of [
    [GLOBAL_CONTEXT, [selected]],
    [suppressed, []],
    [augmented, [selected, extra].sort()],
  ] as const) {
    const parameters = {
      context_id,
      property,
      filter_value: zero,
      after_order: '',
      after_statement: zero,
      page_limit: 3,
    };
    const forward = await listOutboundPage.run(pool, {
      ...parameters,
      route: holderRoute,
      subject_id: subject,
      after_target: zero,
    });
    const inverse = await listInboundPage.run(pool, {
      ...parameters,
      mutable_order: false,
      route: targetRoute,
      subject_id: target,
      after_source: zero,
    });
    expect(forward.filter((row) => !row.suppressed).map((row) => row.statement)).toEqual([...want]);
    expect(inverse.filter((row) => !row.suppressed).map((row) => row.statement)).toEqual([...want]);
  }
  const counts = await admin.query<{ forward: number; inverse: number }>(
    `SELECT (SELECT value::integer FROM semantic.outbound_link_count WHERE route=$1 AND subject_id=$2
       AND property=$3 AND filter_value=$4) AS forward,
     (SELECT value::integer FROM semantic.inbound_link_count WHERE route=$5 AND subject_id=$6
       AND property=$3 AND filter_value=$4) AS inverse`,
    [holderRoute, subject, property, zero, targetRoute, target],
  );
  expect(counts.rows).toEqual([{ forward: 1, inverse: 1 }]);

  const receipt = {
    route: targetRoute,
    receipt_id: randomUUID(),
    account_id: newId(targetRoute),
    survivor: target,
    moved_from: newId(targetRoute),
    links: [GLOBAL_CONTEXT, suppressed].map((context_id) => ({
      context_id,
      property,
      source_subject_id: subject,
      statement_id: selected,
      filter_value: zero,
    })),
  };
  const receiver = { partition: targetPartition, clientId: 'mixed-context-reversal-fixture' };
  await runSemanticCopyCommand(pool, receiver, async (tx) => {
    for (const link of receipt.links)
      await tx.query(
        `INSERT INTO semantic.account_agent_moved_link
         (route,receipt_id,account_id,survivor,moved_from,property,source_subject_id,statement_id,filter_value,context_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          targetRoute,
          receipt.receipt_id,
          receipt.account_id,
          target,
          receipt.moved_from,
          link.property,
          link.source_subject_id,
          link.statement_id,
          link.filter_value,
          link.context_id,
        ],
      );
    return { value: null, events: [{ type: LINKS_PROJECTED, data: { subjects: [target] } }] };
  });
  for (let replay = 0; replay < 2; replay++) {
    await runSemanticCopyCommand(pool, receiver, async (tx) => {
      await deleteMovedAgentLinks.run(tx, receipt);
      return { value: null, events: [{ type: LINKS_PROJECTED, data: { subjects: [target] } }] };
    });
    const remaining = await admin.query(
      `SELECT context_id::text AS context FROM semantic.inbound_link
       WHERE route=$1 AND subject_id=$2 AND source_subject_id=$3 AND present`,
      [targetRoute, target, subject],
    );
    expect(remaining.rows).toEqual([{ context: augmented }]);
    const receipts = await admin.query(
      `SELECT bool_and(reversed) AS reversed, count(*)::integer AS keys
       FROM semantic.account_agent_moved_link WHERE route=$1 AND receipt_id=$2`,
      [targetRoute, receipt.receipt_id],
    );
    expect(receipts.rows).toEqual([{ reversed: true, keys: 2 }]);
    const global = await admin.query(
      `SELECT value::integer AS value FROM semantic.inbound_link_count
       WHERE route=$1 AND subject_id=$2 AND property=$3 AND filter_value=$4`,
      [targetRoute, target, property, zero],
    );
    expect(global.rows).toEqual([{ value: 0 }]);
  }
});

test('one Context membership survives reordering, endpoint replacement and replay after removal', async () => {
  const sourcePartition = nextPartition++;
  const route = sourcePartition << 4;
  const source = newId(route);
  const globalTarget = newId(route);
  const oldContextTarget = newId(route);
  const staleTarget = newId(route);
  const context = newId(route);
  const statement = newId(route);
  const slot = newId(route);
  const property = 'schema:exampleOfWork';
  const filter = '00000000-0000-0000-0000-000000000000';
  const transaction = () => Bun.randomUUIDv7();
  await admin.query(
    `INSERT INTO semantic.context(route,context_id,kind,labels,recorded_transaction_id)
     VALUES($1,$2,'community','{"en":"Mirror Context"}',$3)`,
    [route, context, transaction()],
  );
  await admin.query(
    `INSERT INTO semantic.outbound_link(
       route,subject_id,context_id,property,filter_value,order_key,target_subject_id,statement_id,slot_id,
       relation,source_type,source_order_key,outbound_order,source_revision,source_security_revision,
       target_revision,target_type,value,present,suppressed,recorded_transaction_id
     ) VALUES
       ($1,$2,$3,$4,$5,'0base',$6,$7,$8,true,'schema:Book','0source','position',1,0,1,'schema:Book','value',true,false,$9),
       ($1,$2,$10,$4,$5,'0context',$11,$7,$8,true,'schema:Book','0source','position',1,0,1,'schema:Book','value',true,false,$9)`,
    [
      route,
      source,
      GLOBAL_CONTEXT,
      property,
      filter,
      globalTarget,
      statement,
      slot,
      transaction(),
      context,
      oldContextTarget,
    ],
  );
  await admin.query(
    `INSERT INTO semantic.outbound_link_count(route,subject_id,property,filter_value,value)
     VALUES($1,$2,$3,$4,1)`,
    [route, source, property, filter],
  );
  const change = (revision: number, target: string, order: string, present = true) => ({
    type: 'com.rezics.semantic.links.changed.v1',
    subject: source,
    data: {
      subject: source,
      revision,
      security_revision: 0,
      changes: [
        {
          context_id: context,
          property,
          statement,
          target,
          present,
          project_outbound: true,
          relation: true,
          slot_id: slot,
          outbound_order: 'position',
          outbound_order_key: order,
          source_type: 'schema:Book',
          order_key: '0source',
          filter_value: filter,
        },
      ],
    },
  });
  const readRows = async () => {
    const { rows } = await admin.query(
      `SELECT context_id::text, target_subject_id::text, order_key, present, source_revision,
              recorded_transaction_id::text
       FROM semantic.outbound_link WHERE route=$1 AND subject_id=$2 AND statement_id=$3
       ORDER BY context_id, order_key, target_subject_id`,
      [route, source, statement],
    );
    return rows;
  };
  const globalCount = async () => {
    const { rows } = await admin.query(
      `SELECT value::integer AS value FROM semantic.outbound_link_count
       WHERE route=$1 AND subject_id=$2 AND property=$3 AND filter_value=$4`,
      [route, source, property, filter],
    );
    return rows[0]?.value;
  };

  await append(sourcePartition, [change(5, oldContextTarget, '0new-context')]);
  const applied = await projection.run(sourcePartition);
  expect(applied.status).toBe('read');
  expect(await globalCount()).toBe(1);
  let rows = await readRows();
  expect(
    rows.map(({ context_id, target_subject_id, order_key, present }) => ({
      context_id,
      target_subject_id,
      order_key,
      present,
    })),
  ).toEqual([
    { context_id: GLOBAL_CONTEXT, target_subject_id: globalTarget, order_key: '0base', present: true },
    { context_id: context, target_subject_id: oldContextTarget, order_key: '0new-context', present: true },
  ]);

  await append(sourcePartition, [change(4, staleTarget, '0stale')]);
  await projection.run(sourcePartition);
  rows = await readRows();
  expect(rows.some((row) => row.target_subject_id === staleTarget)).toBe(false);
  expect(await globalCount()).toBe(1);

  await admin.query(
    `UPDATE core.consumer_checkpoint SET epoch=NULL, position=0
     WHERE consumer=$1 AND partition_no=$2`,
    [LINKS_CONSUMER, sourcePartition],
  );
  await projection.run(sourcePartition);
  rows = await readRows();
  expect(rows.find((row) => row.order_key === '0new-context')).toMatchObject({
    present: true,
    source_revision: 5,
  });
  expect(await globalCount()).toBe(1);

  // A target-sorted diff can put the positive first and split the old inverse
  // removal into the next event of the same envelope.
  const replacement = newId(route);
  await append(sourcePartition, [
    change(6, replacement, '0context'),
    change(6, oldContextTarget, '0new-context', false),
  ]);
  await projection.run(sourcePartition);
  rows = await readRows();
  expect(rows.filter((row) => row.context_id === context)).toMatchObject([
    { target_subject_id: replacement, order_key: '0context', present: true, source_revision: 6 },
  ]);
  const inverses = await admin.query(
    `SELECT subject_id::text, present FROM semantic.inbound_link
     WHERE route=$1 AND source_subject_id=$2 AND context_id=$3 AND statement_id=$4 ORDER BY present`,
    [route, source, context, statement],
  );
  expect(inverses.rows).toEqual([
    { subject_id: oldContextTarget, present: false },
    { subject_id: replacement, present: true },
  ]);

  await append(sourcePartition, [change(7, replacement, '0context', false)]);
  await projection.run(sourcePartition);
  await append(sourcePartition, [change(6, oldContextTarget, '0late')]);
  await projection.run(sourcePartition);
  rows = await readRows();
  expect(rows.filter((row) => row.context_id === context)).toMatchObject([
    { target_subject_id: replacement, order_key: '0context', present: false, source_revision: 7 },
  ]);
  const first = change(8, replacement, '0first');
  const conflict = change(8, oldContextTarget, '0other');
  const conflictingBatch = () => applyRelationProjection(pool, [{ position: 1n, events: [first, conflict] }]);
  await expect(conflictingBatch()).rejects.toThrow('Conflicting outbound membership values');
  conflict.data.changes[0]!.slot_id = newId(route);
  await expect(conflictingBatch()).rejects.toThrow('Outbound membership cannot change slot');
  expect(await readRows()).toEqual(rows);
  expect(await globalCount()).toBe(1);
});

test('holder key source pages preserve payloads and every filter and Context cursor component', async () => {
  const route = nextPartition++ << 4;
  const subject = newId(route);
  const target = newId(route);
  const context = newId(route);
  const nil = '00000000-0000-0000-0000-000000000000';
  await admin.query(
    `INSERT INTO semantic.context(route,context_id,kind,labels,recorded_transaction_id)
     VALUES($1,$2,'community','{"en":"Source page Context"}',$3)`,
    [route, context, Bun.randomUUIDv7()],
  );
  const rows = Array.from({ length: 55 }, (_, index) => {
    const statement = newId(route);
    const slot = newId(route);
    return [nil, newId(route)].flatMap((filter) =>
      [GLOBAL_CONTEXT, context].map((contextId) => ({
        context_id: contextId,
        suppressed: contextId === context,
        property: index % 2 ? 'schema:author' : 'schema:translator',
        statement_id: statement,
        slot_id: slot,
        target: index % 3 ? target : null,
        character_target: null,
        filter_value: filter,
        order_key: `0${55 - index}`,
        relation: true,
        source_type: 'schema:Book',
        source_order_key: '0holder',
        outbound_order: index % 2 ? 'name' : 'position',
        source_revision: 3,
        source_security_revision: '2',
        target_revision: 4,
        target_type: index % 3 ? 'schema:Person' : '',
        external: null,
        value: index % 3 ? 'value' : 'somevalue',
      })),
    );
  }).flat();
  const tuple = (row: (typeof rows)[number]) => [
    row.property,
    row.target ?? nil,
    row.statement_id,
    row.filter_value,
    row.context_id,
  ];
  rows.sort((left, right) => {
    const a = tuple(left);
    const b = tuple(right);
    for (let index = 0; index < a.length; index++) {
      if (a[index]! < b[index]!) return -1;
      if (a[index]! > b[index]!) return 1;
    }
    return 0;
  });
  const insert = `INSERT INTO semantic.outbound_link
       (route,subject_id,context_id,suppressed,property,filter_value,order_key,target_subject_id,statement_id,slot_id,
        relation,source_type,source_order_key,outbound_order,source_revision,source_security_revision,target_revision,
        target_type,external,value,present,recorded_transaction_id)
     SELECT $1,$2,r.context_id,r.suppressed,r.property,r.filter_value,r.order_key,COALESCE(r.target,$4::uuid),
            r.statement_id,r.slot_id,r.relation,r.source_type,r.source_order_key,r.outbound_order,r.source_revision,
            r.source_security_revision,r.target_revision,r.target_type,r.external,r.value,true,$5
     FROM jsonb_to_recordset($3::jsonb) r(context_id uuid,suppressed boolean,property text,filter_value uuid,
       order_key text,target uuid,statement_id uuid,slot_id uuid,relation boolean,source_type text,
       source_order_key text,outbound_order text,source_revision integer,source_security_revision bigint,
       target_revision integer,target_type text,external text,value text)`;
  await admin.query(insert, [route, subject, JSON.stringify(rows), nil, Bun.randomUUIDv7()]);
  // A target page may see the higher route first. A mismatched route must never borrow a matching holder.
  const seed = rows.find((row) => row.target === target && row.filter_value !== nil && row.context_id === context)!;
  const other = newId(route + 1);
  const peer = { ...seed, statement_id: newId(route + 1), slot_id: newId(route + 1) };
  await admin.query(insert, [route + 1, other, JSON.stringify([peer]), nil, Bun.randomUUIDv7()]);
  const key = {
    route,
    route_order: 1,
    subject_id: subject,
    context_id: context,
    property: seed.property,
    statement_id: seed.statement_id,
    filter_value: seed.filter_value,
  };
  const resolved = await readOutboundForTargetReemit.run(pool, {
    links: [
      key,
      { ...key, route: route + 1, route_order: 0 },
      { ...key, route: route + 1, route_order: 0, subject_id: other, statement_id: peer.statement_id },
    ],
  });
  expect(resolved.map((row) => [row.subject_id, row.statement_id, row.context_id, row.filter_value])).toEqual([
    [other, peer.statement_id, context, seed.filter_value],
    [subject, seed.statement_id, context, seed.filter_value],
  ]);
  // Exercise the nil target, filter and Context ties as well as the native 100-row continuation boundary.
  for (const after of [-1, 0, 1, 99, 199, 219]) {
    const cursor = after < 0 ? ['', nil, nil, nil, nil] : tuple(rows[after]!);
    const input = {
      route,
      subject_id: subject,
      after_property: cursor[0]!,
      after_target: cursor[1]!,
      after_statement: cursor[2]!,
      after_filter: cursor[3]!,
      after_context: cursor[4]!,
    };
    for (const cause of ['type', 'name', 'date']) {
      const page = await listOutboundKeyReemit.run(pool, { ...input, cause });
      const remaining = rows.slice(after + 1).filter((row) => cause === 'type' || row.outbound_order === cause);
      expect(page).toEqual(remaining.slice(0, 101));
    }
  }
});

test('a split name refresh charges the suppressed Global key only to the raw window in both directions', async () => {
  const route = nextPartition++ << 4;
  const context = newId(route);
  const nil = '00000000-0000-0000-0000-000000000000';
  const property = 'schema:keywords';
  const budget = linkScanLimit(1);
  const peers = () => Array.from({ length: 102 + budget }, () => newId(route)).sort();
  const holders = peers();
  const targets = peers();
  const h = holders[99]!;
  const x = targets[99]!;
  await admin.query(
    `INSERT INTO semantic.context(route,context_id,kind,labels,recorded_transaction_id)
     VALUES ($1,$2,'community','{"en":"Split refresh"}',$3)`,
    [route, context, randomUUID()],
  );

  // H → X is the intersection of two stars. Simulate both independent Z → A cuts.
  // Maintenance orders by UUID, so the 99 earlier peers sort first there and last on display.
  const edge = (source: string, target: string, index: number) => {
    const statement = newId(route);
    const slot = newId(route);
    const copy = (layer: string, key: string, suppressed: boolean, present = true) => ({
      source,
      target,
      statement,
      slot,
      layer,
      suppressed,
      present,
      holder_key: source === h && target !== x ? '0a' : key,
      target_key: target === x && source !== h ? '0a' : key,
    });
    if (index < 99) return [copy(GLOBAL_CONTEXT, '0zz', false)];
    if (index === 99) return [copy(GLOBAL_CONTEXT, '0a', false), copy(context, '0z', true)];
    // The other A has only a local tombstone. A positive override wins at its own key.
    if (index === 100) return [copy(GLOBAL_CONTEXT, '0a', false), copy(context, '0z', false, false)];
    if (index === 101) return [copy(GLOBAL_CONTEXT, '0zb', false), copy(context, '0za', false)];
    return [copy(GLOBAL_CONTEXT, '00', false), copy(context, '00', true)];
  };
  const seed = async (start: number, end: number) => {
    const rows = [];
    for (let i = start; i < end; i++) {
      rows.push(...edge(h, targets[i]!, i));
      if (i !== 99) rows.push(...edge(holders[i]!, x, i));
    }
    await admin.query(
      `WITH inserted AS (
         INSERT INTO semantic.outbound_link(route,subject_id,context_id,property,filter_value,order_key,
           target_subject_id,statement_id,slot_id,relation,source_type,source_order_key,outbound_order,
           source_revision,target_type,value,suppressed,present,recorded_transaction_id)
         SELECT $1,r.source,r.layer,$2,$3,r.target_key,r.target,r.statement,r.slot,true,'schema:Book',
                r.holder_key,'name',1,'skos:Concept','value',r.suppressed,r.present,$4
         FROM jsonb_to_recordset($5::jsonb) r(source uuid,target uuid,layer uuid,statement uuid,slot uuid,
           holder_key text,target_key text,suppressed boolean,present boolean)
         RETURNING *
       )
       INSERT INTO semantic.inbound_link(route,subject_id,context_id,property,filter_value,order_key,
         source_subject_id,statement_id,source_revision,source_type,outbound_order,suppressed,present,recorded_transaction_id)
       SELECT route,target_subject_id,context_id,property,filter_value,source_order_key,subject_id,statement_id,
              source_revision,source_type,outbound_order,suppressed,present,recorded_transaction_id FROM inserted`,
      [route, property, nil, randomUUID(), JSON.stringify(rows)],
    );
  };
  await seed(0, 102);
  const seek = { route, cause: 'name', after_property: '', after_statement: nil, after_filter: nil, after_context: nil };
  const outbound = await listOutboundKeyReemit.run(pool, { ...seek, subject_id: h, after_target: nil });
  const inbound = await listInboundKeyReemit.run(pool, { ...seek, subject_id: x, after_source: nil });
  const split = outbound[99]!.statement_id!;
  const boundary = [
    [GLOBAL_CONTEXT, split],
    [context, split],
  ];
  expect(outbound.slice(99).map((r) => [r.context_id, r.statement_id])).toEqual(boundary);
  expect(inbound.slice(99).map((r) => [r.context_id, r.statement])).toEqual(boundary);

  const read = async (inverse: boolean, after: LinkKey = ['', nil, nil]) => {
    const parameters = {
      route,
      context_id: context,
      property,
      filter_value: nil,
      after_order: after[0],
      after_statement: after[2],
      page_limit: budget + 1,
    };
    const raw = inverse
      ? await listInboundPage.run(pool, { ...parameters, subject_id: x, after_source: after[1], mutable_order: true })
      : await listOutboundPage.run(pool, { ...parameters, subject_id: h, after_target: after[1] });
    const rows = raw.map((row) => ({
      key: [row.order_key, 'subject' in row ? row.subject : row.target, row.statement] as LinkKey,
      suppressed: row.suppressed === true,
    }));
    return { raw: rows, ...linkWindow(rows, [], (row) => row.key, budget, 1) };
  };
  for (const inverse of [false, true]) {
    const ids = inverse ? holders : targets;
    const first = await read(inverse);
    expect(first.raw.slice(0, 5).map(({ key, suppressed }) => [key[0], key[1], suppressed])).toEqual([
      ['0a', ids[99]!, true],
      ['0a', ids[100]!, false],
      ['0z', ids[99]!, true],
      ['0za', ids[101]!, false],
      ['0zb', ids[101]!, true],
    ]);
    expect(first.rows.map((r) => r.key[1])).toEqual([ids[100]!]);
    expect(first.next?.key).toEqual(['0z', ids[99]!, split]);
  }

  // A full raw window of settled suppressions still requires a continuation.
  await seed(102, targets.length);
  for (const inverse of [false, true]) {
    const first = await read(inverse);
    expect(first.rows).toEqual([]);
    expect(first.capped).toBe(true);
    expect(first.next?.key).toEqual(first.raw[budget - 1]!.key);
    // The old Context key lies beyond the merged limit, even for the lookahead.
    expect(first.raw[budget]!.suppressed).toBe(true);
    const resumed = await read(inverse, first.next!.key);
    expect(resumed.raw[0]).toEqual(first.raw[budget]);
    expect(resumed.rows.map((r) => r.key[1])).toEqual([(inverse ? holders : targets)[100]!]);
  }
});

test('native relation seeks merge equal keys, skip suppressions and exhaust every cursor and filter', async () => {
  const route = nextPartition++ << 4;
  const anchor = newId(route);
  const context = newId(route);
  const otherContext = newId(route);
  const nil = '00000000-0000-0000-0000-000000000000';
  const filter = newId(route);
  await admin.query(
    `INSERT INTO semantic.context(route,context_id,kind,labels,recorded_transaction_id)
     SELECT $1,context,'community','{"en":"Seek Context"}',$3 FROM unnest($2::uuid[]) context`,
    [route, [context, otherContext], randomUUID()],
  );
  const keys = Array.from({ length: 70 }, (_, index) => ({
    // Include byte-sensitive order, nil targets, equal order/target ties and statement tie breakers.
    order: index < 40 ? '0A' : index < 60 ? '0a' : '0é',
    target: index < 40 ? nil : newId(route),
    source: anchor,
    statement: newId(route),
    slot: newId(route),
  }));
  const rows = keys.flatMap((key, index) =>
    (index % 7 ? [nil, filter] : [nil]).flatMap((filterValue) =>
      [GLOBAL_CONTEXT, context, otherContext].map((contextId) => ({
        ...key,
        context: contextId,
        filter: filterValue,
        // Several complete raw windows can precede the first visible key.
        suppressed: contextId !== GLOBAL_CONTEXT && index < 35,
        // Interleave Context-only and Global-only keys after the suppression prefix, plus a local tombstone.
        present:
          contextId === context
            ? index !== 36 && (index < 40 || index % 5 !== 0)
            : contextId !== GLOBAL_CONTEXT || index < 40 || index % 6 !== 0,
        type: contextId === context ? 'schema:Person' : 'schema:Book',
        value: key.target === nil ? 'somevalue' : 'value',
      })),
    ),
  );
  await admin.query(
    `INSERT INTO semantic.outbound_link(route,subject_id,context_id,property,filter_value,order_key,
      target_subject_id,statement_id,slot_id,relation,source_revision,source_security_revision,
      target_revision,target_type,value,suppressed,present,recorded_transaction_id)
     SELECT $1,$2,r.context,'schema:author',r.filter,r.order,r.target,r.statement,r.slot,true,1,0,0,
            r.type,r.value,r.suppressed,r.present,$4
     FROM jsonb_to_recordset($3::jsonb) r(context uuid,filter uuid,"order" text,target uuid,statement uuid,
       slot uuid,type text,value text,suppressed boolean,present boolean)`,
    [route, anchor, JSON.stringify(rows), randomUUID()],
  );
  await admin.query(
    `INSERT INTO semantic.inbound_link(route,subject_id,context_id,property,filter_value,order_key,
      source_subject_id,statement_id,source_revision,source_type,suppressed,present,recorded_transaction_id)
     SELECT $1,$2,r.context,'schema:author',r.filter,r.order,r.source,r.statement,1,r.type,
            r.suppressed,r.present,$4
     FROM jsonb_to_recordset($3::jsonb) r(context uuid,filter uuid,"order" text,source uuid,statement uuid,
       type text,suppressed boolean,present boolean)`,
    [route, anchor, JSON.stringify(rows), randomUUID()],
  );
  // Non-relations can spend a raw slot but must never become admitted candidates.
  await admin.query(
    `INSERT INTO semantic.outbound_link(route,subject_id,property,filter_value,order_key,target_subject_id,statement_id,
       slot_id,relation,source_revision,value,present,recorded_transaction_id)
     VALUES($1,$2,'schema:author',$3,'',$3,$4,$4,false,1,'somevalue',true,$5),
           ($1,$2,'schema:translator',$3,'',$3,$4,$4,true,1,'somevalue',true,$5)`,
    [route, anchor, nil, newId(route), randomUUID()],
  );
  for (const direction of ['outbound', 'inbound'] as const) {
    const tuple = (row: (typeof rows)[number]) => [
      row.order,
      direction === 'outbound' ? row.target : row.source,
      row.statement,
    ];
    const compare = (a: readonly string[], b: readonly string[]) => {
      for (let index = 0; index < a.length; index++) {
        const order = Buffer.compare(Buffer.from(a[index]!), Buffer.from(b[index]!));
        if (order) return order;
      }
      return 0;
    };
    for (const selectedContext of [GLOBAL_CONTEXT, context]) {
      for (const filterValue of [nil, filter]) {
        const selected = new Map<string, (typeof rows)[number]>();
        for (const row of rows) {
          if (!row.present || row.filter !== filterValue || ![GLOBAL_CONTEXT, selectedContext].includes(row.context))
            continue;
          const key = JSON.stringify(tuple(row));
          if (row.context === selectedContext || !selected.has(key)) selected.set(key, row);
        }
        const visible = [...selected.values()]
          .filter((row) => row.context === GLOBAL_CONTEXT || !row.suppressed)
          .sort((a, b) => compare(tuple(a), tuple(b)));
        const boundaries = [['', nil, nil], ...keys.map((key) => tuple({ ...rows[0]!, ...key })), ['~', nil, nil]];
        for (const after of boundaries) {
          for (const pageLimit of [1, 2, 26, 80]) {
            const parameters = {
              route,
              subject_id: anchor,
              context_id: selectedContext,
              property: 'schema:author',
              filter_value: filterValue,
              after_order: after[0]!,
              after_statement: after[2]!,
              page_limit: linkScanLimit(pageLimit) + 1,
            };
            const raw =
              direction === 'outbound'
                ? await listOutboundPage.run(pool, { ...parameters, after_target: after[1]! })
                : await listInboundPage.run(pool, { ...parameters, after_source: after[1]!, mutable_order: false });
            const page = raw
              .filter((row) => !row.suppressed)
              .slice(0, pageLimit)
              .map(({ suppressed: _, ...row }) => row);
            const expected = visible
              .filter((row) => compare(tuple(row), after) > 0)
              .slice(0, pageLimit)
              .map((row) => ({
                property: 'schema:author',
                statement: row.statement,
                type: row.type,
                order_key: row.order,
                ...(direction === 'outbound'
                  ? { slot: row.slot, target: row.target === nil ? null : row.target, external: null, value: row.value }
                  : { subject: row.source }),
              }));
            expect<unknown>({ direction, selectedContext, filterValue, after, pageLimit, page }).toEqual({
              direction,
              selectedContext,
              filterValue,
              after,
              pageLimit,
              page: expected,
            });
          }
        }
      }
    }
  }
}, 60_000);

test('a compact suppressed boundary requires the same reader, grant and exact projected key', async () => {
  const route = nextPartition++ << 4;
  const subject = newId(route);
  const source = newId(route);
  const context = newId(route);
  const statement = newId(route);
  const order = '0' + '界'.repeat(256);
  const property = 'ex:' + 'p'.repeat(120);
  const inserted = await admin.query<{ locator: string }>(
    `INSERT INTO semantic.inbound_link(route,subject_id,context_id,property,order_key,source_subject_id,
        statement_id,source_revision,present,suppressed,recorded_transaction_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,1,true,true,$8) RETURNING erasure_key::text AS locator`,
    [route, subject, context, property, order, source, statement, randomUUID()],
  );
  const ring = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(6)]]) };
  const binding = linkPageBinding('in', { subject, context, property }, [], null);
  const owner = { viewer_account: newId(route), viewer_moderator: false };
  const cursor = linkCursor(ring, binding, owner, 1);
  const token = await cursor.write([order, source, statement]);
  expect(token.length).toBeLessThanOrEqual(360);
  const client = await pool.connect();
  try {
    expect(await cursor.read(client, token)).toEqual([order, source, statement]);
    const all = linkCursor(ring, linkPageBinding('in', { subject, context, property: null }, [], null), owner, 1);
    const cross = await all.write([property, source, statement], inserted.rows[0]!.locator);
    expect(await all.read(client, cross)).toEqual([property, source, statement]);
    for (const other of [{ ...owner, viewer_account: newId(route) }, { ...owner, viewer_moderator: true }]) {
      await expect(linkCursor(ring, binding, other, 1).read(client, token)).rejects.toMatchObject({ reason: 'invalid' });
    }
    await admin.query(
      `UPDATE semantic.inbound_link SET order_key = '1'
       WHERE route = $1 AND subject_id = $2 AND context_id = $3 AND statement_id = $4`,
      [route, subject, context, statement],
    );
    await expect(cursor.read(client, token)).rejects.toMatchObject({ reason: 'stale' });
    // A property-ordered page is independent of this within-property reorder.
    expect(await all.read(client, cross)).toEqual([property, source, statement]);
  } finally {
    client.release();
  }
});
