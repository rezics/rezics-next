import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Pool, type PoolClient } from 'pg';
import { readCommerceMoneyPolicy } from '../../src/commerce/money.ts';
import type { WorkBuyoutTerms } from '../../src/commerce/work-buyout.ts';
import {
  quoteWorkUpgrade,
  type ChapterCreditEvidence,
  type WorkUpgradeOffer,
} from '../../src/commerce/work-upgrade-quote.ts';
import { finalizeWorkUpgradeCredit, reserveWorkUpgradeCredit } from '../../src/commerce/work-upgrade-storage.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

let database: Awaited<ReturnType<typeof openIsolatedDatabase>>;
let pool: Pool;
const buyerRoute = 731;
const policy = readCommerceMoneyPolicy({});
const unit = { system: 'stripe-api', exponent: 2, factsVersion: 'stripe-money-v1' } as const;

beforeAll(async () => {
  database = await openIsolatedDatabase();
  pool = new Pool({ connectionString: database.url, max: 4 });
});
afterAll(async () => {
  try {
    await pool?.end();
  } finally {
    await database?.close();
  }
});

async function transaction<T>(body: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await body(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function fixture() {
  const buyer = newId(buyerRoute);
  const creator = newId(119);
  const workId = newId(211);
  const programmeId = newId(211);
  const terms = {
    kind: 'work-buyout-v1',
    programmeId,
    workId,
    delivery: 'current-and-future-eligible-releases',
    phase: 'early-access',
  } as const;
  const offer: WorkUpgradeOffer = {
    id: newId(119),
    revision: 5,
    title: 'Work',
    targetSubjectId: workId,
    creatorAccountId: creator,
    currency: 'usd',
    moneyUnit: unit,
    unitAmountMinor: 700,
    state: 'active',
    taxCode: 'txcd_10302000',
    taxBehavior: 'exclusive',
    royaltyBasisPoints: 9000,
    workBuyout: terms,
  };

  async function order(input: {
    buyer?: string;
    offerId: string;
    offerRevision: number;
    amount: number;
    paid: boolean;
    post?: object;
    workBuyout?: WorkBuyoutTerms | null;
    creatorAccountId?: string;
  }) {
    const account = input.buyer ?? buyer;
    const id = newId(buyerRoute);
    await pool.query(
      `INSERT INTO commerce.purchase_order (
        route,order_id,buyer_account_id,offer_id,offer_revision,creator_account_id,target_subject_id,title,
        currency,money_unit,tax_behavior,unit_amount_minor,tax_code,royalty_basis_points,settlement,
        content_post,work_buyout,revision,created_at,updated_at,transaction_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,'Captured terms','usd',$8,'exclusive',$9,'txcd_10302000',9000,$10,
        $11,$12,1,now(),now(),$13)`,
      [
        buyerRoute,
        id,
        account,
        input.offerId,
        input.offerRevision,
        input.creatorAccountId ?? creator,
        workId,
        unit,
        input.amount,
        input.paid ? 'paid' : 'pending',
        input.post ?? null,
        input.workBuyout ?? null,
        newId(buyerRoute),
      ],
    );
    return id;
  }
  async function chapter(chapterId = newId(211)): Promise<ChapterCreditEvidence> {
    const offerId = newId(119);
    const postId = newId(211);
    const post = {
      benefit: {
        kind: 'content-post',
        resourceType: 'content.post',
        resource: { route: routeOf(postId), id: postId },
        action: 'post:read',
      },
      creatorAccountId: creator,
      targetSubjectId: workId,
      saleTermsReference: 'content-post-revisions-v1',
      delivery: 'eligible-post-revisions',
      acquisition: 'one-time-account-bound',
      quantity: 1,
    };
    const orderId = await order({ offerId, offerRevision: 1, amount: 350, paid: true, post });
    const entitlementId = newId(buyerRoute);
    await pool.query(
      `INSERT INTO commerce.entitlement (
        route,entitlement_id,account_id,order_id,offer_id,target_subject_id,granted_at,revision,transaction_id,content_post
      ) VALUES ($1,$2,$3,$4,$5,$6,now(),1,$7,$8)`,
      [buyerRoute, entitlementId, buyer, orderId, offerId, workId, newId(buyerRoute), post],
    );
    return {
      orderId,
      orderRevision: 1,
      entitlementId,
      entitlementRevision: 1,
      settlementEvidenceId: newId(buyerRoute),
      chapterBindingRevision: newId(211),
      buyerAccountId: buyer,
      creatorAccountId: creator,
      workId,
      programmeId,
      chapterId,
      currency: 'usd',
      moneyUnit: unit,
      settlement: 'paid',
      entitlementState: 'active',
      principalMinor: 350,
      adjustment: { state: 'complete', refundedPrincipalMinor: 100, dispute: 'none' },
    };
  }
  const quote = (...evidence: ChapterCreditEvidence[]) => quoteWorkUpgrade(offer, buyer, evidence, policy);
  const destination = (value: ReturnType<typeof quote>, overrides: Partial<Parameters<typeof order>[0]> = {}) =>
    order({
      offerId: offer.id,
      offerRevision: offer.revision,
      amount: value.dueMinor,
      paid: false,
      workBuyout: terms,
      ...overrides,
    });
  const pay = (target: string) =>
    pool.query("UPDATE commerce.purchase_order SET settlement='paid' WHERE route=$1 AND order_id=$2", [
      buyerRoute,
      target,
    ]);
  const grant = (target: string) =>
    pool.query(
      `INSERT INTO commerce.entitlement (
        route,entitlement_id,account_id,order_id,offer_id,target_subject_id,granted_at,revision,transaction_id,work_buyout
      ) VALUES ($1,$2,$3,$4,$5,$6,now(),1,$7,$8)`,
      [buyerRoute, newId(buyerRoute), buyer, target, offer.id, workId, newId(buyerRoute), terms],
    );
  const reserve = (target: string, value: ReturnType<typeof quote>) =>
    transaction((client) => reserveWorkUpgradeCredit(client, target, terms, value));
  const finalize = (target: string, state: 'consumed' | 'released') =>
    transaction((client) => finalizeWorkUpgradeCredit(client, buyer, target, state));
  const rows = (target: string) =>
    pool.query<{ state: string; amount: string }>(
      'SELECT state,credit_minor::text AS amount FROM commerce.work_upgrade_credit WHERE route=$1 AND order_id=$2 ORDER BY ordinal',
      [buyerRoute, target],
    );
  return { buyer, chapter, quote, destination, pay, grant, reserve, finalize, rows };
}

test('concurrent reservations cannot double-spend a source; only verified release frees a claim', async () => {
  const f = await fixture();
  const quote = f.quote(await f.chapter());
  const targets = await Promise.all([f.destination(quote), f.destination(quote)]);
  const outcomes = await Promise.allSettled(targets.map((target) => f.reserve(target, quote)));
  const won = outcomes.findIndex((result) => result.status === 'fulfilled' && result.value);
  expect(won).not.toBe(-1);
  const lost = 1 - won;
  expect(outcomes[lost]).toMatchObject({ status: 'rejected', reason: { code: '23505' } });
  expect((await f.rows(targets[won]!)).rows).toEqual([{ state: 'reserved', amount: '250' }]);
  expect((await f.rows(targets[lost]!)).rows).toEqual([]);
  expect(await f.finalize(targets[won]!, 'released')).toBe(0);
  await pool.query(
    "UPDATE commerce.purchase_order SET acquisition_release='no-creation' WHERE route=$1 AND order_id=$2",
    [buyerRoute, targets[won]],
  );
  expect(await f.finalize(targets[won]!, 'released')).toBe(1);
  expect(await f.reserve(targets[lost]!, quote)).toBe(true);
  await f.pay(targets[lost]!);
  expect(await f.finalize(targets[lost]!, 'consumed')).toBe(0);
  await f.grant(targets[lost]!);
  expect(await f.finalize(targets[lost]!, 'consumed')).toBe(1);
  expect(await f.finalize(targets[lost]!, 'consumed')).toBe(0);
  expect((await f.rows(targets[lost]!)).rows).toEqual([{ state: 'consumed', amount: '250' }]);
});

test('different source orders cannot reserve the same canonical chapter or split one destination quote', async () => {
  const f = await fixture();
  const first = await f.chapter();
  const repeated = await f.chapter(first.chapterId);
  const unrelated = await f.chapter();
  const quote = f.quote(first);
  const target = await f.destination(quote);
  expect(await f.reserve(target, quote)).toBe(true);
  await expect(f.reserve(await f.destination(quote), f.quote(repeated))).rejects.toMatchObject({
    code: '23505',
    constraint: 'work_upgrade_credit_live_chapter',
  });
  await expect(f.reserve(target, f.quote(unrelated))).rejects.toMatchObject({
    code: '23505',
    constraint: 'work_upgrade_credit_one_quote',
  });
  expect((await f.rows(target)).rows).toEqual([{ state: 'reserved', amount: '250' }]);
});

test('same-route foreign buyer and stale source revisions fail closed without partially reserving or consuming', async () => {
  const f = await fixture();
  const first = await f.chapter();
  const second = await f.chapter();
  const quote = f.quote(first, second);
  const foreign = await f.destination(quote, { buyer: newId(buyerRoute) });
  const ordinary = await f.destination(quote, { workBuyout: null });
  const foreignSeller = await f.destination(quote, { creatorAccountId: newId(119) });
  const terms = {
    kind: 'work-buyout-v1',
    workId: quote.workId,
    programmeId: newId(211),
    phase: 'early-access',
    delivery: 'current-and-future-eligible-releases',
  } as const;
  const wrongProgramme = await f.destination(quote, { workBuyout: terms });
  for (const refused of [foreign, ordinary, foreignSeller, wrongProgramme]) {
    expect(await f.reserve(refused, quote)).toBe(false);
    expect((await f.rows(refused)).rows).toEqual([]);
  }
  const target = await f.destination(quote);
  await pool.query('UPDATE commerce.purchase_order SET revision=2 WHERE route=$1 AND order_id=$2', [
    buyerRoute,
    first.orderId,
  ]);
  expect(await f.reserve(target, quote)).toBe(false);
  expect((await f.rows(target)).rows).toEqual([]);
  expect(await f.reserve(target, f.quote({ ...first, orderRevision: 2 }, second))).toBe(true);
  await pool.query(
    "UPDATE commerce.entitlement SET revision=2, revoked_at=now(), revoke_reason='refund' WHERE route=$1 AND entitlement_id=$2",
    [buyerRoute, second.entitlementId],
  );
  await f.pay(target);
  await f.grant(target);
  expect(await f.finalize(target, 'consumed')).toBe(0);
  expect((await f.rows(target)).rows).toEqual([
    { state: 'reserved', amount: '250' },
    { state: 'reserved', amount: '250' },
  ]);
});
