import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { bindExecutionContract } from '../../src/command/execution-contract.ts';
import { EFFECTS_CONSUMER, relayEffects } from '../../src/events/effects.ts';
import { historyExecutionPort } from '../../src/history/application/index.ts';
import { authoritativeTimeValue, runCommand } from '../../src/command/command.ts';
import {
  registerCreatorSales,
  runCreatorSaleSweepPage,
  runCreatorSaleWorkPage,
} from '../../src/commerce/creator-sales-work.ts';
import backfillPage from '../../src/commerce/creator-sales-backfill.sql';
import claimSweep from '../../src/commerce/creator-sales-claim.sql';
import rescheduleSweep from '../../src/commerce/creator-sales-reschedule.sql';
import { advanceCommerceErasure } from '../../src/commerce/erasure-participant.ts';
import { insertOrder } from '../../src/commerce/store.ts';
import type { Offer } from '../../src/commerce/model.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { encodeLocator } from '../../src/history/contract/locator.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { composeWork } from '../../src/composition/work.ts';
import type { WorkContext } from '../../src/work/registry.ts';
import { workExecutionPort } from '../../src/work/selected-runtime.ts';
import { commerceWorkModule } from '../../src/commerce/work-module.ts';
import { nativeFixture } from '../access/native-account-bindings-fixture.ts';
import { deletePersona } from '../support/account-deletion.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { createPersonas } from '../support/personas.ts';
import { testKernel } from '../support/test-kernel.ts';

let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
let auth: Awaited<ReturnType<typeof nativeFixture>>;
let people: Awaited<ReturnType<typeof createPersonas>>;
let worker: Awaited<ReturnType<typeof composeWork>>;
let workerStopped = false;
let client: Awaited<ReturnType<typeof createWorkClient>>;
let context: WorkContext;
const oldSchedule = {
  scheduleName: 'commerce.creatorSales.every-10-minutes',
  workflowName: 'commerce.creatorSales.sweep',
  schedule: '*/10 * * * *',
  queueName: 'maintenance',
  automaticBackfill: false,
  cronTimezone: 'UTC',
};

type OriginalRole = {
  partition_no: number;
  account_route: number;
  account_id: string;
  artifact_type: string;
  locator: Buffer;
  roles: number;
  minimizer_version: number;
  state: string;
  proof_barrier: string | null;
};

function orderId(route: number, prefix: string) {
  return `${prefix}-0000-7000-8000-${route.toString(16).padStart(4, '0')}00000000`;
}

function eventLocator(event: CloudEvent) {
  const partition = Number(/^urn:rezics:log:(\d+)\./.exec(event.source)?.[1]);
  return {
    partition,
    locator: Buffer.from(
      encodeLocator({
        artifactType: 'outbox-event/v1',
        partitionNo: partition,
        position: BigInt(event.sequence),
        eventSeq: 0,
      }),
    ),
  };
}

function saleOffer(creatorAccountId: string): Offer {
  return {
    id: newId(routeOf(creatorAccountId)!),
    creatorAccountId,
    targetSubjectId: newId(0x5500),
    title: 'Captured recovery title',
    currency: 'usd',
    unitAmountMinor: 1200,
    taxCode: 'txcd_10302000',
    royaltyBasisPoints: 9000,
    state: 'active',
    revision: 1,
    contentEdition: null,
  };
}

async function seed(
  creatorAccountId: string,
  buyerAccountId: string,
  options: { orderId?: string; delegated?: boolean } = {},
) {
  const route = routeOf(buyerAccountId)!;
  const offer = saleOffer(creatorAccountId);
  const requestedBy = options.delegated
    ? `urn:rezics:request:${creatorAccountId}:${newId(routeOf(creatorAccountId)!)}`
    : null;
  const id = options.orderId ?? newId(route);
  const result = await runCommand(
    db.pool,
    {
      partition: partitionOf(route),
      principal: { kind: 'account', id: buyerAccountId },
      basis: { clientId: 'creator-sale-admission-fixture', requestedBy },
    },
    async (tx, command) => ({
      value: await insertOrder(
        tx,
        route,
        { id, buyerAccountId, offer },
        { transactionId: command.transactionId, time: authoritativeTimeValue(command.time) },
      ),
      events: [
        {
          type: 'com.rezics.commerce.order.created.v1',
          subject: id,
          data: { orderId: id },
        },
      ],
    }),
  );
  const event = await eventAt(partitionOf(route), result.position);
  if (options.delegated) await ensureOriginalRoleEvidence(event, buyerAccountId);
  return { order: result.value, event };
}

