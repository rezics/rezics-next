import type { KernelClient } from './index.ts';
import type { ShopPage } from './asset-shop.ts';

/** Scheduled whole-unit price before buyer-specific promotion selection. */
export function scheduledShopPrice(price: string, bps: number) {
  return String(BigInt(price) - (BigInt(price) * BigInt(bps)) / 10000n);
}

/** Only the current seller page. Held values remain projections until that order settles. */
export function sellerSummary(page: ShopPage) {
  let paid = 0n,
    discount = 0n,
    refunded = 0n,
    fee = 0n,
    proceeds = 0n,
    projected = 0n,
    settled = 0n;
  for (const row of page.orders) {
    if (row.ownShare === null || BigInt(row.paid) - BigInt(row.refunded) !== BigInt(row.fee) + BigInt(row.proceeds))
      throw new Error('Expected a reconciled seller order.');
    paid += BigInt(row.paid);
    discount += BigInt(row.discount);
    refunded += BigInt(row.refunded);
    fee += BigInt(row.fee);
    proceeds += BigInt(row.proceeds);
    if (row.status === 'held') projected += BigInt(row.ownShare);
    if (row.status === 'settled') settled += BigInt(row.ownShare);
  }
  return {
    assetId: page.assetId,
    orders: page.orders.length,
    paid: String(paid),
    discount: String(discount),
    refunded: String(refunded),
    net: String(paid - refunded),
    fee: String(fee),
    proceeds: String(proceeds),
    projectedShare: String(projected),
    settledShare: String(settled),
  };
}

/** Catalogues, holdings and the current shop portfolio stay independent. Only exact identities join. */
export function libraryOffers(offers: ShopPage['offers'], subjects: readonly string[] | null, now: string) {
  const selected = subjects ? new Set(subjects) : null;
  return offers.flatMap((offer) => {
    const matching = selected?.has(offer.targetId)
      ? offer.targetId
      : selected?.has(offer.productId)
        ? offer.productId
        : null;
    if (selected ? !matching : !offer.owned) return [];
    if (!offer.owned && !offer.active) return [];
    const sale = offer.sale;
    const saving =
      !offer.owned && sale && sale.startsAt <= now && now < sale.endsAt
        ? BigInt(offer.price) - BigInt(scheduledShopPrice(offer.price, sale.bps))
        : 0n;
    return [
      {
        id: offer.id,
        stamp: offer.stamp,
        productId: offer.productId,
        targetId: offer.targetId,
        subject: matching ?? offer.targetId,
        title: offer.title,
        version: offer.version,
        license: offer.license.name,
        owned: offer.owned,
        price: offer.price,
        reduced: saving > 0n ? String(BigInt(offer.price) - saving) : null,
        end: saving > 0n ? sale?.endsAt : undefined,
      },
    ];
  });
}

type Price = ReturnType<typeof libraryOffers>[number];
export type WishPrice = Price & { assetId: string; effective: string; identity: string };

// Keep the comparison independent of price and stamp, while retaining the full license and
// exact immutable selection. Matching titles or matching file digests alone are insufficient.
export function wishRows(
  page: Pick<ShopPage, 'assetId' | 'offers'>,
  subjects: readonly string[],
  now: string,
): WishPrice[] {
  const offers = new Map(page.offers.map((offer) => [offer.id, offer]));
  return libraryOffers(page.offers, subjects, now)
    .filter((row) => !row.owned)
    .map((row) => {
      const { id, kind, productId, targetId, version, license, files, requires } = offers.get(row.id)!;
      const identity = JSON.stringify([page.assetId, id, kind, productId, targetId, version, license, files, requires]);
      return { ...row, identity, assetId: page.assetId, effective: row.reduced ?? row.price };
    });
}
export function priceDrops(before: readonly WishPrice[], current: readonly WishPrice[]) {
  const previous = new Map(before.map((row) => [row.identity, row.effective]));
  return current.flatMap(({ identity, ...row }) => {
    const old = previous.get(identity);
    return old && BigInt(row.effective) < BigInt(old) ? [{ ...row, previous: old }] : [];
  });
}

/** One foreground observation. Return only currently disclosed, exact wishes from this session. */
export async function wishlistPrices(client: KernelClient, signal?: AbortSignal) {
  const fetch = { cache: 'no-store', redirect: 'error', ...(signal ? { signal } : {}) } as const;
  const label = await client.libraryLabels.get({ query: { purpose: 'wishlist' }, fetch });
  if (!label.data || label.error) throw new Error('Wishlist unavailable.');
  const labelId = label.data.labels[0]?.id;
  if (!labelId) return { labelId: null, prices: [] as WishPrice[] };
  // Retain only the shop's bounded candidate set, even for a very large personal label.
  const initial = await client.assetShop.get({ query: {}, fetch });
  if (!initial.data || initial.error) throw new Error('Shop unavailable.');
  const candidates = new Set(initial.data.offers.flatMap((offer) => [offer.productId, offer.targetId]));
  const subjects = new Set<string>();
  let cursor: string | null = null;
  type PageResult = Awaited<ReturnType<KernelClient['libraryLabelAssignments']['get']>>;
  let checkpoint: string | null = null;
  let distance = 0;
  let stride = 1;
  while (subjects.size < candidates.size) {
    signal?.throwIfAborted();
    const result: PageResult = await client.libraryLabelAssignments.get({
      query: { view: 'FULL', labelId, limit: 100, ...(cursor ? { cursor } : {}) },
      fetch,
    });
    const page: PageResult['data'] = result.data;
    if (!page || result.error) throw new Error('Cannot read this wishlist. Review Library access.');
    for (const entry of page.assignments) {
      if (
        entry.labelId === labelId &&
        candidates.has(entry.subjectId) &&
        'subject' in entry &&
        entry.subject?.id === entry.subjectId
      )
        subjects.add(entry.subjectId);
    }
    if (page.next === null) break;
    // A loop must fail explicitly. Check exponentially spaced checkpoints in constant space.
    if (!page.next || page.next === cursor || page.next === checkpoint) throw new Error('Wishlist cursor repeated.');
    cursor = page.next;
    if (++distance === stride) {
      checkpoint = cursor;
      stride *= 2;
      distance = 0;
    }
  }
  if (!subjects.size) return { labelId, prices: [] as WishPrice[] };
  const portfolio = await client.assetShop.get({ query: {}, fetch });
  if (!portfolio.data || portfolio.error) throw new Error('Shop unavailable.');
  const current = await client.libraryLabels.get({ query: { purpose: 'wishlist' }, fetch });
  if (!current.data || current.error || current.data.labels[0]?.id !== labelId)
    throw new Error('Wishlist changed. Start a new observation.');
  return { labelId, prices: wishRows(portfolio.data, [...subjects], new Date().toISOString()) };
}
