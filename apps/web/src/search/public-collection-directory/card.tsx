import type { ReactNode } from 'react';
import { FeedCard, FeedCardVisual } from '@rezics/ui/feed-card';
import { ResourceMoreActions } from '../../report/content-actions';
import { Cover } from '@rezics/ui/cover';
import type { PublicCollectionSummary } from '../discovery';
import { discoveryCollectionHref } from '../discovery-public-links';
import { coverSrc } from '../../media/cover-src';
import {
  CollectionByline,
  CollectionPreview,
  collectionPresentationChoices,
} from '../../shell/collection-presentation';
import type { SubjectHrefInput } from '../../subject/subject-href';

/** A directory visit returns via the Collection occurrence. Mixed results keep Search's return path. */
export function CollectionDiscoveryCard({
  card,
  locale,
  search,
}: {
  card: PublicCollectionSummary['card'];
  locale: string;
  search?: {
    kind: string;
    actions?: ReactNode;
    subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
    memberKindLabel?: ((type: string) => string) | undefined;
  };
}) {
  const href = discoveryCollectionHref(card.id, locale);
  const kind = card.presentationKindSource === 'owner' ? card.presentationKind : null;
  const choices = collectionPresentationChoices(locale);
  const presentation = choices.find(({ value }) => value === (kind ?? 'mixed'))?.label ?? kind;
  const handle = card.curator.state === 'available' ? card.curator.destination?.slice(1) : undefined;
  const preview = card.preview.state === 'available' && (
    <CollectionPreview
      preview={card.preview}
      locale={locale}
      layout={search ? 'inline' : 'directory'}
      collectionHref={search ? undefined : href}
      subjectHrefFor={search?.subjectHrefFor}
      memberKindLabel={
        kind
          ? undefined
          : (search?.memberKindLabel ?? ((type) => choices.find(({ value }) => value === type)?.label ?? ''))
      }
    />
  );
  return (
    <FeedCard
      as="div"
      data-discovery-collection={card.id}
      data-collection-kind={kind ?? 'mixed'}
      title={card.title}
      {...(handle ? { primaryLinkLabel: `${card.title} · ${handle}` } : {})}
      className={search ? '' : '[&_[data-content-item-slot=trailing]]:w-full'}
      href={href}
      menu={
        <ResourceMoreActions
          target={{ kind: 'collection', id: card.id }}
          canonicalHref={href}
          contentTitle={card.title}
          shareTitle={card.title}
        />
      }
      visual={
        <FeedCardVisual>
          <div data-collection-cover-source={card.coverSource}>
            <Cover
              subject={{ id: card.id, title: card.title, types: kind ? [kind] : [] }}
              cover={card.cover}
              src={coverSrc}
              size="fill"
              frameClassName="rounded-sm"
              decorative
            />
          </div>
        </FeedCardVisual>
      }
      metadata={
        <CollectionByline
          curator={card.curator}
          presentation={[search?.kind, presentation]}
          memberCount={card.membershipKind === 'curated' ? card.memberCount : undefined}
          locale={locale}
        />
      }
      preview={
        card.description || (search && preview) ? (
          <div className="min-w-0 space-y-2">
            {card.description ? (
              <p className="line-clamp-3 max-w-prose whitespace-pre-line text-muted-foreground">{card.description}</p>
            ) : null}
            {search && preview}
          </div>
        ) : undefined
      }
      trailing={!search && preview}
      actions={search?.actions}
    />
  );
}
