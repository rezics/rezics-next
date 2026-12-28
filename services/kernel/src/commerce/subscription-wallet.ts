import type { PoolClient } from 'pg';
import type { AssetSaleLedger, AssetSaleOrder } from '../economy/asset-sale-contract.ts';
import { ProblemError } from '../http/problem-error.ts';
import { newId, routeOf } from '../route/route.ts';
import { periodEnds, periodStatus, type Cadence } from './subscription-period.ts';

/** The owner supplies a private product key, immutable reviewed terms and a live buyer admission.
 * Operations share the caller's transaction and book lock. No remote charge leaves this transaction.
 */
type Terms = {
  price: string;
  cadence: Cadence;
  creators: AssetSaleOrder['creators'];
  feeBps: number;
  binding: string;
  agreement: string;
};
export type WalletPeriod<T extends Terms> = {
  subscription_id: string;
  plan_id: string;
  revision: number;
  terms: T;
  renewal_consent: boolean;
  starts_at: Date;
  ends_at: Date;
  cancelled_at: Date | null;
  period_id: string;
  charge_tx: string;
};
export function periodState<T extends Terms>(row: WalletPeriod<T>, now: Date) {
  return periodStatus(
    {
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      cadence: row.terms.cadence,
      renewalConsent: row.renewal_consent,
      cancelled: !!row.cancelled_at,
    },
    now,
  );
}

const conflict = (): never => {
  throw new ProblemError('conflict', { detail: 'Review the current subscription and terms.' });
};

export type SubscriptionLedger = Pick<AssetSaleLedger<PoolClient>, 'bookId' | 'assetId' | 'charge' | 'settle'>;

export function walletSubscriptions<T extends Terms>(product: string, ledger: SubscriptionLedger) {
  const { bookId } = ledger;
  const query = `SELECT s.*, p.charge_tx FROM commerce.test_subscription s
 JOIN commerce.test_subscription_period p USING(book_id, product, subscription_id, period_id)
 WHERE s.book_id=$1 AND s.product=$2 AND s.buyer_id=$3`;
  const args = (buyer: string) => [bookId, product, buyer];
  // Keep the enrolment screen and its write check independent of history pagination.
  async function occupied(tx: PoolClient, buyer: string, now: Date, lock = false) {
    const rows = await tx.query<{ plan_id: string }>(
      `
      SELECT plan_id FROM commerce.test_subscription
      WHERE book_id=$1 AND product=$2 AND buyer_id=$3 AND (ends_at>$4 OR
      (renew_before>$4 AND renewal_consent AND cancelled_at IS NULL))
      LIMIT 9` + (lock ? ' FOR UPDATE' : ''),
      [...args(buyer), now],
    );
    return rows.rows.map((row) => row.plan_id);
  }
  async function pay(
    tx: PoolClient,
    buyer: string,
    subscriptionId: string,
    periodId: string,
    terms: T,
    start: Date,
    end: Date,
  ) {
    const order = {
      orderId: periodId,
      buyerId: buyer,
      grossUnits: terms.price,
      refundedUnits: '0',
      feeBps: terms.feeBps,
      creators: terms.creators,
    };
    const charge = await ledger.charge(tx, order);
    const settlement = await ledger.settle(tx, order);
    await tx.query(
      `INSERT INTO commerce.test_subscription_period
     (book_id,product,subscription_id,period_id,starts_at,ends_at,charge_tx,settlement)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [bookId, product, subscriptionId, periodId, start, end, charge.transactionId, JSON.stringify(settlement)],
    );
  }
  return {
    occupied,
    async list(tx: PoolClient, buyer: string, before?: string) {
      return (
        await tx.query<WalletPeriod<T>>(
          query +
            ` AND ($4::uuid IS NULL OR s.subscription_id<$4)
         ORDER BY s.subscription_id DESC LIMIT 5`,
          [...args(buyer), before ?? null],
        )
      ).rows;
    },
    async current(tx: PoolClient, buyer: string, now: Date) {
      return (
        await tx.query<WalletPeriod<T>>(
          query + ` AND s.starts_at<=$4 AND s.ends_at>$4 ORDER BY s.subscription_id LIMIT 8`,
          [...args(buyer), now],
        )
      ).rows;
    },
    async get(tx: PoolClient, buyer: string, subscriptionId: string, write: boolean) {
      const row = (
        await tx.query<WalletPeriod<T>>(
          query + ' AND s.subscription_id=$4' + (write ? ' FOR UPDATE OF s' : ' FOR SHARE OF s'),
          [...args(buyer), subscriptionId],
        )
      ).rows[0];
      if (!row) throw new ProblemError('not_found');
      return row;
    },
    async start(tx: PoolClient, buyer: string, planId: string, terms: T, renewalConsent: boolean, now: Date) {
      const live = await occupied(tx, buyer, now, true);
      if (live.length >= 8 || live.includes(planId)) return conflict();
      const subscriptionId = newId(routeOf(buyer)!);
      const periodId = newId(routeOf(buyer)!);
      const end = new Date(periodEnds(now.getTime(), terms.cadence));
      await tx.query(
        `INSERT INTO commerce.test_subscription
        (book_id,product,buyer_id,subscription_id,plan_id,terms,renewal_consent,starts_at,ends_at,period_id,renew_before)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          ...args(buyer),
          subscriptionId,
          planId,
          JSON.stringify(terms),
          renewalConsent,
          now,
          end,
          periodId,
          new Date(periodEnds(end.getTime(), terms.cadence)),
        ],
      );
      await pay(tx, buyer, subscriptionId, periodId, terms, now, end);
      return subscriptionId;
    },
    async renew(tx: PoolClient, buyer: string, row: WalletPeriod<T>, currentAgreement: string, now: Date) {
      const { due, nextEnd } = periodState(row, now);
      if (!due || row.terms.agreement !== currentAgreement) return conflict();
      const periodId = newId(routeOf(buyer)!);
      const result = await tx.query(
        `UPDATE commerce.test_subscription SET starts_at=ends_at,ends_at=$6,period_id=$7,revision=revision+1,renew_before=$8
       WHERE book_id=$1 AND product=$2 AND buyer_id=$3 AND subscription_id=$4 AND revision=$5 AND renewal_consent AND cancelled_at IS NULL`,
        [
          ...args(buyer),
          row.subscription_id,
          row.revision,
          nextEnd,
          periodId,
          new Date(periodEnds(nextEnd.getTime(), row.terms.cadence)),
        ],
      );
      if (result.rowCount !== 1) return conflict();
      await pay(tx, buyer, row.subscription_id, periodId, row.terms, row.ends_at, nextEnd);
    },
    async cancel(tx: PoolClient, buyer: string, row: WalletPeriod<T>) {
      const result = await tx.query(
        `UPDATE commerce.test_subscription SET renewal_consent=false,cancelled_at=clock_timestamp(),revision=revision+1
       WHERE book_id=$1 AND product=$2 AND buyer_id=$3 AND subscription_id=$4 AND revision=$5 AND renewal_consent AND cancelled_at IS NULL`,
        [...args(buyer), row.subscription_id, row.revision],
      );
      if (result.rowCount !== 1) return conflict();
    },
  };
}
