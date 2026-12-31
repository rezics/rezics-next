import type { ReactNode } from 'react';
import { FileText } from 'lucide-react';
import { Cover, usableCoverVariants, type CoverProps } from '@rezics/ui/cover';
import type { PrimaryLinkProps } from '@rezics/ui/content-item';
import { FeedCard, FeedCardVisual } from '@rezics/ui/feed-card';
import { coverSrc } from '../../../../media/cover-src';
import { coverOf, coverSubject, type SubjectSummary } from '../../../../media/summary';
import { m } from '../../../../paraglide/messages.js';
import { ResourceMoreActions } from '../../../../report/content-actions';

export type ReleaseCardVisit = {
  contextual: boolean;
  current(): boolean;
  inspect(): void;
  primary: PrimaryLinkProps;
};

/** Only an admitted membership supplies a card. Share the release address without the private visit. */
export function ReleaseFeedCard({
  summary,
  title,
  titleLang,
  linkLabel,
  menuTitle,
  locale,
  href,
  canonicalHref,
  headingLevel,
  coverOptions,
  visit,
  byline,
  metadata,
  actions,
}: {
  summary: NonNullable<SubjectSummary>;
  title: string;
  titleLang?: string | undefined;
  linkLabel: string;
  menuTitle?: string | undefined;
  locale: string;
  href: string;
  canonicalHref: string;
  headingLevel: 2 | 3;
  coverOptions?: Pick<CoverProps, 'suitability' | 'labels' | 'listPresentation'>;
  visit: ReleaseCardVisit;
  byline?: ReactNode;
  metadata?: ReactNode;
  actions?: ReactNode;
}) {
  const cover = coverOf(summary);
  return (
    <FeedCard
      as="div"
      title={title}
      {...(titleLang ? { titleLang } : {})}
      headingLevel={headingLevel}
      href={href}
      primaryLinkLabel={linkLabel}
      primaryLinkDataSlot="release-title"
      primaryLinkProps={visit.primary}
      visual={
        cover &&
        (!cover.withheld || coverOptions) &&
        usableCoverVariants(cover.variants).length > 0 && (
          <FeedCardVisual>
            <Cover
              {...coverOptions}
              subject={coverSubject(summary.id, title, summary)}
              cover={cover}
              src={coverSrc}
              size="fill"
              frameClassName="rounded-sm"
              decorative
            />
          </FeedCardVisual>
        )
      }
      byline={byline}
      metadata={metadata}
      menu={
        <ResourceMoreActions
          target={{ kind: 'subject', id: summary.id }}
          canonicalHref={canonicalHref}
          contentTitle={menuTitle ?? linkLabel}
          {...(visit.contextual ? { favoriteMode: 'none' as const } : { shareTitle: title })}
          sourceIsCurrent={visit.current}
          extraEntries={[
            {
              type: 'item',
              label: m.game_reader_release_detail({}, { locale: locale as never }),
              icon: <FileText />,
              onSelect: () => {
                if (visit.current()) visit.inspect();
              },
            },
          ]}
        />
      }
      actions={actions}
    />
  );
}
