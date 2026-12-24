import { useQuery } from '@tanstack/react-query';
import { publicRead } from '../../kernel/query';
import { formatBookRating } from './book-rating-stars';
import { ChevronRight, Star } from 'lucide-react';
import { CoverCard } from '@rezics/ui/cover-card';
import { CoverCarousel } from '@rezics/ui/cover-carousel';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { subjectHref } from '../../subject/subject-href';
import { OutgoingRelations, statementItems, type Item, type OverviewValue } from './overview';
import { headingClass, useOverview, viewHref } from './overview-section';
import { subjectCanonicalQuery, subjectRatingQuery } from './subject-queries';
import { hasPublicMean } from './subject-ratings';
import { subjectStreamHref } from './subject-streams';
import { pageText, spoilerLevel } from './shared';

export const similarBookProperty = 'rezics:bangumiRelatedTo';

export function BookOverviewSimilar({ node }: { node: string }) {
  const state = useOverview(node);
  if (!state) return null;
  if (!state.section?.ok) return <OutgoingRelations id={node} property={similarBookProperty} />;
  const { section, value } = state;
  const items = statementItems(section, similarBookProperty, 12, value)?.items;
  const unique = new Map<string, Item>();
  for (const item of items ?? []) {
    if (
      item.id === value.subject ||
      item.gated ||
      !item.label.text ||
      (item.type !== 'schema:Book' && !item.summary?.types?.includes('schema:Book'))
    )
      continue;
    if (!unique.has(item.id)) unique.set(item.id, item);
  }
  const href = viewHref(value, 'relations', similarBookProperty);
  if (!unique.size || !href) return <OutgoingRelations id={node} property={similarBookProperty} />;
  return (
    <CoverCarousel
      key={JSON.stringify([value.subject, value.locale, value.context?.id, [...unique.keys()]])}
      id={node}
      data-slot="book-similar"
      title="Readers also enjoyed"
      titleLang="en"
      headingClassName={headingClass}
      items={[...unique.values()]}
      getItemKey={(item) => item.id}
      renderItem={(item, visible) => <SimilarBook item={item} value={value} visible={visible} />}
      labels={{
        previous: 'Previous similar books',
        next: 'Next similar books',
        page: (page, total) => `Page ${page} of ${total}`,
      }}
      footer={
        <a
          href={subjectStreamHref(href, node)}
          lang="en"
          className="inline-flex ui-touch-target min-h-9 items-center gap-1 rounded-sm text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring"
        >
          All similar books <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
        </a>
      }
    />
  );
}

function SimilarBook({ item, value, visible }: { item: Item; value: OverviewValue; visible: boolean }) {
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  const enabled = visible && realm === undefined;
  const profile = useQuery({ ...subjectCanonicalQuery(item.id, value.locale), ...publicRead, enabled }).data;
  const rating = useQuery({ ...subjectRatingQuery(item.id, value.locale, 'figure'), enabled }).data?.figure;
  const read =
    profile?.kind === 'subject' && profile.value.id === item.id && 'read' in profile.value
      ? profile.value.read
      : undefined;
  const author = read?.subject.statements['schema:author']?.flatMap((statement) => {
    if (
      statement.rank === 'deprecated' ||
      spoilerLevel(statement) > value.reader.spoilerLevel ||
      statement.value.type !== 'value' ||
      typeof statement.value.content !== 'string'
    )
      return [];
    const label = pageText(read.related[statement.value.content]?.labels, value.locale);
    return label.text ? [label] : [];
  })[0];
  const figure = rating?.kind === 'ready' && hasPublicMean(rating.value) ? rating.value : undefined;
  const label = item.label.text;
  const href = subjectHref({ id: item.id, label }, value.locale).href;
  return (
    <CoverCard
      title={label}
      {...(item.label.lang ? { titleLang: item.label.lang } : {})}
      href={realm ? `${href}?realm=${encodeURIComponent(realm)}` : href}
      link={value.link}
      cover={{
        subject: coverSubject(item.id, label, item.summary, item.type),
        cover: coverOf(item.summary),
        src: coverSrc,
        suitability: value.reader.suitability,
        labels: value.labels.cover,
      }}
      density="large"
      compactTitle
      secondary={
        (author || figure) && (
          <div className="grid min-w-0 justify-items-start gap-0.5 text-start">
            {author && (
              <span lang={author.lang} className="max-w-full truncate text-xs lg:text-sm">
                {author.text}
              </span>
            )}
            {figure && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Star className="size-3.5 fill-current text-brand" aria-hidden="true" />
                <span className="font-medium text-foreground">{formatBookRating(figure.mean, value.locale)}/10</span>
                <span aria-hidden="true" className="hidden lg:inline">
                  ·
                </span>
                <span className="max-lg:sr-only">{new Intl.NumberFormat(value.locale).format(figure.count)}</span>
              </span>
            )}
          </div>
        )
      }
    />
  );
}