async function eventAt(partition: number, position: bigint): Promise<CloudEvent> {
  const row = (
    await db.pool.query<{ id: string; type: string; subject: string; data: unknown; epoch: number }>(
      'SELECT id,type,subject,data,epoch FROM core.outbox WHERE partition_no=$1 AND position=$2 AND event_seq=0',
      [partition, position.toString()],
    )
  ).rows[0]!;
  return {
    specversion: '1.0',
    id: row.id,
    type: row.type,
    subject: row.subject,
    data: row.data,
    source: `urn:rezics:log:${partition}.${row.epoch}`,
    time: new Date().toISOString(),
    datacontenttype: 'application/json',
    sequence: position.toString().padStart(19, '0'),
  };
}

async function ensureOriginalRoleEvidence(event: CloudEvent, accountId: string) {
  const { partition, locator } = eventLocator(event);
  await db.pool.query(
    `INSERT INTO core.history_locator
       (partition_no,account_route,account_id,artifact_type,locator,roles,minimizer_version,state,proof_barrier)
     VALUES($1,$2,$3,'outbox-event/v1',$4,1,1,'pending',NULL) ON CONFLICT DO NOTHING`,
    [partition, routeOf(accountId), accountId, locator],
  );
}

async function removeOriginalRoleEvidence(event: CloudEvent) {
  const { partition, locator } = eventLocator(event);
  const roles = (
    await db.pool.query<OriginalRole>(
      `DELETE FROM core.history_locator
       WHERE partition_no=$1 AND artifact_type='outbox-event/v1' AND locator=$2
       RETURNING partition_no,account_route,account_id,artifact_type,locator,roles,minimizer_version,state,proof_barrier`,
      [partition, locator],
    )
  ).rows;
  expect(roles.length).toBeGreaterThan(0);
  return roles;
}

