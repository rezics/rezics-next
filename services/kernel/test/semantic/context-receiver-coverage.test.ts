import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Static } from 'typebox';
import { bundledRelease } from '@rezics/definitions/bundled';
import { runCommand } from '../../src/command/command.ts';
import { readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { SubjectProjectionPreparingError } from '../../src/semantic/contract/subject-errors.ts';
import { LINK_KEYS_CHANGED, LINKS_CHANGED, LINKS_PROJECTED, SEMANTIC_EVENTS } from '../../src/semantic/events.ts';
import { applyRelationProjection, listSubjectLinks } from '../../src/semantic/links.ts';
import {
  armRelationReceiver,
  relationReceiverCurrent,
  relationReceiverMemberships,
  RelationReceiverStaleError,
  settleRelationReceiver,
} from '../../src/semantic/relation-receiver-coverage.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../../src/semantic/contract/subject-values.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import { createDeletionFixture } from './support/deletion-fixture.ts';

const f = await createDeletionFixture();
configureTestReceiptKeys(f.admin);
beforeAll(f.setup);
afterAll(f.close);

test('community ordered reads withhold armed ranges until the current receiver settles', async () => {
  async function create(type: string, label: string, statements?: Record<string, unknown[]>) {
    const result = await f.call('POST', '/v1/subjects', 'owner', {
      type,
      labels: { en: label },
      ...(statements ? { statements } : {}),
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    return result.body.subject.id as string;
  }

  const person = await f.person();
  const empty = await f.person();
  const work = await create('schema:Book', 'Receiver coverage work', {
    'schema:author': [f.snak('schema:author', person)],
  });
  const publisher = await create('schema:Organization', 'Receiver coverage publisher');
  const edition = await create('bf:Instance', 'Receiver coverage edition', {
    'schema:exampleOfWork': [f.snak('schema:exampleOfWork', work)],
    'schema:publisher': [f.snak('schema:publisher', publisher)],
  });
  const created = await f.call('POST', '/v1/contexts', 'owner', { labels: { en: 'Receiver coverage' } });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const context = created.body.context.id as string;

  const outbound = { route: routeOf(work)!, subject: work, inbound: false, property: 'schema:author' };
  const inbound = { route: routeOf(person)!, subject: person, inbound: true, property: 'schema:author' };
  const missingMirror = { ...inbound, route: routeOf(empty)!, subject: empty };
  const releaseField = { route: routeOf(edition)!, subject: edition, inbound: false, property: 'schema:publisher' };
  const rangeId = newId(outbound.route);
  async function receive(
    action: typeof armRelationReceiver | typeof settleRelationReceiver,
    range: typeof inbound,
    generation: number,
    admitted = true,
  ) {
    await runCommand(f.admin, { maintenance: true, partition: partitionOf(range.route) }, async (tx) => {
      const result = await action(tx, { id: rangeId, generation }, [range]);
      if (action === armRelationReceiver) expect(result).toBe(admitted);
      return { value: null, events: [{ type: LINKS_PROJECTED, data: { subjects: [range.subject] } }] };
    });
  }
  async function current(range: typeof inbound, generation: number) {
    return (
      await runCommand(f.admin, { maintenance: true, partition: partitionOf(range.route) }, async (tx) => ({
        value: await relationReceiverCurrent(tx, { id: rangeId, generation }, [range]),
        events: [{ type: LINKS_PROJECTED, data: { subjects: [range.subject] } }],
      }))
    ).value;
  }
  async function drain() {
    for (const subject of [work, person, empty, edition, publisher]) await f.caughtUp(subject);
  }
  const forward = `/v1/subjects/${work}/relations?property=schema:author`;
  const inverse = `/v1/subjects/${person}/links`;
  const absentInverse = `/v1/subjects/${empty}/links`;
  const detail = `/v1/subjects/${work}`;
  const cards = `/v1/subjects/${work}/links?property=schema:exampleOfWork`;
  function contextual(path: string) {
    return `${path}${path.includes('?') ? '&' : '?'}context=${context}`;
  }
  async function read(path: string, status = 200) {
    const result = await f.call('GET', path, 'owner');
    expect(result.status, JSON.stringify(result.body)).toBe(status);
    if (status === 503) expect(result.headers.get('retry-after')).toBe('1');
    return result.body;
  }

  await drain();
  expect((await read(contextual(forward))).relations).toHaveLength(1);
  expect((await read(contextual(inverse))).links).toHaveLength(1);
  expect((await read(contextual(absentInverse))).links).toEqual([]);

  await receive(armRelationReceiver, outbound, 1);
  await receive(armRelationReceiver, inbound, 1);
  await receive(armRelationReceiver, releaseField, 1);
  await receive(armRelationReceiver, missingMirror, 1);
  await drain();
  await read(contextual(forward), 503);
  await read(contextual(inverse), 503);
  await read(contextual(absentInverse), 503);
  await read(contextual(`${inverse}?property=schema:author`), 503);
  await read(contextual(detail), 503);
  expect((await read(forward)).relations).toHaveLength(1);
  expect((await read(contextual(`${inverse}?property=schema:publisher`))).links).toEqual([]);
  const pendingCard = (await read(contextual(cards))).workReleaseCards.cards.find(
    (row: { subject: string }) => row.subject === edition,
  );
  expect(pendingCard.fields['schema:publisher']).toEqual({ state: 'unavailable' });

  await receive(armRelationReceiver, inbound, 2);
  await receive(settleRelationReceiver, inbound, 1);
  expect(await current(inbound, 1)).toBe(false);
  expect(await current(inbound, 2)).toBe(true);
  await read(contextual(inverse), 503);
  await receive(settleRelationReceiver, outbound, 1);
  await receive(settleRelationReceiver, releaseField, 1);
  await receive(settleRelationReceiver, missingMirror, 1);
  await receive(settleRelationReceiver, inbound, 2);
  await receive(armRelationReceiver, inbound, 1, false);
  await receive(armRelationReceiver, inbound, 2, false);
  expect(await current(inbound, 2)).toBe(false);
  await drain();
  expect((await read(contextual(forward))).relations).toHaveLength(1);
  expect((await read(contextual(inverse))).links).toHaveLength(1);
  await read(contextual(detail));
  const settledCard = (await read(contextual(cards))).workReleaseCards.cards.find(
    (row: { subject: string }) => row.subject === edition,
  );
  expect(settledCard.fields['schema:publisher'].state).toBe('available');

  // A worker can withdraw a provisional arm while its request to this home is still in flight.
  await receive(settleRelationReceiver, missingMirror, 3);
  await receive(armRelationReceiver, missingMirror, 3, false);
  await read(contextual(absentInverse));

  // The opening snapshot predates this arm. A later native visibility pass cannot reuse its coverage.
  await expect(
    listSubjectLinks(
      f.pool,
      { current: 1, keys: new Map([[1, new Uint8Array(32).fill(72)]]) },
      {
        routeKey: f.routeKey,
        subject: person,
        context,
        property: null,
        limit: 1,
        seen: [],
        caughtUp: true,
        includeLabels: false,
        release: bundledRelease,
        authorize: async () => {
          await receive(armRelationReceiver, inbound, 3);
          return true;
        },
      },
    ),
  ).rejects.toBeInstanceOf(SubjectProjectionPreparingError);
  await receive(settleRelationReceiver, inbound, 3);

  const partition = partitionOf(outbound.route);
  const {
    rows: [change],
  } = await f.admin.query<{ epoch: number; position: string }>(
    `SELECT epoch,position::text FROM core.outbox
     WHERE partition_no=$1 AND subject=$2 AND type=$3 ORDER BY position DESC LIMIT 1`,
    [partition, work, LINKS_CHANGED],
  );
  const envelope = await readCommittedProjectionEnvelope(
    f.admin,
    { partition, epoch: change!.epoch, position: BigInt(change!.position) },
    8,
  );
  const event = envelope!.events.find(({ type }) => type === LINKS_CHANGED)!;
  const data = event.data as Static<(typeof SEMANTIC_EVENTS)[typeof LINKS_CHANGED]>;
  const edge = data.changes.find(({ property, target }) => property === inbound.property && target === person)!;
  const member = { statement: edge.statement, filter: edge.filter_value ?? '00000000-0000-0000-0000-000000000000' };
  const keys = [
    { ...outbound, ...member, inbound: false, slot: edge.slot_id!, opposite: person },
    { ...inbound, ...member, inbound: true, opposite: work },
    { ...missingMirror, ...member, inbound: true, opposite: work },
  ] as const;
  const memberships = (field: string) =>
    withReadTransaction(f.pool, (tx) =>
      relationReceiverMemberships(
        tx,
        keys.map((key) => ({ ...key, context: field })),
      ),
    );
  const globalMember = {
    suppressed: false,
    revision: data.revision,
    securityRevision: BigInt(data.security_revision),
  };
  const overlayMember = { ...globalMember, suppressed: true };
  expect(await memberships(GLOBAL_SUBJECT_CONTEXT)).toEqual([globalMember, globalMember, undefined]);
  expect(await memberships(context)).toEqual([undefined, undefined, undefined]);
  const repair = {
    ...envelope!,
    events: [
      {
        ...event,
        data: { ...data, changes: [{ ...edge, context_id: context, suppressed: true }] },
      },
    ],
  };
  await receive(armRelationReceiver, outbound, 4);
  await receive(armRelationReceiver, inbound, 4);
  await expect(applyRelationProjection(f.pool, [repair], { id: rangeId, generation: 3 })).rejects.toBeInstanceOf(
    RelationReceiverStaleError,
  );
  await applyRelationProjection(
    f.pool,
    [
      {
        ...repair,
        events: [
          {
            ...event,
            data: { ...data, changes: [{ ...edge, context_id: context, suppressed: true, project_outbound: false }] },
          },
        ],
      },
    ],
    { id: rangeId, generation: 4 },
  );
  expect(await memberships(context)).toEqual([undefined, overlayMember, undefined]);
  await applyRelationProjection(f.pool, [repair], { id: rangeId, generation: 4 });
  expect(await memberships(context)).toEqual([overlayMember, overlayMember, undefined]);
  await drain();
  await read(contextual(forward), 503);
  await read(contextual(inverse), 503);
  await receive(settleRelationReceiver, outbound, 4);
  await read(contextual(inverse), 503);
  await receive(settleRelationReceiver, inbound, 4);
  await drain();
  expect((await read(contextual(forward))).relations).toEqual([]);
  expect((await read(contextual(inverse))).links).toEqual([]);
  expect((await read(forward)).relations).toHaveLength(1);

  async function refreshKeys(subject: string, direction: 'holder' | 'target', revision: number) {
    await runCommand(f.admin, { maintenance: true, partition: partitionOf(routeOf(subject)!) }, async () => ({
      value: null,
      events: [
        {
          type: LINK_KEYS_CHANGED,
          subject,
          data: { subject, direction, cause: 'type', revision, security_revision: data.security_revision, cursor: [] },
        },
      ],
    }));
  }
  const holderRevision = data.revision + 2;
  const targetRevision = 2;
  await refreshKeys(work, 'holder', holderRevision);
  await refreshKeys(person, 'target', targetRevision);
  await drain();

  // A delayed membership change still owns the suppression after the relay refreshes both keys.
  const withdrawal = {
    ...repair,
    events: [
      {
        ...event,
        data: {
          ...data,
          revision: data.revision + 1,
          changes: [{ ...edge, context_id: context, suppressed: true, present: false }],
        },
      },
    ],
  };
  await receive(armRelationReceiver, outbound, 5);
  await receive(armRelationReceiver, inbound, 5);
  await applyRelationProjection(f.pool, [withdrawal], { id: rangeId, generation: 5 });
  expect(await memberships(context)).toEqual([undefined, undefined, undefined]);
  const {
    rows: [outward],
  } = await f.admin.query(
    `SELECT source_revision, source_key_revision, target_revision, present FROM semantic.outbound_link
     WHERE route=$1 AND subject_id=$2 AND context_id=$3 AND property=$4 AND statement_id=$5`,
    [outbound.route, work, context, outbound.property, edge.statement],
  );
  expect(outward).toEqual({
    source_revision: data.revision + 1,
    source_key_revision: holderRevision,
    target_revision: targetRevision,
    present: false,
  });
  const {
    rows: [inward],
  } = await f.admin.query(
    `SELECT source_revision, source_key_revision, present FROM semantic.inbound_link
     WHERE route=$1 AND subject_id=$2 AND context_id=$3 AND property=$4 AND statement_id=$5`,
    [inbound.route, person, context, inbound.property, edge.statement],
  );
  expect(inward).toEqual({
    source_revision: data.revision + 1,
    source_key_revision: holderRevision,
    present: false,
  });
  await receive(settleRelationReceiver, outbound, 5);
  await receive(settleRelationReceiver, inbound, 5);
  await drain();
  expect((await read(contextual(forward))).relations).toHaveLength(1);
  expect((await read(contextual(inverse))).links).toHaveLength(1);

  // The settled receiver can still have a long run of explicit suppressions.
  // Same order and endpoint force the cursor to use the statement tie-breaker.
  const nil = '00000000-0000-0000-0000-000000000000';
  for (const { route, subject, property } of [outbound, releaseField]) {
    await f.admin.query(
      `INSERT INTO semantic.outbound_link(route,subject_id,context_id,property,filter_value,order_key,
        target_subject_id,statement_id,slot_id,relation,source_revision,present,suppressed,recorded_transaction_id,value)
       SELECT $1,$2,$3,$4,$5,'',$5,gen_random_uuid(),gen_random_uuid(),true,1,true,true,gen_random_uuid(),'novalue'
       FROM generate_series(1,96)`,
      [route, subject, context, property, nil],
    );
  }
  await f.admin.query(
    `INSERT INTO semantic.inbound_link(route,subject_id,context_id,property,source_subject_id,statement_id,
      source_revision,present,suppressed,recorded_transaction_id)
     SELECT $1,$2,$3,$4,$5,gen_random_uuid(),1,true,true,gen_random_uuid() FROM generate_series(1,96)`,
    [inbound.route, person, context, inbound.property, nil],
  );
  for (const [address, key] of [
    [forward, 'relations'],
    [inverse, 'links'],
    [inverse + '?property=schema:author', 'links'],
  ] as const) {
    const path = contextual(address) + '&limit=1';
    const sparse = await read(path);
    expect(sparse[key]).toEqual([]);
    expect(sparse).not.toHaveProperty('count');
    expect(sparse.next).toEqual(expect.any(String));
    const continued = await read(path + '&cursor=' + encodeURIComponent(sparse.next));
    expect(continued[key]).toHaveLength(1);
    expect(continued.next).toBeNull();
  }
  const preview = (await read(contextual(detail))).subject;
  expect(preview.statements['schema:author'] ?? []).toEqual([]);
  expect(preview.relationCounts).not.toHaveProperty('schema:author');
  const incomplete = (await read(contextual(cards))).workReleaseCards.cards.find(
    (row: { subject: string }) => row.subject === edition,
  );
  expect(incomplete.fields['schema:publisher']).toEqual({ state: 'unavailable' });
  expect((await read(forward)).relations).toHaveLength(1);
}, 60_000);
