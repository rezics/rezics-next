import { expect, test } from 'bun:test';
import { readAccountCommandState } from '../../src/access/account-data.ts';
import { GrantDeniedError } from '../../src/access/grant-commands.ts';
import { readNativeAccessTime } from '../../src/access/native-time.ts';
import { releaseOperationalTime, runCommand, type CommandAuthorization } from '../../src/command/command.ts';
import { advanceCommerceErasure } from '../../src/commerce/erasure-participant.ts';
import { createPrepaidAuthorSupportReader } from '../../src/commerce/prepaid-author-support-read.ts';
import {
  capturePrepaidAuthorSupport,
  readAdmittedPrepaidAuthorSupportTerms,
} from '../../src/commerce/prepaid-author-support-store.ts';
import { readOrderPaidDisposition } from '../../src/commerce/store.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase } from '../support/growth.ts';

test('captures admitted prepaid terms once and erases them separately from the original payment', async () => {
  const db = await openGrowthDatabase();
  const { admin, pool } = db;
  const route = 0x0b10;
  const buyerAccountId = newId(route);
  const peer = newId(route);
  const sellerAccountId = newId(0x0b20);
  const beneficiaryAccountId = newId(0x0b30);
  const orderId = newId(route);
  const offerId = newId(routeOf(sellerAccountId)!);
  const targetSubjectId = newId(0x0b40);
  const offerRevision = 2;
  const terms = {
    kind: 'prepaid-author-support',
    term: '30-days',
    buyerAccountId,
    sellerAccountId,
    beneficiaryAccountId,
    targetSubjectId,
    orderId,
    offerId,
    offerRevision,
  } as const;
  try {
    for (const id of [buyerAccountId, peer, sellerAccountId, beneficiaryAccountId])
      await admin.query(
        `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
         VALUES ($1,$2,'actor','active',$3)`,
        [routeOf(id), id, Bun.randomUUIDv7()],
      );
    // Compose a closed fixture order capability for this admitted offer and buyer.
    const authorization: CommandAuthorization = {
      action: 'order:create',
      resource: { route, id: orderId },
      async authorize(tx) {
        const state = await readAccountCommandState(tx, route, buyerAccountId);
        if (state?.state !== 'active' || state.kind !== 'actor' || state.fenced) throw new GrantDeniedError();
        return 'execute';
      },
      denied: () => new GrantDeniedError(),
    };
    let effects = 0;
    const purchase = () =>
      runCommand(
        pool,
        {
          partition: partitionOf(route),
          principal: { kind: 'account', id: buyerAccountId },
          basis: { clientId: 'prepaid-fixture', requestedBy: null },
          receipt: {
            kind: 'commerce.test.prepaid-order',
            key: purchaseKey,
            digest: new Uint8Array(32).fill(1),
          },
          authorization,
        },
        async (tx, { transactionId }) => {
          effects++;
          await tx.query(
            `INSERT INTO commerce.purchase_order
              (route,order_id,buyer_account_id,creator_account_id,offer_id,offer_revision,target_subject_id,
               title,currency,unit_amount_minor,tax_code,royalty_basis_points,settlement,revision,created_at,updated_at,transaction_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'Private support','usd',1200,'txcd_10000000',9000,'pending',1,
                     '2026-08-01T10:00:00Z','2026-08-01T10:00:00Z',$8)`,
            [route, orderId, buyerAccountId, sellerAccountId, offerId, offerRevision, targetSubjectId, transactionId],
          );
          await expect(capturePrepaidAuthorSupport(tx, { ...terms, offerRevision: 1 })).rejects.toBeInstanceOf(
            GrantDeniedError,
          );
          await capturePrepaidAuthorSupport(tx, terms);
          await capturePrepaidAuthorSupport(tx, terms);
          await expect(capturePrepaidAuthorSupport(tx, { ...terms, term: '90-days' })).rejects.toBeInstanceOf(
            GrantDeniedError,
          );
          await expect(
            capturePrepaidAuthorSupport(tx, { ...terms, beneficiaryAccountId: sellerAccountId }),
          ).rejects.toBeInstanceOf(GrantDeniedError);
          return {
            value: { orderId },
            events: [
              { type: 'com.rezics.commerce.order.created.v1', subject: orderId, data: { orderId, testOnly: true } },
            ],
          };
        },
      );
    const purchaseKey = crypto.randomUUID();
    const capture = await purchase();
    expect(capture.value).toEqual({ orderId });
    expect(await purchase()).toEqual({ ...capture, replayed: true });
    expect(effects).toBe(1);
    await expect(capturePrepaidAuthorSupport(pool, terms)).rejects.toThrow('No authorized live command transaction');
    await expect(
      admin.query(`UPDATE commerce.prepaid_author_support SET term='one-year' WHERE (route,order_id)=($1,$2)`, [
        route,
        orderId,
      ]),
    ).rejects.toMatchObject({ code: '23514' });
    const captured = () =>
      admin.query(
        `SELECT term,beneficiary_account_id AS beneficiary,transaction_id AS transaction
         FROM commerce.prepaid_author_support WHERE (route,order_id)=($1,$2)`,
        [route, orderId],
      );
    expect((await captured()).rows).toEqual([
      { term: '30-days', beneficiary: beneficiaryAccountId, transaction: capture.transactionId },
    ]);

    const read = createPrepaidAuthorSupportReader(pool, readAdmittedPrepaidAuthorSupportTerms);
    const status = async (at: string, overrides: Partial<Parameters<typeof read>[0]> = {}) => {
      const context = { pool, deadline: deadlineFor(8_000) };
      const time = await readNativeAccessTime(context, undefined, at);
      try {
        return await read({ ...terms, ...overrides, time, deadline: context.deadline });
      } finally {
        releaseOperationalTime(time);
      }
    };
    const inactive = { state: 'inactive' } as const;
    const paidAt = '2026-08-02T12:00:00.000Z';
    const confirmedAt = '2026-08-06T12:00:00.000Z';
    const active = { state: 'active', startsAt: paidAt, expiresAt: '2026-09-01T12:00:00.000Z' } as const;
    expect(await status(confirmedAt)).toEqual(inactive);
    const paidTransaction = Bun.randomUUIDv7();
    // Provision the payment owner's original verified transition, with no external payment call.
    await admin.query(
      `UPDATE commerce.purchase_order
       SET settlement='paid',revision=2,checkout_session_id='cs_test_PrepaidSupport',
           checkout_url='https://example.test/private-support',checkout_expires_at='2026-08-03T00:00:00Z',
           payment_intent_id='pi_PrepaidSupport',amount_tax_minor=0,observed_at=$3,updated_at=$3,
           transaction_id=$4,first_paid_at=$3,first_paid_transaction_id=$4,
           paid_disposition='confirmed',paid_disposition_at=$3
       WHERE (route,order_id)=($1,$2)`,
      [route, orderId, paidAt, paidTransaction],
    );
    expect(await status(confirmedAt)).toEqual(active);
    expect(await status(confirmedAt, { buyerAccountId: peer })).toEqual(inactive);
    expect(await status(confirmedAt, { beneficiaryAccountId: sellerAccountId })).toEqual(inactive);
    expect(await status(confirmedAt, { sellerAccountId: beneficiaryAccountId })).toEqual(inactive);
    expect(await status(confirmedAt, { offerRevision: 1 })).toEqual(inactive);
    expect(await status(confirmedAt, { targetSubjectId: newId(routeOf(targetSubjectId)!) })).toEqual(inactive);
    const disposition = (state: string, at: string) =>
      admin.query(
        `UPDATE commerce.purchase_order SET paid_disposition=$3,paid_disposition_at=$4
         WHERE (route,order_id)=($1,$2)`,
        [route, orderId, state, at],
      );
    for (const [state, at] of [
      ['refund', '2026-08-03T12:00:00.000Z'],
      ['dispute', '2026-08-04T12:00:00.000Z'],
    ] as const) {
      await disposition(state, at);
      expect(await status(at)).toEqual(inactive);
    }
    await disposition('confirmed', confirmedAt);
    expect(await status(confirmedAt)).toEqual(active);
    expect(await status(active.expiresAt)).toEqual({ ...active, state: 'expired' });

    await admin.query("UPDATE access.account SET state='deleted',authn_fenced=true WHERE (route,account_id)=($1,$2)", [
      route,
      buyerAccountId,
    ]);
    await admin.query('INSERT INTO access.erasure (route,account_id,version,at) VALUES ($1,$2,1,clock_timestamp())', [
      route,
      buyerAccountId,
    ]);
    expect(await status(confirmedAt)).toEqual(inactive);
    let outcome = await advanceCommerceErasure(pool, buyerAccountId);
    for (let page = 0; page < 8 && outcome === 'more'; page++)
      outcome = await advanceCommerceErasure(pool, buyerAccountId);
    expect(outcome).toBe('pending');
    expect((await captured()).rows).toEqual([]);
    expect(await advanceCommerceErasure(pool, buyerAccountId)).toBe('pending');
    expect(
      await readOrderPaidDisposition(pool, {
        orderId,
        buyerAccountId,
        creatorAccountId: sellerAccountId,
        offerId,
        offerRevision,
      }),
    ).toEqual({
      firstPaidAt: paidAt,
      transactionId: paidTransaction,
      disposition: { state: 'confirmed', observedAt: confirmedAt },
    });
  } finally {
    await db.close();
  }
}, 90_000);
