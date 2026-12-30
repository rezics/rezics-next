import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { advanceCommerceErasure, prepareCommerceOrderRetention } from '../../src/commerce/erasure-participant.ts';
import {
  COMMERCE_HISTORY_FAMILY_SOURCES,
  registerCommerceHistoryConsumers,
} from '../../src/commerce/erasure-history.ts';
import { createStripePort } from '../../src/commerce/stripe.ts';
import {
  advanceHistoryFamilyCoverage,
  installHistoryFamilyDefinitions,
} from '../../src/history/adapters/family-coverage.ts';
import { HistoryRegistry, type HistoryBarrier } from '../../src/history/contract/index.ts';
import { newId, PARTITIONS, routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { startFakeStripePaymentProfiles } from './support/fake-stripe-payment-profiles.ts';

async function account(db: Pool, route: number) {
  const id = newId(route);
  await db.query(
    "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
    [route, id],
  );
  return id;
}

async function tombstone(db: Pool, accountId: string): Promise<HistoryBarrier> {
  const accountRoute = routeOf(accountId)!;
  const key = [accountRoute, accountId];
  await db.query("UPDATE access.account SET state='deleted',authn_fenced=true WHERE route=$1 AND account_id=$2", key);
  const root = await db.query<{ version: number; at: string }>(
    'INSERT INTO access.erasure(route,account_id,version,at) VALUES ($1,$2,1,clock_timestamp()) RETURNING version,at::text',
    key,
  );
  return { accountRoute, accountId, ...root.rows[0]! };
}

async function orders(db: Pool, buyer: string, creator: string, count: number) {
  const route = routeOf(buyer)!;
  const ids = Array.from({ length: count }, () => newId(route));
  await db.query(
    `INSERT INTO commerce.purchase_order
       (route,order_id,buyer_account_id,creator_account_id,offer_id,offer_revision,target_subject_id,
        title,currency,unit_amount_minor,tax_code,royalty_basis_points,settlement,revision,created_at,updated_at,
        transaction_id,checkout_session_id,checkout_url,checkout_expires_at)
     SELECT $1,id,$2,$3,$4,1,$5,'Native purchase','usd',1200,'txcd_10000000',9000,'pending',1,now(),now(),
        id,'cs_test_'||replace(id::text,'-',''),'https://checkout.stripe.com/c/pay/'||id,now()+interval '1 hour'
     FROM unnest($6::uuid[]) id`,
    [route, buyer, creator, newId(routeOf(creator)!), newId(route), ids],
  );
  return ids;
}

/** Closed native test installation. No DBOS Commerce workflows or historic
 * sources predate this database. Its live-copy tables must actually be empty
 * before admitting the initial empty bootstrap, including the Library roots. */
async function installFixtureInventory(db: Pool) {
  const initial = await db.query(
    `UPDATE access.live_copy_bootstrap SET covered=true,sales_covered=true,work_covered=true,receipts_covered=true
      WHERE NOT EXISTS(SELECT FROM library.subject_collection)
        AND NOT EXISTS(SELECT FROM library.subject_collection_version)
        AND NOT EXISTS(SELECT FROM commerce.creator_sale)
        AND NOT EXISTS(SELECT FROM commerce.creator_sale_work)
        AND NOT EXISTS(SELECT FROM commerce.creator_sale_receipt)
        AND NOT EXISTS(SELECT FROM access.live_copy_inventory)
        AND NOT EXISTS(SELECT FROM access.live_copy_business_inventory)
        AND NOT EXISTS(SELECT FROM core.receipt WHERE command_kind LIKE 'commerce.%')
        AND NOT EXISTS(SELECT FROM core.outbox WHERE type LIKE 'com.rezics.commerce.%')
        AND NOT EXISTS(SELECT FROM core.history_work)`,
  );
  expect(initial.rowCount).toBe(PARTITIONS);
  const registry = new HistoryRegistry();
  registerCommerceHistoryConsumers(registry);
  registry.registerCoverage('commerce', ['command-receipt/v1', 'outbox-event/v1', 'durable-work/v1']);
  registry.registerFamilySources('commerce', 1, COMMERCE_HISTORY_FAMILY_SOURCES());
  registry.seal();
  await db.query(
    `INSERT INTO core.history_registry(singleton,digest,gaps) VALUES(true,$1,$2)
     ON CONFLICT(singleton) DO UPDATE SET digest=EXCLUDED.digest,gaps=EXCLUDED.gaps`,
    [registry.digest(), JSON.stringify(registry.gaps())],
  );
  await installHistoryFamilyDefinitions(db, registry);
}

/** The production verifier consumes the physical home seals and cut of this
 * isolated installation. No completion, family cursor or ACK is preinstalled. */
async function enroll(db: Pool, barrier: HistoryBarrier) {
  const key = [barrier.accountRoute, barrier.accountId];
  const live = await db.query(
    `INSERT INTO access.live_copy_seal(partition_no,account_id,sealed)
     SELECT p.partition_no,e.account_id,true
     FROM core.partition p JOIN access.live_copy_domain d USING(partition_no)
     JOIN access.live_copy_bootstrap b USING(partition_no), access.erasure e
     WHERE e.route=$1 AND e.account_id=$2 AND e.version=1
       AND p.write_state='active' AND p.moved_to IS NULL AND d.state='active'
       AND (d.node,d.epoch)=(p.node,p.epoch) AND p.position>=d.admitted_position
       AND b.covered AND b.sales_covered AND b.work_covered AND b.receipts_covered
     ON CONFLICT(partition_no,account_id) DO UPDATE SET sealed=true WHERE NOT access.live_copy_seal.sealed`,
    key,
  );
  expect(live.rowCount).toBe(PARTITIONS);
  await db.query(
    `INSERT INTO core.history_seal(partition_no,account_route,account_id,barrier_id,phase)
     SELECT p.partition_no,e.route,e.account_id,e.account_id,'sealed' FROM core.partition p,access.erasure e
     WHERE e.route=$1 AND e.account_id=$2 AND p.write_state='active' AND p.moved_to IS NULL
     ON CONFLICT(partition_no,account_route,account_id) DO UPDATE SET barrier_id=$2,phase='sealed'`,
    key,
  );
  await db.query(
    `INSERT INTO core.history_family_enrollment(family,account_route,account_id,partition_no,artifact_type,
       producer,producer_version,definition_digest,barrier_version,barrier_at,partition_epoch,source_cut)
     SELECT d.family,e.route,e.account_id,p.partition_no,s."artifactType",s.producer,s.version,
       d.digest,e.version,e.at::text,p.epoch,int8send(p.position)
     FROM core.history_family_definition d,core.partition p,access.erasure e,
       LATERAL jsonb_to_recordset(d.sources) AS s("artifactType" text,producer text,version integer)
     WHERE d.family='commerce' AND e.route=$1 AND e.account_id=$2`,
    key,
  );
}

async function finishFamily(pool: Pool, barrier: HistoryBarrier) {
  for (let n = 0; n < PARTITIONS * 2 + 4; n++) {
    const result = await advanceHistoryFamilyCoverage({ pool }, barrier, 'commerce');
    if (result.state === 'more') continue;
    expect(result).toEqual({ state: 'complete' });
    return;
  }
  throw new Error('History did not finish the sealed Commerce inventory');
}

async function drain(pool: Pool, id: string, rail?: Parameters<typeof advanceCommerceErasure>[2]) {
  for (let n = 0; n < PARTITIONS + 20; n++) {
    const result = await advanceCommerceErasure(pool, id, rail);
    if (result !== 'more') return result;
  }
  throw new Error('Commerce did not finish its native fixture cursor');
}

async function outcome(db: Pool, accountId: string) {
  return (
    await db.query(
      `SELECT outcome,retained FROM access.erasure_acknowledgement WHERE route=$1 AND account_id=$2 AND participant='commerce'`,
      [routeOf(accountId), accountId],
    )
  ).rows;
}

test('native sealed homes distinguish unused accounts, a removed Customer, a foreign beneficiary and an unresolved seller', async () => {
  const db = await openGrowthDatabase();
  const { admin, pool } = db;
  const stripe = startFakeStripePaymentProfiles();
  try {
    await installFixtureInventory(admin);
    const empty = await account(admin, 0x6710);
    const payment = await account(admin, 0x6710);
    const beneficiary = await account(admin, 0x6720);
    const buyer = await account(admin, 0xa031);
    const seller = await account(admin, 0x6730);
    const [orderId] = await orders(admin, buyer, seller, 1);
    const support = () =>
      admin.query(
        `INSERT INTO commerce.prepaid_author_support
       (route,order_id,buyer_account_id,seller_account_id,beneficiary_account_id,target_subject_id,
        offer_id,offer_revision,transaction_id,term)
       SELECT route,order_id,buyer_account_id,creator_account_id,$3,target_subject_id,offer_id,offer_revision,
         transaction_id,'30-days' FROM commerce.purchase_order WHERE route=$1 AND order_id=$2`,
        [routeOf(buyer), orderId, beneficiary],
      );
    await support();
    const firstAttemptAt = new Date();
    const scope = {
      providerNamespace: 'test-direct',
      buyerAccountId: payment,
      profileRevision: newId(routeOf(payment)!),
      firstAttemptAt: firstAttemptAt.toISOString(),
      livemode: false as const,
    };
    const rail = {
      providerNamespace: scope.providerNamespace,
      provider: createStripePort({
        apiKey: 'sk_test_fake',
        managedPayments: false,
        accountNamespace: scope.providerNamespace,
        host: '127.0.0.1',
        port: stripe.port,
        protocol: 'http',
        maxNetworkRetries: 0,
        timeoutMs: 2_000,
        clock: () => firstAttemptAt,
        enableTestPaymentProfiles: true,
      }),
    };
    const customer = await rail.provider.createPaymentProfileCustomer(scope);
    await admin.query(
      `INSERT INTO commerce.buyer_payment_profile(route,buyer_account_id,provider_namespace,livemode,profile_revision,
        first_attempt_at,customer_id) VALUES ($1,$2,$3,false,$4,$5,$6)`,
      [
        routeOf(payment),
        payment,
        scope.providerNamespace,
        scope.profileRevision,
        scope.firstAttemptAt,
        customer.customerId,
      ],
    );
    const unusedBarrier = await tombstone(admin, empty);
    const paymentBarrier = await tombstone(admin, payment);
    const supportBarrier = await tombstone(admin, beneficiary);
    const sellerBarrier = await tombstone(admin, seller);
    // A registry and an empty account page do not establish a negative.
    expect(await drain(pool, empty)).toBe('pending');
    expect(await outcome(admin, empty)).toEqual([]);
    expect(await drain(pool, payment)).toBe('pending');
    stripe.loseNext('delete');
    await expect(advanceCommerceErasure(pool, payment, rail)).rejects.toThrow('temporarily unavailable');
    expect(await outcome(admin, payment)).toEqual([]);
    expect(await drain(pool, payment, rail)).toBe('pending');
    expect(stripe.requests.filter(({ method }) => method === 'DELETE')).toHaveLength(1);
    expect(
      (
        await admin.query('SELECT FROM commerce.buyer_payment_profile WHERE route=$1 AND buyer_account_id=$2', [
          routeOf(payment),
          payment,
        ])
      ).rowCount,
    ).toBe(0);

    for (const barrier of [unusedBarrier, paymentBarrier, supportBarrier, sellerBarrier]) {
      await enroll(admin, barrier);
      // Even all sealed foreign homes do not replace the issuing authority.
      expect(await drain(pool, barrier.accountId)).toBe('pending');
      expect(await outcome(admin, barrier.accountId)).toEqual([]);
    }
    expect(
      (
        await admin.query('SELECT FROM commerce.prepaid_author_support WHERE route=$1 AND order_id=$2', [
          routeOf(buyer),
          orderId,
        ])
      ).rowCount,
    ).toBe(0);
    expect(
      (
        await admin.query('SELECT settlement FROM commerce.purchase_order WHERE route=$1 AND order_id=$2', [
          routeOf(buyer),
          orderId,
        ])
      ).rows,
    ).toEqual([{ settlement: 'pending' }]);
    await expect(support()).rejects.toMatchObject({ code: '23514' });
    const stale = await admin.query(
      'SELECT role_generation FROM commerce.erasure_progress WHERE route=$1 AND account_id=$2',
      [routeOf(empty), empty],
    );
    await admin.query('UPDATE core.history_registry SET generation=generation+1 WHERE singleton');
    expect(await advanceCommerceErasure(pool, empty)).toBe('more');
    const fresh = await admin.query(
      'SELECT role_generation,role_partition FROM commerce.erasure_progress WHERE route=$1 AND account_id=$2',
      [routeOf(empty), empty],
    );
    expect(fresh.rows[0].role_generation).not.toEqual(stale.rows[0].role_generation);
    expect(fresh.rows[0].role_partition).toBeLessThan(PARTITIONS);
    for (const [barrier, expected] of [
      [unusedBarrier, 'none'],
      [paymentBarrier, 'erased'],
      [supportBarrier, 'erased'],
    ] as const) {
      await finishFamily(pool, barrier);
      expect(await drain(pool, barrier.accountId)).toBe(expected);
      expect(await advanceCommerceErasure(pool, barrier.accountId)).toBe(expected);
      expect(await outcome(admin, barrier.accountId)).toEqual([{ outcome: expected, retained: [] }]);
    }
    expect(await drain(pool, seller)).toBe('pending');
    expect(await outcome(admin, seller)).toEqual([]);
    expect(
      (
        await admin.query('SELECT restricted_role FROM commerce.erasure_progress WHERE route=$1 AND account_id=$2', [
          routeOf(seller),
          seller,
        ])
      ).rows,
    ).toEqual([{ restricted_role: true }]);
  } finally {
    stripe.stop();
    await db.close();
  }
}, 540_000);

test('admitted Checkout retention expiring before T or between order pages leaves no expired copy or late ACK', async () => {
  const db = await openGrowthDatabase();
  const { admin, pool } = db;
  try {
    const seller = await account(admin, 0x7510);
    const prior = await account(admin, 0x7520);
    const during = await account(admin, 0x7530);
    const [first] = await orders(admin, prior, seller, 1);
    const many = await orders(admin, during, seller, 101);
    const expiresAt = new Date(Date.now() + 10_000);
    await prepareCommerceOrderRetention(pool, { orderId: first!, expiresAt });
    await prepareCommerceOrderRetention(pool, { orderId: many[0]!, expiresAt });
    // Seed the remaining exact terms from the already admitted native fixture policy.
    await admin.query(
      `INSERT INTO commerce.purchase_order_retention_policy(route,order_id,buyer_account_id,fields,purpose,expires_at)
       SELECT o.route,o.order_id,o.buyer_account_id,p.fields,p.purpose,p.expires_at
       FROM commerce.purchase_order o JOIN commerce.purchase_order_retention_policy p USING(route,buyer_account_id)
       WHERE o.route=$1 AND o.buyer_account_id=$2 AND p.order_id=$3 AND o.order_id<>p.order_id`,
      [routeOf(during), during, many[0]],
    );
    const count = async (id: string) =>
      (
        await admin.query(
          `SELECT (SELECT count(*)::integer FROM commerce.purchase_order_retained WHERE route=$1 AND buyer_account_id=$2) AS retained,
         (SELECT count(*)::integer FROM commerce.purchase_order WHERE route=$1 AND buyer_account_id=$2 AND checkout_url IS NOT NULL) AS exposed`,
          [routeOf(id), id],
        )
      ).rows[0];
    await tombstone(admin, during);
    for (let page = 0; page < 4; page++) expect(await advanceCommerceErasure(pool, during)).toBe('more');
    expect(await count(during)).toEqual({ retained: 100, exposed: 1 });
    await Bun.sleep(Math.max(0, expiresAt.getTime() - Date.now()) + 25);
    await tombstone(admin, prior);
    expect(await advanceCommerceErasure(pool, during)).toBe('more');
    expect(await count(during)).toEqual({ retained: 0, exposed: 1 });
    for (const id of [prior, during]) {
      expect(await drain(pool, id)).toBe('pending');
      expect(await count(id)).toEqual({ retained: 0, exposed: 0 });
      expect(await outcome(admin, id)).toEqual([]);
    }
  } finally {
    await db.close();
  }
}, 90_000);
