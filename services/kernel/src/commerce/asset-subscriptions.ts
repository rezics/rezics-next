import type { PoolClient } from 'pg';
import type { Promotion } from '../economy/promotion-contract.ts';
import { ProblemError } from '../http/problem-error.ts';
import type {
  Approval,
  BenefitRequest,
  Inventory,
  ShopPage,
  DeliverySource,
  ShopPlan,
  ShopReceipt,
  SubscriptionAction,
  SubscriptionPage,
} from './asset-shop-contract.ts';
import { benefitKey, fingerprint, type Item } from './asset-shop-model.ts';
import { periodState, walletSubscriptions, type SubscriptionLedger, type WalletPeriod } from './subscription-wallet.ts';

export const subscriptionProduct = 'asset-shop';
type Offer = ShopPage['orders'][number]['offer'];
type Terms = {
  agreement: string;
  binding: string;
  price: string;
  cadence: ShopPlan['cadence'];
  creators: Approval['creators'];
  plan: ShopPlan;
  contents: Offer[];
  keys: Record<string, string>;
  feeBps: number;
};
type Paid = WalletPeriod<Terms>;
type Listings = Map<string, Item>;

function unavailable(): never {
  throw new ProblemError('conflict', { detail: 'Review the subscription, benefits and current period.' });
}
function missing(): never {
  throw new ProblemError('not_found');
}
const clock = async (tx: PoolClient) => (await tx.query<{ now: Date }>('SELECT clock_timestamp() AS now')).rows[0]!.now;

