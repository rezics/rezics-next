import type { libraryOffers } from '@rezics/client';
import { m } from '../paraglide/messages.js';
import { economyHref } from './address';
import { formatEconomyAmount } from './amount';
import type { ShopPage } from './asset-shop';

export type LibraryOfferPage = Pick<ShopPage, 'assetId' | 'scale'> & { rows: ReturnType<typeof libraryOffers> };

export function LibraryOfferList({ locale, page }: { locale: string; page: LibraryOfferPage }) {
  const units = (value: string) => formatEconomyAmount(locale, value, page.scale);
  return (
    <ul className="divide-y">
      {page.rows.map((row) => (
        <li key={row.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-2 py-3">
          <a
            className="font-medium wrap-anywhere text-primary hover:underline"
            href={
              economyHref(locale, {
                kind: 'wallet',
                search: { shopSubject: row.targetId, shopOffer: row.id, shopStamp: row.stamp },
              }) + '#wallet-shop'
            }
          >
            <bdi>{row.title}</bdi> · <bdi>{row.version}</bdi>
          </a>
          <bdi>{row.license}</bdi>
          {row.owned ? (
            <span>{m.economy_shop_owned()}</span>
          ) : (
            <span className="ms-auto tabular-nums">
              {row.reduced && (
                <>
                  <s>{units(row.price)}</s>{' '}
                </>
              )}
              <strong>
                {units(row.reduced ?? row.price)} {page.assetId}
              </strong>
              {row.end && <> · {m.library_asset_sale_until({ end: new Date(row.end).toLocaleString(locale) })}</>}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
