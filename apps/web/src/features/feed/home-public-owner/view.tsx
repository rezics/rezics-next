import { useContext, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { CollectionByline, CollectionPreview } from '../../../shell/collection-presentation';
import type { FeedItem } from '../../pages/home-feed-read';
import { homeFeedDestination, homeFeedTitle, isHomeFollowingCollection } from '../../pages/home-feed-destination';
import { HomeOwnerFollowsContext } from './follows';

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

/** Public navigation stays usable while the viewer's own follow state is unavailable. */
export function HomePublicOwnerActions({
  item,
  locale,
  signedIn,
  children,
}: {
  item: FeedItem;
  locale: string;
  signedIn: boolean;
  children?: ReactNode;
}) {
  const options = { locale: locale as Locale };
  const href = homeFeedDestination(item, locale);
  const renderFollow = useContext(HomeOwnerFollowsContext);
  if (!href) return null;
  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-2" data-home-public-owner-actions>
      <a
        href={href}
        className={cn(
          buttonVariants({ variant: 'secondary', size: 'sm' }),
          'h-auto min-h-8 max-w-full whitespace-normal',
        )}
      >
        {item.destination.kind === 'realm'
          ? m.rw_home_visit_realm({}, options)
          : m.rw_home_open_collection({}, options)}
        <span className="sr-only"> {homeFeedTitle(item, locale)}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0" />
      </a>
      {signedIn ? renderFollow?.(item) : null}
      {children}
    </div>
  );
}