async function restoreOriginalRoleEvidence(roles: OriginalRole[]) {
  for (const row of roles)
    await db.pool.query(
      `INSERT INTO core.history_locator
       (partition_no,account_route,account_id,artifact_type,locator,roles,minimizer_version,state,proof_barrier)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
      [
        row.partition_no,
        row.account_route,
        row.account_id,
        row.artifact_type,
        row.locator,
        row.roles,
        row.minimizer_version,
        row.state,
        row.proof_barrier,
      ],
    );
}

async function relayThrough(partition: number, position: bigint) {
  for (;;) {
    const result = await relayEffects(db.pool, worker.effects, partition);
    if (result.status !== 'read') throw new Error(`Creator sale effects relay stopped: ${result.status}`);
    const checkpoint = (
      await db.pool.query<{ position: string }>(
        'SELECT position::text FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2',
        [partition, EFFECTS_CONSUMER],
      )
    ).rows[0];
    if (checkpoint && BigInt(checkpoint.position) >= position) return;
    if (result.envelopes === 0) throw new Error('Creator sale effects checkpoint stopped before the test event');
  }
}

async function admit(event: CloudEvent) {
  const partition = Number(/^urn:rezics:log:(\d+)\./.exec(event.source)?.[1]);
  await relayThrough(partition, BigInt(event.sequence));
}

async function replay(event: CloudEvent) {
  const source = /^urn:rezics:log:(\d+)\.(\d+)$/.exec(event.source);
  if (!source) throw new Error('Invalid native fixture event source');
  await db.pool.query(
    `UPDATE core.consumer_checkpoint SET epoch=$3,position=$4
     WHERE partition_no=$1 AND consumer=$2`,
    [Number(source[1]), EFFECTS_CONSUMER, Number(source[2]), (BigInt(event.sequence) - 1n).toString()],
  );
  await admit(event);
}

async function page(partition: number) {
  return runCreatorSaleWorkPage(context, partition);
}

async function checkpointEffectsThroughCurrentHead(partition: number) {
  const head = (
    await db.pool.query<{ epoch: number; position: string }>(
      'SELECT epoch,position::text FROM core.partition WHERE partition_no=$1',
      [partition],
    )
  ).rows[0]!;
  await db.pool.query(
    `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
     VALUES($1,$2,$3,$4)
     ON CONFLICT(partition_no,consumer) DO UPDATE SET epoch=EXCLUDED.epoch,position=EXCLUDED.position`,
    [partition, EFFECTS_CONSUMER, head.epoch, head.position],
  );
}

async function readReceipt(event: CloudEvent) {
  const partition = Number(/^urn:rezics:log:(\d+)\./.exec(event.source)?.[1]);
  return db.pool.query(
    `SELECT partition_no,position::text,event_seq,epoch::text,route,event_id,order_id,source_revision,state
     FROM commerce.creator_sale_receipt WHERE partition_no=$1 AND position=$2 AND event_seq=0`,
    [partition, BigInt(event.sequence).toString()],
  );
}

async function liveCopyInventoryCount(events: CloudEvent[], orders: string[]) {
  const first = eventLocator(events[0]!);
  const positions = events.map((event) => BigInt(event.sequence).toString());
  return (
    await db.pool.query<{ n: number }>(
      `SELECT count(*)::integer AS n FROM access.live_copy_business_inventory
       WHERE (kind='commerce-receipt' AND locator->>'partition'=$1 AND locator->>'position'=ANY($2::text[]))
          OR (kind='commerce-work' AND locator->>'orderId'=ANY($3::text[]))`,
      [String(first.partition), positions, orders],
    )
  ).rows[0]!.n;
}

beforeAll(async () => {
  db = await openGrowthDatabase();
  auth = await nativeFixture(db.pool);
  const service = auth.host.service;
  const app = testKernel({
    pool: db.pool,
    auth: { ...service.verifier, fetch: (url, init) => service.handler(new Request(url, init)) },
    writeRate: createWriteRateLimiter({ secret: 'creator-sale-admission-native-fixture-secret' }),
  });
  people = await createPersonas(app, { version: 1, pool: db.pool, auth });
  // Auth and Commerce share DBOS's process-global runtime. Keep Auth stopped while
  // the Commerce worker owns it; restart Auth only for the terminal deletion below.
  await auth.stop();
  client = await createWorkClient(db.url, db.pool);
  bindExecutionContract(client, workExecutionPort(), historyExecutionPort);
  await client.applySchedules([oldSchedule]);
  expect((await client.getSchedule(oldSchedule.scheduleName))?.workflowName).toBe(oldSchedule.workflowName);
  // Only the selected home is due, even if the fixture crosses a UTC slot.
  await db.pool.query("UPDATE commerce.creator_sales_sweep SET next_run='infinity'");
  worker = await composeWork(
    [
      {
        name: 'capture_creator_sale_admission_context',
        register(value) {
          context = value;
        },
      },
      commerceWorkModule,
    ],
    { pool: db.pool, client, databaseUrl: db.url, env: {} },
  );
}, 120_000);

afterAll(async () => {
  if (!workerStopped) await worker?.shutdown();
  await client?.close();
  await auth?.close();
  await db?.close();
});

test('registration retires only the owned creator sweep and preserves schedules during a drain', async () => {
  expect(await client.getSchedule(oldSchedule.scheduleName)).toBeFalsy();
  const registration = {
    ...context,
    addNativeEffects() {},
    addService() {
      throw new Error('Unexpected creator sales service');
    },
  };
  try {
    await client.applySchedules([oldSchedule]);
    await registerCreatorSales({ ...registration, drainOriginals: true });
    expect((await client.getSchedule(oldSchedule.scheduleName))?.workflowName).toBe(oldSchedule.workflowName);
    await client.applySchedules([{ ...oldSchedule, workflowName: 'other.sweep' }]);
    await expect(registerCreatorSales(registration)).rejects.toThrow('Unexpected owner');
    expect((await client.getSchedule(oldSchedule.scheduleName))?.workflowName).toBe('other.sweep');
  } finally {
    await client.deleteSchedule(oldSchedule.scheduleName);
  }
});

test('one native sweep lease wins, expires after a crash and rejects stale completion', async () => {
  const home = 0;
  const makeDue = () =>
    db.pool.query('UPDATE commerce.creator_sales_sweep SET next_run=now() WHERE partition_no=$1', [home]);
  await makeDue();
  const claims = (await Promise.all([claimSweep.run(db.pool), claimSweep.run(db.pool)])).filter(Boolean);
  expect(claims).toHaveLength(1);
  const first = claims[0];
  if (!first?.lease) throw new Error('Missing first lease');
  await makeDue();
  const replacement = await claimSweep.run(db.pool);
  expect(replacement?.home).toBe(home);
  expect(replacement?.lease).not.toBe(first.lease);
  await rescheduleSweep.run(db.pool, { home, lease: first.lease, more: true, retry_seconds: 0 });
  expect(await runCreatorSaleSweepPage(context)).toBe(false);
  await makeDue();
  await db.pool.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [home]);
  try {
    await expect(runCreatorSaleSweepPage(context)).rejects.toThrow();
    expect(
      (await db.pool.query('SELECT attempt, lease_id FROM commerce.creator_sales_sweep WHERE partition_no=$1', [home]))
        .rows,
    ).toEqual([{ attempt: 1, lease_id: null }]);
  } finally {
    await db.pool.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [home]);
    await db.pool.query("UPDATE commerce.creator_sales_sweep SET next_run='infinity' WHERE partition_no=$1", [home]);
  }
});

test('a full page of excluded buyouts advances to the first ordinary order', async () => {
  const buyerAccountId = people.bob.accountId;
  const route = routeOf(buyerAccountId)!;
  const offer = saleOffer(people.alice.accountId);
  const buyout: Offer = {
    ...offer,
    workBuyout: {
      kind: 'work-buyout-v1',
      workId: offer.targetSubjectId,
      programmeId: newId(routeOf(offer.targetSubjectId)!),
      delivery: 'current-and-future-eligible-releases',
      phase: 'complete',
    },
  };
  const tx = await db.pool.connect();
  try {
    await tx.query('BEGIN');
    const ids = Array.from({ length: 101 }, (_, i) => orderId(route, (i + 1).toString(16).padStart(8, '0')));
    for (const [index, id] of ids.entries())
      await insertOrder(
        tx,
        route,
        { id, buyerAccountId, offer: index < 100 ? buyout : offer },
        { transactionId: newId(route), time: new Date().toISOString() },
      );
    const bounds = { first_route: partitionOf(route) * 16, after_route: route };
    const first = await backfillPage.run(tx, { ...bounds, after_order: orderId(route, '00000000') });
    expect(first).toHaveLength(100);
    expect(first.every((row) => !row.eligible)).toBe(true);
    const next = await backfillPage.run(tx, { ...bounds, after_order: first[99]!.order_id });
    expect(next).toEqual([{ route, order_id: ids[100], eligible: true }]);
  } finally {
    await tx.query('ROLLBACK');
    tx.release();
  }
});

test('exact event recovery survives a covered frontier, replay and terminal buyer erasure', async () => {
  const buyer = people.bob.accountId;
  const route = routeOf(buyer)!;
  const home = partitionOf(route);
  await checkpointEffectsThroughCurrentHead(home);

  const anchor = await seed(people.alice.accountId, buyer, { orderId: orderId(route, '20000000') });
  await admit(anchor.event);
  await db.pool.query('UPDATE commerce.creator_sales_sweep SET next_run=now() WHERE partition_no=$1', [home]);
  expect(await runCreatorSaleSweepPage(context)).toBe(true);
  expect(
    (await db.pool.query('SELECT phase FROM commerce.creator_sales_frontier WHERE partition_no=$1', [home])).rows,
  ).toEqual([{ phase: 'covered' }]);
  // The first page processed the order. Its continuation must return the idle home to UTC cadence.
  expect(await runCreatorSaleSweepPage(context)).toBe(true);
  expect(
    (
      await db.pool.query(
        `SELECT attempt, lease_id, date_bin(interval '10 minutes',next_run,timestamptz 'epoch')=next_run AS aligned
         FROM commerce.creator_sales_sweep WHERE partition_no=$1`,
        [home],
      )
    ).rows,
  ).toEqual([{ attempt: 0, lease_id: null, aligned: true }]);
  expect(
    (
      await db.pool.query(
        "SELECT 1 FROM dbos.workflow_status WHERE name IN ('commerce.creatorSales','commerce.creatorSales.sweep') LIMIT 1",
      )
    ).rows,
  ).toEqual([]);
  expect(
    (await db.pool.query('SELECT order_id FROM commerce.creator_sale WHERE order_id=$1', [anchor.order.id])).rows,
  ).toHaveLength(1);

  // Both new events arrive after the keyset is covered: one sorts ahead and one behind it.
  const ahead = await seed(people.alice.accountId, buyer, {
    orderId: orderId(route, 'f0000000'),
    delegated: true,
  });
  const aheadRoles = await removeOriginalRoleEvidence(ahead.event);
  await admit(ahead.event);
  const behind = await seed(people.alice.accountId, buyer, {
    orderId: orderId(route, '10000000'),
    delegated: true,
  });
  const behindRoles = await removeOriginalRoleEvidence(behind.event);
  await admit(behind.event);
  expect(ahead.order.id > anchor.order.id).toBe(true);
  expect(behind.order.id < anchor.order.id).toBe(true);

  const partition = home;
  const recovery = (
    await db.pool.query(
      `SELECT partition_no,position::text,event_seq,epoch::text,event_id,event_type
       FROM commerce.creator_sale_admission_recovery WHERE partition_no=$1 ORDER BY position`,
      [partition],
    )
  ).rows;
  expect(recovery).toEqual(
    [ahead.event, behind.event].map((event) => ({
      partition_no: partition,
      position: BigInt(event.sequence).toString(),
      event_seq: 0,
      epoch: /^urn:rezics:log:\d+\.(\d+)$/.exec(event.source)?.[1],
      event_id: event.id,
      event_type: event.type,
    })),
  );
  expect(
    (
      await db.pool.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema='commerce' AND table_name='creator_sale_admission_recovery'
         ORDER BY ordinal_position`,
      )
    ).rows,
  ).toEqual(
    ['partition_no', 'position', 'event_seq', 'epoch', 'event_id', 'event_type', 'retry_at'].map((column_name) => ({
      column_name,
    })),
  );
  expect((await readReceipt(ahead.event)).rows).toEqual([]);
  expect((await readReceipt(behind.event)).rows).toEqual([]);
  expect(
    (
      await db.pool.query(
        `SELECT count(*)::integer AS n FROM commerce.creator_sale_work
         WHERE order_id=ANY($1::uuid[])`,
        [[ahead.order.id, behind.order.id]],
      )
    ).rows,
  ).toEqual([{ n: 0 }]);
  expect(await liveCopyInventoryCount([ahead.event, behind.event], [ahead.order.id, behind.order.id])).toBe(0);

  // Replay cannot multiply the exact key. Each missing role retries independently and backs off.
  await replay(ahead.event);
  expect(
    (
      await db.pool.query(
        `SELECT count(*)::integer AS n FROM commerce.creator_sale_admission_recovery
         WHERE event_id=ANY($1::uuid[])`,
        [[ahead.event.id, behind.event.id]],
      )
    ).rows,
  ).toEqual([{ n: 2 }]);
  await db.pool.query(
    `UPDATE commerce.creator_sale_admission_recovery SET retry_at=now()
     WHERE event_id=ANY($1::uuid[])`,
    [[ahead.event.id, behind.event.id]],
  );
  expect(await page(home)).toBe(true);
  expect(await page(home)).toBe(true);
  expect(
    (
      await db.pool.query(
        `SELECT count(*)::integer AS n FROM commerce.creator_sale_admission_recovery
         WHERE event_id=ANY($1::uuid[]) AND retry_at>now()`,
        [[ahead.event.id, behind.event.id]],
      )
    ).rows,
  ).toEqual([{ n: 2 }]);

  // A later independent native event still reaches the ordinary default receiver.
  const later = await seed(people.alice.accountId, buyer, { orderId: orderId(route, 'f1000000') });
  await admit(later.event);
  expect(await page(home)).toBe(true);
  expect(
    (await db.pool.query('SELECT order_id FROM commerce.creator_sale WHERE order_id=$1', [later.order.id])).rows,
  ).toHaveLength(1);
  expect(
    (await db.pool.query('SELECT phase FROM commerce.creator_sales_frontier WHERE partition_no=$1', [home])).rows,
  ).toEqual([{ phase: 'covered' }]);

  await restoreOriginalRoleEvidence(aheadRoles);
  await restoreOriginalRoleEvidence(behindRoles);
  await db.pool.query(
    `UPDATE commerce.creator_sale_admission_recovery SET retry_at=now()
     WHERE event_id=ANY($1::uuid[])`,
    [[ahead.event.id, behind.event.id]],
  );
  expect(await page(home)).toBe(true); // first recovery re-enters ordinary exact-event admission
  expect(await page(home)).toBe(true); // the second is independent and separately bounded
  expect(await page(home)).toBe(true); // ordinary creator projection for one admitted receipt
  expect(await page(home)).toBe(true); // ordinary creator projection for the other admitted receipt

  for (const item of [ahead, behind]) {
    expect((await readReceipt(item.event)).rows).toEqual([
      {
        partition_no: home,
        position: BigInt(item.event.sequence).toString(),
        event_seq: 0,
        epoch: /^urn:rezics:log:\d+\.(\d+)$/.exec(item.event.source)?.[1],
        route,
        event_id: item.event.id,
        order_id: item.order.id,
        source_revision: 1,
        state: 'pending',
      },
    ]);
    expect(
      (await db.pool.query('SELECT order_id FROM commerce.creator_sale WHERE order_id=$1', [item.order.id])).rows,
    ).toHaveLength(1);
  }
  expect(
    (
      await db.pool.query(
        `SELECT count(*)::integer AS n FROM commerce.creator_sale_admission_recovery
         WHERE event_id=ANY($1::uuid[])`,
        [[ahead.event.id, behind.event.id]],
      )
    ).rows,
  ).toEqual([{ n: 0 }]);
  const inventoryCount = await liveCopyInventoryCount([ahead.event, behind.event], [ahead.order.id, behind.order.id]);
  expect(inventoryCount).toBeGreaterThan(0);
  for (const item of [ahead, behind]) await replay(item.event);
  expect(
    (
      await db.pool.query(
        `SELECT count(*)::integer AS n FROM commerce.creator_sale_receipt
         WHERE event_id=ANY($1::uuid[])`,
        [[ahead.event.id, behind.event.id]],
      )
    ).rows,
  ).toEqual([{ n: 2 }]);
  expect(
    (
      await db.pool.query(
        `SELECT count(*)::integer AS n FROM commerce.creator_sale
         WHERE order_id=ANY($1::uuid[])`,
        [[ahead.order.id, behind.order.id]],
      )
    ).rows,
  ).toEqual([{ n: 2 }]);
  expect(await liveCopyInventoryCount([ahead.event, behind.event], [ahead.order.id, behind.order.id])).toBe(
    inventoryCount,
  );

  // Terminal deletion during the gap is resolved by the same original producer and stays
  // under Commerce's existing financial/shared-custody erasure result.
  const terminalHome = partitionOf(routeOf(people.staff.accountId)!);
  await checkpointEffectsThroughCurrentHead(terminalHome);
  const terminal = await seed(people.alice.accountId, people.staff.accountId, { delegated: true });
  await removeOriginalRoleEvidence(terminal.event);
  await admit(terminal.event);
  expect((await readReceipt(terminal.event)).rows).toEqual([]);
  await worker.shutdown();
  workerStopped = true;
  await auth.restart();
  await deletePersona({ pool: db.pool, auth }, people.staff);
  await auth.stop();
  await db.pool.query('UPDATE commerce.creator_sale_admission_recovery SET retry_at=now() WHERE event_id=$1', [
    terminal.event.id,
  ]);
  expect(await page(terminalHome)).toBe(true);
  let progress = await advanceCommerceErasure(db.pool, people.staff.accountId);
  while (progress === 'more') progress = await advanceCommerceErasure(db.pool, people.staff.accountId);
  expect(progress).toBe('pending');
  expect((await readReceipt(terminal.event)).rows).toEqual([
    {
      partition_no: terminalHome,
      position: BigInt(terminal.event.sequence).toString(),
      event_seq: 0,
      epoch: /^urn:rezics:log:\d+\.(\d+)$/.exec(terminal.event.source)?.[1],
      route: routeOf(terminal.order.id),
      event_id: terminal.event.id,
      order_id: null,
      source_revision: null,
      state: 'minimized',
    },
  ]);
  expect(
    (await db.pool.query('SELECT order_id FROM commerce.creator_sale_work WHERE order_id=$1', [terminal.order.id]))
      .rows,
  ).toHaveLength(0);
  expect(
    (await db.pool.query('SELECT order_id FROM commerce.creator_sale WHERE order_id=$1', [terminal.order.id])).rows,
  ).toHaveLength(0);
  expect(
    (
      await db.pool.query('SELECT 1 FROM commerce.creator_sale_admission_recovery WHERE event_id=$1', [
        terminal.event.id,
      ])
    ).rows,
  ).toEqual([]);
  expect(
    (
      await db.pool.query(
        "SELECT outcome FROM access.erasure_acknowledgement WHERE route=$1 AND account_id=$2 AND participant='commerce'",
        [routeOf(people.staff.accountId), people.staff.accountId],
      )
    ).rows,
  ).toEqual([]);
});
