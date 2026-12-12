import { CoverCredit } from '../../shell/cover-credit';
import type { ReactNode } from 'react';
import { ContentItem } from '@rezics/ui/content-item';
import { Cover } from '@rezics/ui/cover';
import type { PublicCollectionSummary } from '../discovery';
import { discoveryCollectionHref } from '../discovery-public-links';
import { coverSrc } from '../../media/cover-src';
import { CollectionByline, CollectionPreview } from '../../shell/collection-presentation';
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
  return (
    <ContentItem
      as="div"
      data-discovery-collection={card.id}
      data-collection-kind={kind ?? 'mixed'}
      title={card.title}
      href={href}
      visual={
        <div className="w-[72px] sm:w-24" data-collection-cover-source={card.coverSource}>
          <Cover
            subject={{ id: card.id, title: card.title, types: kind ? [kind] : [] }}
            cover={card.cover}
            src={coverSrc}
            size="fill"
            decorative
          />
        </div>
      }
      metadata={
        <>
          {search?.kind ? <span>{search.kind}</span> : null}
          <CollectionByline
            curator={card.curator}
            memberCount={card.membershipKind === 'curated' ? card.memberCount : undefined}
            locale={locale}
          />
          <CoverCredit cover={card.cover} locale={locale} />
        </>
      }
      preview={
        card.description || card.preview.state === 'available' ? (
          <div className="min-w-0 space-y-2">
            {card.description ? (
              <p className="line-clamp-3 max-w-prose whitespace-pre-line text-muted-foreground">{card.description}</p>
            ) : null}
            <CollectionPreview
              preview={card.preview}
              locale={locale}
              collectionHref={search ? undefined : href}
              subjectHrefFor={search?.subjectHrefFor}
              memberKindLabel={kind ? undefined : search?.memberKindLabel}
            />
          </div>
        ) : undefined
      }
      actions={search?.actions}
    />
  );
}
