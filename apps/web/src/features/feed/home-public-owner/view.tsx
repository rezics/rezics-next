import {
  CollectionByline,
  CollectionPreview,
  collectionPresentationChoices,
} from '../../../shell/collection-presentation';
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
  const { preview } = item.summary.card;
  if (!href || preview.state !== 'available' || !preview.members.length) return null;
  // A Collection's chosen presentation does not constrain its members.
  const first = preview.members[0]!;
  const mixed = preview.members.some(
    (member) => 'resource' in member || 'resource' in first || member.subject.type !== first.subject.type,
  );
  const choices = mixed ? collectionPresentationChoices(locale) : [];
  return (
    <CollectionPreview
      layout="feed"
      preview={preview}
      locale={locale}
      collectionHref={href}
      memberKindLabel={(type) => choices.find(({ value }) => value === type)?.label ?? ''}
    />
  );
}
