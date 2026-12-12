import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Star } from 'lucide-react';
import { CoverCard } from '@rezics/ui/cover-card';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '@rezics/ui/shadcn/carousel';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { subjectHref } from '../../subject/subject-href';
import { OutgoingRelations, statementItems, type Item, type OverviewValue } from './overview';
import { OverviewSection, useOverview, viewHref } from './overview-section';
import { subjectCanonicalQuery, subjectRatingQuery } from './subject-queries';
import { hasPublicMean } from './subject-ratings';
import { subjectStreamHref } from './subject-streams';
import { pageText, spoilerLevel } from './shared';

export const similarBookProperty = 'rezics:bangumiRelatedTo';
const visibleDesktop = 4;
const shelfOptions = { align: 'start', slidesToScroll: 'auto' } as const;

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
    <SimilarRail
      key={JSON.stringify([value.subject, value.locale, value.context?.id, [...unique.keys()]])}
      node={node}
      value={value}
      items={[...unique.values()]}
      href={subjectStreamHref(href, node)}
    />
  );
}

function SimilarRail({
  node,
  value,
  items,
  href,
}: {
  node: string;
  value: OverviewValue;
  items: Item[];
  href: string;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [position, setPosition] = useState({ current: 0, pages: 0, visible: [] as number[] });
  useEffect(() => {
    if (!api) return;
    const update = () =>
      setPosition({
        current: api.selectedScrollSnap(),
        pages: api.scrollSnapList().length,
        visible: api.slidesInView(),
      });
    update();
    api.on('select', update).on('slidesInView', update).on('reInit', update);
    return () => {
      api.off('select', update).off('slidesInView', update).off('reInit', update);
    };
  }, [api]);
  const title = 'Readers also enjoyed';
  return (
    <OverviewSection
      id={node}
      data-slot="book-similar"
      headingId={`${node}-title`}
      title={title}
      titleLang="en"
      action={
        position.pages > 1 ? (
          <div className="flex max-w-full flex-wrap justify-end gap-0.5">
            {Array.from({ length: position.pages }, (_, index) => (
              <Button
                className="ui-touch-target"
                key={index}
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Page ${index + 1} of ${position.pages}`}
                aria-current={index === position.current ? 'true' : undefined}
                onClick={() => api?.scrollTo(index)}
              >
                <span
                  className={
                    index === position.current
                      ? 'h-1 w-3 rounded-full bg-foreground'
                      : 'h-1 w-3 rounded-full bg-muted-foreground/50'
                  }
                />
              </Button>
            ))}
          </div>
        ) : undefined
      }
      className="border-t border-border pt-5"
    >
      <Carousel opts={shelfOptions} setApi={setApi} role="group" aria-labelledby={`${node}-title`}>
        <CarouselContent>
          {items.map((item, index) => (
            <CarouselItem
              key={item.id}
              className="basis-[44%] sm:basis-1/3 lg:basis-1/4 [&_[data-slot=cover-card-title]]:text-start [&_[data-slot=cover-card-title]]:text-sm"
            >
              <SimilarBook
                item={item}
                value={value}
                visible={api ? position.visible.includes(index) : index < visibleDesktop}
              />
            </CarouselItem>
          ))}
        </CarouselContent>
        {position.pages > 1 && (
          <>
            {position.current > 0 && (
              <CarouselPrevious
                className="left-2 top-[min(28%,8rem)] bottom-auto z-20 m-0 ui-touch-target"
                aria-label="Previous similar books"
              />
            )}
            {position.current + 1 < position.pages && (
              <CarouselNext
                className="right-2 top-[min(28%,8rem)] bottom-auto z-20 m-0 ui-touch-target"
                aria-label="Next similar books"
              />
            )}
          </>
        )}
        <div className="mt-4 flex items-center gap-2">
          <a
            href={href}
            lang="en"
            className="inline-flex ui-touch-target min-h-9 items-center gap-1 rounded-sm text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring"
          >
            All similar books <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
          </a>
        </div>
      </Carousel>
    </OverviewSection>
  );
}

function SimilarBook({ item, value, visible }: { item: Item; value: OverviewValue; visible: boolean }) {
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  const enabled = visible && realm === undefined;
  const profile = useQuery({ ...subjectCanonicalQuery(item.id, value.locale), enabled }).data;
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
      secondary={
        (author || figure) && (
          <div className="grid justify-items-start gap-0.5 text-start">
            {author && (
              <span lang={author.lang} className="text-xs">
                {author.text}
              </span>
            )}
            {figure && (
              <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                <Star className="size-3.5 fill-current text-amber-600" aria-hidden="true" />
                <span className="font-medium text-foreground">
                  {new Intl.NumberFormat(value.locale, { maximumFractionDigits: 2 }).format(figure.mean)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{new Intl.NumberFormat(value.locale).format(figure.count)}</span>
              </span>
            )}
          </div>
        )
      }
    />
  );
}
