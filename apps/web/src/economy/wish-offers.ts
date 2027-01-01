import type { ShopPage } from './asset-shop';

export type WishReader = { viewer: string; csrf: string; locale: string };

export type WishOfferPage = Pick<ShopPage, 'offers' | 'scale' | 'assetId'>;

/** Return the current offers and their units. Keep order history in Wallet. */
export async function currentWishOffers(
  { viewer, csrf, locale }: WishReader,
  signal: AbortSignal,
): Promise<WishOfferPage> {
  const { readEconomyMenu, accessAssetShop } = await import('./server');
  async function admitted() {
    signal.throwIfAborted();
    const entries = await readEconomyMenu({ data: { subject: viewer, locale, shopOnly: true }, signal });
    if (!entries?.some((item) => item.kind === 'wallet')) throw new Error('Shop unavailable');
  }
  await admitted();
  signal.throwIfAborted();
  const result = await accessAssetShop({
    data: { subject: viewer, locale, request: { kind: 'page', seller: false } },
    headers: { 'X-CSRF-Token': csrf },
    signal,
  });
  if (result.kind !== 'page') throw new Error('Shop unavailable');
  // Access to the wallet or asset shop may have changed while its page was being prepared.
  await admitted();
  const { offers, scale, assetId } = result.page;
  return { offers, scale, assetId };
}
