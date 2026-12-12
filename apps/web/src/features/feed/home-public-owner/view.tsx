import { CollectionByline, CollectionPreview } from '../../../shell/collection-presentation';
import type { FeedItem } from '../../pages/home-feed-read';
import { homeFeedDestination, isHomeFollowingCollection } from '../../pages/home-feed-destination';

/** Only identify the public owner when it matches the admitted destination. */
export function HomePublicOwnerContext({ item, locale }: { item: FeedItem; locale: string }) {
  const { summary, destination } = item;
  if (!homeFeedDestination(item, locale)) return null;
  if (destination.kind === 'realm' && 'address' in summary && summary.address)
    return <bdi dir="ltr">{summary.address}</bdi>;
  if (destination.kind !== 'collection') return null;
  if (item.source === 'discovery' && 'card' in summary) {
    const { card } = summary;
    return (
      <CollectionByline
        curator={card.curator}
        memberCount={card.membershipKind === 'curated' ? card.memberCount : undefined}
        locale={locale}
      />
    );
  }
  return isHomeFollowingCollection(item) ? <CollectionByline curator={item.summary.curator} locale={locale} /> : null;
}

export function HomeCollectionPreview({ item, locale }: { item: FeedItem; locale: string }) {
  if (item.source !== 'discovery' || item.destination.kind !== 'collection' || !('card' in item.summary)) return null;
  const href = homeFeedDestination(item, locale);
  return href ? <CollectionPreview preview={item.summary.card.preview} locale={locale} collectionHref={href} /> : null;
}