export function assetSubscriptions(
  ledger: SubscriptionLedger,
  inventory: Inventory,
  binding: string,
  selling: (tx: PoolClient, account: string) => Promise<void>,
) {
  const periods = walletSubscriptions<Terms>(subscriptionProduct, ledger);
  const { bookId, assetId } = ledger;
  const { feeBps, plans = [] } = inventory;
  const product = subscriptionProduct;
  const stock = new Map(inventory.offers.map((offer) => [offer.id, offer]));
  const keys = new Map(inventory.offers.map((offer) => [offer.id, benefitKey(offer)]));
  function proposal(plan: ShopPlan, buyer: string, items: Listings): Terms | null {
    const targets = [...new Set([...plan.access, ...plan.discountTargets])];
    if (targets.some((id) => !items.get(id)?.offer.active)) return null;
    const creators = stock.get(plan.access[0]!)!.creators;
    if (creators.some((row) => row.accountId === buyer)) return null;
    const contents = plan.access.map((id) => {
      const { creators: _, active: __, ...offer } = stock.get(id)!;
      return offer;
    });
    const values = {
      binding,
      price: plan.price,
      cadence: plan.cadence,
      creators,
      plan,
      contents,
      keys: Object.fromEntries(targets.map((id) => [id, keys.get(id)!])),
      feeBps,
    };
    return { ...values, agreement: fingerprint({ product, buyer, ...values }) };
  }
  function matches(row: Paid, id: string) {
    return row.terms.binding === binding && keys.has(id) && row.terms.keys[id] === keys.get(id);
  }
  async function claims(tx: PoolClient, buyer: string, row: Paid) {
    const result = await tx.query<{ target: string; period_id: string }>(
      `SELECT target,period_id FROM commerce.test_subscription_claim
      WHERE book_id=$1 AND product=$2 AND buyer_id=$3 AND subscription_id=$4`,
      [bookId, product, buyer, row.subscription_id],
    );
    return {
      claimed: result.rows.map((item) => item.target).sort(),
      remaining: row.terms.plan.keep - result.rows.filter((item) => item.period_id === row.period_id).length,
    };
  }
  async function credits(tx: PoolClient, buyer: string, row: Paid) {
    if (row.terms.plan.credits === '0') return '0';
    const used = (
      await tx.query<{ used: string }>(
        `SELECT COALESCE(sum(discount),0)::text AS used FROM economy.promotion_redemption
      WHERE book_id=$1 AND campaign_id=$2 AND buyer_id=$3`,
        [bookId, 'member-credit-' + row.period_id, buyer],
      )
    ).rows[0]!.used;
    const remaining = BigInt(row.terms.plan.credits) - BigInt(used);
    return remaining > 0n ? String(remaining) : '0';
  }
  return {
    async holdings(tx: PoolClient, buyer: string, owned: Map<string, string>, sources?: Map<string, DeliverySource>) {
      const result = await tx.query<{
        target: string;
        benefit_key: string;
        binding: string;
        subscription_id: string;
        charge_tx: string;
      }>(
        `SELECT c.target,c.benefit_key,c.binding,c.subscription_id,p.charge_tx FROM commerce.test_subscription_claim c
        JOIN commerce.test_subscription_period p USING(book_id,product,subscription_id,period_id)
        WHERE c.book_id=$1 AND c.product=$2 AND c.buyer_id=$3 AND c.target=ANY($4::text[])`,
        [bookId, product, buyer, [...keys.keys()]],
      );
      for (const row of result.rows) {
        if (row.binding !== binding || row.benefit_key !== keys.get(row.target)) continue;
        owned.set(row.target, row.benefit_key);
        if (sources && !sources.has(row.target))
          sources.set(row.target, { kind: 'claim', subscriptionId: row.subscription_id, transactionId: row.charge_tx });
      }
      // Time-limited access can deliver but must never make an independent licence free.
      if (!sources) return;
      for (const period of await periods.current(tx, buyer, await clock(tx))) {
        for (const id of period.terms.plan.access) {
          if (!sources.has(id) && matches(period, id))
            sources.set(id, {
              kind: 'period',
              subscriptionId: period.subscription_id,
              transactionId: period.charge_tx,
              endsAt: period.ends_at.toISOString(),
            });
        }
      }
    },
    async promotions(tx: PoolClient, buyer: string): Promise<Promotion[]> {
      const result: Promotion[] = [];
      for (const row of await periods.current(tx, buyer, await clock(tx))) {
        const { plan } = row.terms;
        const targets = plan.discountTargets.filter((id) => matches(row, id));
        if (!targets.length) continue;
        const rule = {
          label: plan.title,
          assetId,
          targets,
          requireAll: false,
          startsAt: row.starts_at.toISOString(),
          endsAt: row.ends_at.toISOString(),
        };
        if (plan.discountBps)
          result.push({
            ...rule,
            id: 'member-price-' + row.period_id,
            benefit: { kind: 'percent', bps: plan.discountBps },
          });
        const units = await credits(tx, buyer, row);
        if (units !== '0')
          result.push({ ...rule, id: 'member-credit-' + row.period_id, benefit: { kind: 'amount', units } });
      }
      return result;
    },
    async list(tx: PoolClient, buyer: string, items: Listings, before?: string): Promise<SubscriptionPage> {
      const rows = await periods.list(tx, buyer, before);
      const now = await clock(tx);
      const occupied = await periods.occupied(tx, buyer, now);
      const available = plans.flatMap((plan) => {
        const terms = proposal(plan, buyer, items);
        return terms ? [{ plan, review: terms.agreement, contents: terms.contents }] : [];
      });
      const subscriptions: SubscriptionPage['subscriptions'] = [];
      for (const row of rows.slice(0, 4)) {
        if (row.terms.binding !== binding) throw new ProblemError('dependency_unavailable');
        const { plan, contents, agreement: review } = row.terms;
        const { active, renewing, due } = periodState(row, now);
        const { claimed, remaining } = await claims(tx, buyer, row);
        const downloadable = plan.access.filter((id) => matches(row, id) && (active || claimed.includes(id)));
        const valid = available.some((item) => item.review === review);
        subscriptions.push({
          subscriptionId: row.subscription_id,
          revision: row.revision,
          periodId: row.period_id,
          transactionId: row.charge_tx,
          startsAt: row.starts_at.toISOString(),
          endsAt: row.ends_at.toISOString(),
          plan,
          contents,
          review,
          active,
          renewing,
          due: due && valid,
          remainingClaims: active ? remaining : 0,
          claimed,
          downloadable,
          claimable:
            active && remaining > 0
              ? downloadable.filter((id) => !claimed.includes(id) && !items.get(id)?.offer.owned)
              : [],
          remainingCredits: active ? await credits(tx, buyer, row) : '0',
        });
      }
      return {
        assetId,
        feeBps,
        plans: occupied.length >= 8 ? [] : available.filter((entry) => !occupied.includes(entry.plan.id)),
        subscriptions,
        next: rows.length > 4 ? rows[3]!.subscription_id : null,
      };
    },
    async apply(tx: PoolClient, buyer: string, items: Listings, input: SubscriptionAction): Promise<ShopReceipt> {
      const now = await clock(tx);
      const receipt = { operation: input.kind, orders: [] };
      if (input.kind === 'subscribe') {
        const plan = plans.find((plan) => plan.id === input.planId);
        const terms = plan && proposal(plan, buyer, items);
        if (
          !terms ||
          input.acceptTerms !== true ||
          typeof input.allowRenewal !== 'boolean' ||
          terms.agreement !== input.review
        )
          return unavailable();
        await selling(tx, terms.creators[0]!.accountId);
        const subscriptionId = await periods.start(tx, buyer, plan!.id, terms, input.allowRenewal, now);
        return { ...receipt, subscriptionId };
      }
      const { subscriptionId } = input;
      const row = await periods.get(tx, buyer, subscriptionId, true);
      if (row.revision !== input.revision) return unavailable();
      if (input.kind === 'cancel') {
        await periods.cancel(tx, buyer, row);
      } else if (input.kind === 'renew') {
        const plan = plans.find((plan) => plan.id === row.plan_id);
        const terms = plan && proposal(plan, buyer, items);
        if (!terms || terms.agreement !== row.terms.agreement) return unavailable();
        await selling(tx, terms.creators[0]!.accountId);
        await periods.renew(tx, buyer, row, terms.agreement, now);
      } else {
        const { offerId } = input;
        if (
          input.acceptTerms !== true ||
          !periodState(row, now).active ||
          !row.terms.plan.access.includes(offerId) ||
          !matches(row, offerId) ||
          items.get(offerId)?.offer.owned ||
          (await claims(tx, buyer, row)).remaining <= 0
        )
          return unavailable();
        const result = await tx.query(
          `INSERT INTO commerce.test_subscription_claim
          (book_id,product,buyer_id,subscription_id,period_id,target,benefit_key,binding)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
          [bookId, product, buyer, subscriptionId, row.period_id, offerId, row.terms.keys[offerId], binding],
        );
        if (result.rowCount !== 1) return unavailable();
        await tx.query(
          'UPDATE commerce.test_subscription SET revision=revision+1 WHERE book_id=$1 AND product=$2 AND subscription_id=$3',
          [bookId, product, subscriptionId],
        );
      }
      return { ...receipt, subscriptionId };
    },
    async file(tx: PoolClient, buyer: string, input: BenefitRequest) {
      const row = await periods.get(tx, buyer, input.subscriptionId, false);
      const { offerId } = input;
      const offer = row.terms.contents.find((item) => item.id === offerId);
      if (!offer || !matches(row, offerId) || benefitKey(offer) !== keys.get(offerId)) return missing();
      if (!periodState(row, await clock(tx)).active && !(await claims(tx, buyer, row)).claimed.includes(offerId))
        return missing();
      return offer;
    },
  };
}
