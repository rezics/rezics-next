import { parseArgs } from 'node:util';
import { Value } from 'typebox/value';
import { assetInventorySchema } from '../src/commerce/asset-shop-contract.ts';
import { benefitKey, fingerprint, listedItems, priceCart, validateOffer } from '../src/commerce/asset-shop-model.ts';
import { readStockDefinition } from '../src/commerce/asset-shop-stock.ts';
import { validatePromotions } from '../src/economy/promotions.ts';
import { promotionCode, saleWindow, validWindow } from '../src/economy/promotion-contract.ts';
import { newId } from '../src/route/route.ts';

// Offline review only. Merchant-provided markets and units are independent. There is no
// resident detection, currency conversion, listing change, campaign reservation or payout.
const one = { type: 'string' } as const;
const many = { ...one, multiple: true } as const;
const { values } = parseArgs({
  options: { market: many, id: many, owned: many, at: one, code: one, return: one, sale: many },
});
const { market: markets = [], id: ids = [], owned = [], at, code } = values;
const now = new Date(at ?? Date.now());
if (
  !markets.length ||
  markets.length > 8 ||
  !ids.length ||
  ids.length > 8 ||
  new Set(ids).size !== ids.length ||
  owned.length > 32 ||
  (values.sale?.length ?? 0) > 32 ||
  (at !== undefined && now.toISOString() !== at) ||
  (code !== undefined && !Value.Check(promotionCode, code))
) {
  throw new Error('Choose one to eight --market LABEL=DIRECTORY and --id OFFER values and an optional UTC --at.');
}
const testBuyer = newId(0);
const labels = new Set<string>();
const identities = new Map<string, string>();
const proposals = markets.map((spec) => {
  const separator = spec.indexOf('=');
  const region = spec.slice(0, separator);
  if (separator < 1 || !/^[A-Za-z0-9_.-]{1,64}$/.test(region) || labels.has(region) || separator === spec.length - 1)
    throw new Error('Choose a distinct market label and an explicit directory.');
  labels.add(region);
  const inventory = readStockDefinition(spec.slice(separator + 1), 'store.json');
  if (!Value.Check(assetInventorySchema(), inventory)) throw new Error('Invalid shop definition.');
  const { offers, assetId, promotions = [] } = inventory;
  const keys = new Set(offers.map((o) => o.id));
  if (keys.size !== offers.length || [...ids, ...owned].some((id) => !keys.has(id)))
    throw new Error('Unknown or duplicate offer.');
  for (const offer of offers) validateOffer(offer, keys);
  validatePromotions(promotions, assetId, keys);
  const settings = (values.sale ?? []).map((entry) => {
    const [id, percent, startsAt, endsAt, ...extra] = entry.split(',');
    const offer = offers.find((o) => o.id === id);
    const sale = { bps: Number(percent), startsAt, endsAt };
    if (!offer || extra.length || !Value.Check(saleWindow, sale) || !validWindow(sale))
      throw new Error('Use --sale OFFER,BASIS_POINTS,UTC_START,UTC_END.');
    return {
      offer_id: offer.id,
      price: offer.price,
      active: offer.active,
      revision: 1,
      definition: fingerprint(offer),
      sale,
    };
  });
  if (new Set(settings.map((row) => row.offer_id)).size !== settings.length)
    throw new Error('Only one schedule per offer.');
  const held = new Map(offers.filter((o) => owned.includes(o.id)).map((o) => [o.id, benefitKey(o)]));
  const counts = new Map<string, { used: number; byBuyer: number }>();
  const review = (coupon?: string) => {
    const catalogue = listedItems(inventory, settings, held);
    const cart = priceCart(catalogue, ids, testBuyer, assetId, 'test:preview', promotions, {
      assetId,
      now,
      counts,
      code: coupon,
    });
    const lines = cart.lines.map(({ id, owned, discount, units }) => {
      const { offer } = catalogue.get(id)!;
      const key = benefitKey(offer);
      if (identities.has(id) && identities.get(id) !== key)
        throw new Error('Different licences, files or dependencies cannot be compared as the same offer.');
      identities.set(id, key);
      return {
        id,
        productId: offer.productId,
        targetId: offer.targetId,
        version: offer.version,
        license: offer.license.name,
        list: offer.price,
        owned,
        discount,
        units,
      };
    });
    return { lines, subtotal: cart.subtotal, discount: cart.discount, total: cart.total, promotion: cart.promotion };
  };
  const initial = review(code);
  if (!values.return) return { region, assetId, initial };
  const returned = initial.lines.find((line) => line.id === values.return && !line.owned);
  if (!returned) throw new Error('Only a newly paid line can be returned in this preview.');
  for (const line of initial.lines) if (line !== returned) held.set(line.id, identities.get(line.id)!);
  if (initial.promotion) counts.set(initial.promotion.id, { used: 1, byBuyer: 1 });
  return {
    region,
    assetId,
    initial,
    refund: { id: returned.id, units: returned.units },
    replacementWithoutCode: review(),
  };
});
console.log(JSON.stringify({ at: now.toISOString(), preview: true, proposals }, null, 2));
