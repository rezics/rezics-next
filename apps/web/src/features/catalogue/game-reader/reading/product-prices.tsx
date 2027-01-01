import { useSession } from '../../../../session/query';
import { AssetOffers } from '../../../../economy/library-offers';
import type { LibraryOfferPage } from '../../../../economy/library-offer-list';
import { formatEconomyAmount } from '../../../../economy/amount';
import { m } from '../../../../paraglide/messages.js';
import type { GameProduct } from '../product';

import { pricedReleases, compareListings } from '../product-pricing';

/** Only compare exact releases, with one current listing per version in the same Wallet page. */
export function ProductPrices({ items, locale, today }: { items: GameProduct[]; locale: string; today: string }) {
  const session = useSession();
  const releases = pricedReleases(items, today);
  if (!releases.size || session.state !== 'signed-in' || !session.csrfToken) return null;
  const o = { locale: locale as never };
  function summary(page: LibraryOfferPage) {
    const rows = compareListings(releases, page.rows);
    const units = (price: bigint) => formatEconomyAmount(locale, String(price), page.scale) + ' ' + page.assetId;
    return (
      <section aria-label={m.game_product_terms({}, o)} className="divide-y">
        {rows.map(({ release, offer, overlap, gap, price, difference, unknown }) => (
          <div key={release.id} className="space-y-1 py-2 wrap-anywhere">
            <h4 className="font-medium">
              {release.label} · {release.version}
            </h4>
            <p>
              {!offer
                ? m.game_product_unknown({}, o)
                : offer.license + ' · ' + (offer.owned ? m.economy_shop_owned({}, o) : units(price!))}
            </p>
            {difference && (
              <p className="tabular-nums">
                {m.game_product_delta(
                  { amount: (difference.amount > 0n ? '+' : '') + units(difference.amount), title: difference.title },
                  o,
                )}
              </p>
            )}
            {unknown.length > 0 && (
              <p>
                {m.game_product_unknown({}, o)} · {unknown.map(({ label }) => label).join(' · ')}
              </p>
            )}
            {overlap.length > 0 && (
              <p>
                {m.game_product_overlap({}, o)} · {overlap.map(({ label }) => label).join(' · ')}
              </p>
            )}
            {gap.length > 0 && (
              <p>
                {m.game_product_gap({}, o)} · {gap.map(({ label }) => label).join(' · ')}
              </p>
            )}
          </div>
        ))}
      </section>
    );
  }
  return (
    <AssetOffers
      locale={locale}
      subjects={[...releases.keys()]}
      credential={session.csrfToken}
      renderSummary={summary}
    />
  );
}
