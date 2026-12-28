import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { solvePackages } from '@rezics/distribution/solver';
import { priceWithPromotions, type PriceContext } from '../economy/promotions.ts';
import type { Promotion, SaleWindow } from '../economy/promotion-contract.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Approval, ShopOffer, Inventory, ShopQuote } from './asset-shop-contract.ts';

export const digest = (input: Buffer | string) => createHash('sha256').update(input).digest('hex');
export const fingerprint = (input: unknown) => digest(canonicalize(input)!);

export function validateOffer(offer: Approval, ids?: ReadonlySet<string>) {
  if (
    offer.creators.reduce((sum, row) => sum + row.shareBps, 0) !== 10000 ||
    new Set(offer.creators.map((row) => row.accountId)).size !== offer.creators.length ||
    new Set(offer.files.map((row) => row.name.toLowerCase())).size !== offer.files.length ||
    new Set(offer.files.map((row) => row.sha256)).size !== offer.files.length ||
    offer.requires.some((id) => (ids && !ids.has(id)) || id === offer.id) ||
    !offer.license.terms.trim()
  )
    throw new Error('Ambiguous test shop offer.');
}

export type Listing = {
  offer_id: string;
  definition: string;
  revision: number;
  active: boolean;
  price: string;
  sale: SaleWindow | null;
};
export type Item = { offer: ShopOffer; definition: string; creators: Approval['creators']; revision: number };
export function benefitKey(offer: Omit<ShopOffer, 'price' | 'active' | 'owned' | 'stamp' | 'sale'>) {
  const { kind, productId, targetId, version, files, license, requires } = offer;
  return fingerprint({ kind, productId, targetId, version, files, license, requires });
}
export function listedItems(inventory: Inventory, settings: Listing[], owned: ReadonlyMap<string, string>) {
  const items = new Map<string, Item>();
  for (const approved of inventory.offers) {
    const { creators, active: initial, price: initialPrice, ...facts } = approved;
    const definition = fingerprint(approved);
    const setting = settings.find((row) => row.offer_id === approved.id);
    // A changed operator definition retires prior price overrides and needs deliberate republication.
    const current = setting?.definition === definition ? setting : undefined;
    const revision = setting?.revision ?? 0;
    const price = current?.price ?? initialPrice;
    const active = current?.active ?? (!setting && initial);
    const sale = current?.sale ?? null;
    const stamp = fingerprint({
      definition,
      sale,
      revision,
      price,
      active,
      asset: inventory.assetId,
      fee: inventory.feeBps,
      escrowAccountId: inventory.escrowAccountId,
      feeAccountId: inventory.feeAccountId,
    });
    const previous = owned.get(approved.id);
    const matches = previous === benefitKey(facts);
    items.set(approved.id, {
      definition,
      revision,
      creators,
      offer: { ...facts, price, active: active && (!previous || matches), owned: matches, stamp, sale },
    });
  }
  return items;
}

function stale(): never {
  throw new ProblemError('conflict', { detail: 'Review the current offers and licenses again.' });
}

/** The seller nominates exact prerequisite offers. Use the shared solver to enforce one edition per
 * product, collapse diamonds and report cycles. An independently acquired license remains paid. */
export function priceCart(
  items: Map<string, Item>,
  ids: string[],
  buyer: string,
  assetId: string,
  bookId: string,
  rules: readonly Promotion[],
  context: PriceContext,
): ShopQuote {
  const ref = (id: string) => {
    const item = items.get(id);
    if (!item) return stale();
    return { packageId: item.offer.productId, releaseId: id };
  };
  const plan = solvePackages({
    roots: ids.map(ref),
    candidates: [...items.values()].map(({ offer }) => ({
      ...ref(offer.id),
      version: offer.version,
      requires: offer.requires.map(ref),
    })),
  });
  if (plan.status !== 'resolved' || plan.selected.length > 12) return stale();
  const selected = plan.selected.map(({ releaseId: id }) => {
    const { offer, creators } = items.get(id)!;
    if ((!offer.active && !offer.owned) || creators.some((row) => row.accountId === buyer)) return stale();
    return { id, units: offer.owned ? '0' : offer.price, sale: offer.sale };
  });
  const priced = priceWithPromotions(selected, rules, context);
  if (!priced) return stale();
  const lines = priced.lines.map((line) => {
    const { offer } = items.get(line.id)!;
    return { ...line, stamp: offer.stamp, owned: offer.owned };
  });
  const applied = rules.find((rule) => rule.id === priced.promotion?.id);
  const quote = fingerprint({ bookId, buyer, assetId, ids, lines, promotion: priced.promotion, rule: applied ?? null });
  return { ...priced, quote, lines, assetId, cycles: plan.cycles.map((group) => group.map((ref) => ref.releaseId)) };
}
