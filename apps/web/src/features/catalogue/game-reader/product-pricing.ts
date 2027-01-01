import type { LibraryOfferPage } from '../../../economy/library-offer-list';
import type { GameProduct } from './product';

type Release = NonNullable<GameProduct['release']>;
type Terms = Pick<LibraryOfferPage['rows'][number], 'targetId' | 'version' | 'owned' | 'price' | 'reduced' | 'license'>;

/** Filter before private offer discovery. A trial does not establish a separate full-game license. */
export function pricedReleases(items: GameProduct[], today: string) {
  const releases = new Map<string, Release>();
  for (const { release } of items) {
    if (
      release?.access?.stage !== 'full' ||
      !release.version ||
      (release.access.start && release.access.start > today) ||
      (release.access.end && release.access.end < today)
    )
      continue;
    releases.set(release.id, release);
  }
  return releases;
}

/** Compare only single, exact listings in this Wallet page. Never infer credits or portable base rights. */
export function compareListings(releases: ReadonlyMap<string, Release>, listings: readonly Terms[]) {
  const exact = (id: string, version: string | null) => {
    if (!version || version !== releases.get(id)?.version) return;
    const rows = listings.filter((row) => row.targetId === id && row.version === version);
    return rows.length === 1 ? rows[0] : undefined;
  };
  let reference: { price: bigint; label: string } | undefined;
  return [...releases.values()].map((release) => {
    const offer = exact(release.id, release.version);
    const components = [...release.includes, ...release.requires];
    const price = offer && !offer.owned ? BigInt(offer.reduced ?? offer.price) : undefined;
    const difference =
      reference && price !== undefined ? { amount: price - reference.price, title: reference.label } : undefined;
    if (!reference && price !== undefined) reference = { price, label: release.label };
    return {
      release,
      offer,
      price,
      difference,
      overlap: components.filter(({ id, version }) => exact(id, version)?.owned),
      gap: components.filter(({ id, version }) => exact(id, version)?.owned === false),
      unknown: components.filter(({ id, version }) => !exact(id, version)),
    };
  });
}
