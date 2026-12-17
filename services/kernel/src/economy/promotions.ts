import { Value } from 'typebox/value';
import {
  promotionRule,
  saleWindow,
  validWindow,
  type AppliedPromotion,
  type Promotion,
  type SaleWindow,
} from './promotion-contract.ts';

export type PriceLine = Readonly<{ id: string; units: string; sale?: SaleWindow | null }>;
type Counts = { used: number; byBuyer: number };
export type PriceContext = {
  assetId: string;
  now: Date;
  code?: string | undefined;
  counts: ReadonlyMap<string, Counts>;
};
type Savings = { promotion: AppliedPromotion; discounts: Map<string, bigint>; total: bigint };

export function validatePromotions(rules: readonly Promotion[], assetId: string, targets?: ReadonlySet<string>) {
  const ids = new Set<string>();
  if (rules.length > 128) throw new Error('Too many promotion rules.');
  for (const rule of rules) {
    if (
      !Value.Check(promotionRule, rule) ||
      !validWindow(rule) ||
      ids.has(rule.id) ||
      rule.assetId !== assetId ||
      (targets && rule.targets.some((key) => !targets.has(key)))
    )
      throw new Error('Invalid promotion definition.');
    ids.add(rule.id);
  }
}

// Allocate in whole units. A payable line must still fund its own receipt and refund.
function allocate(rows: readonly PriceLine[], subtotal: bigint, discount: bigint) {
  const parts = rows.map(({ id, units }) => {
    const base = BigInt(units);
    const weighted = base * discount;
    return { id, base, value: weighted / subtotal, remainder: weighted % subtotal };
  });
  let remaining = discount - parts.reduce((sum, row) => sum + row.value, 0n);
  parts.sort((a, b) => (a.remainder === b.remainder ? (a.id < b.id ? -1 : 1) : a.remainder > b.remainder ? -1 : 1));
  while (remaining > 0n) {
    for (const row of parts) {
      if (remaining === 0n) break;
      if (row.value + 1n < row.base) {
        row.value++;
        remaining--;
      }
    }
  }
  return new Map(parts.map((row) => [row.id, row.value]));
}

/** One settlement asset per request. A zero line already belongs to the buyer and can complete a set. */
export function priceWithPromotions(lines: readonly PriceLine[], rules: readonly Promotion[], context: PriceContext) {
  validatePromotions(rules, context.assetId);
  const now = context.now.toISOString();
  const applies = (rule: { startsAt?: string | undefined; endsAt?: string | undefined }) =>
    (!rule.startsAt || now >= rule.startsAt) && (!rule.endsAt || now < rule.endsAt);
  const index = new Map(lines.map((line) => [line.id, line]));
  if (
    lines.length > 128 ||
    index.size !== lines.length ||
    lines.some(
      (line) =>
        !line.id ||
        !/^(0|[1-9][0-9]{0,17})$/.test(line.units) ||
        (line.sale && (!Value.Check(saleWindow, line.sale) || !validWindow(line.sale))),
    )
  )
    throw new Error('Invalid price lines.');
  const sum = (rows: readonly PriceLine[]) => rows.reduce((acc, row) => acc + BigInt(row.units), 0n);
  const subtotal = sum(lines);
  const scheduled = new Map<string, bigint>();
  let saleEnd: string | undefined;
  let total = 0n;
  for (const { id, units, sale } of lines) {
    if (!sale || !applies(sale)) continue;
    const off = (BigInt(units) * BigInt(sale.bps)) / 10000n;
    if (!off) continue;
    scheduled.set(id, off);
    total += off;
    if (!saleEnd || sale.endsAt < saleEnd) saleEnd = sale.endsAt;
  }
  let best: Savings | null =
    total > 0n
      ? { total, discounts: scheduled, promotion: { id: 'sale:scheduled', label: 'Scheduled sale', endsAt: saleEnd! } }
      : null;
  let coupon: Savings | null = null;
  for (const rule of rules) {
    if (!applies(rule) || (rule.code !== undefined && rule.code !== context.code)) continue;
    const counts = context.counts.get(rule.id);
    if (
      (rule.maxUses && (counts?.used ?? 0) >= rule.maxUses) ||
      (rule.perBuyer && (counts?.byBuyer ?? 0) >= rule.perBuyer)
    )
      continue;
    if (rule.requireAll && !rule.targets.every((id) => index.has(id))) continue;
    const rows = rule.targets.flatMap((id) => {
      const line = index.get(id);
      return line && line.units !== '0' ? [line] : [];
    });
    const value = sum(rows);
    if (!value || value < BigInt(rule.minSpend ?? '0')) continue;
    const reward = rule.benefit;
    const requested =
      reward.kind === 'percent'
        ? (value * BigInt(reward.bps)) / 10000n
        : reward.kind === 'amount'
          ? BigInt(reward.units)
          : value - BigInt(reward.units);
    if (requested <= 0n) continue;
    const cap = value - BigInt(rows.length);
    if (cap <= 0n || (reward.kind === 'set-price' && requested > cap)) continue;
    const saved = requested > cap ? cap : requested;
    const previous: Savings | null = rule.code ? coupon : best;
    if (previous && (previous.total > saved || (previous.total === saved && previous.promotion.id < rule.id))) continue;
    const candidate: Savings = {
      promotion: { id: rule.id, label: rule.label, ...(rule.endsAt ? { endsAt: rule.endsAt } : {}) },
      discounts: allocate(rows, value, saved),
      total: saved,
    };
    if (rule.code) coupon = candidate;
    else best = candidate;
  }
  // Never silently drop a supplied coupon, or replace a better automatic saving with it.
  if (context.code !== undefined) {
    if (!coupon || coupon.total < (best?.total ?? 0n)) return null;
    best = coupon;
  }
  const discount = best?.total ?? 0n;
  return {
    subtotal: String(subtotal),
    discount: String(discount),
    total: String(subtotal - discount),
    promotion: best?.promotion ?? null,
    lines: lines.map(({ id, units }) => {
      const saved = best?.discounts.get(id) ?? 0n;
      return { id, units: String(BigInt(units) - saved), discount: String(saved) };
    }),
  };
}
