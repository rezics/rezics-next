import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '@rezics/ui/shadcn/carousel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { DiscoveryCard } from '../../discovery/discovery-card';
import { useRouter } from '@tanstack/react-router';
import { ArrowRight, Monitor, Pause, Play, type LucideIcon } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  SampleArt,
  rememberSectionHeading,
  sampleDestinationHref,
  sampleSectionAnchor,
  sampleWorkAnchor,
  type SampleDestination,
  type SampleLink,
  type SampleVisit,
  type SampleWork,
} from './sample-page';
import { DiscoveryGrid } from './discovery-grid';
import './discovery-home.css';

type Feature = { work: SampleWork; destination: SampleDestination };
export type DiscoveryShelf = { destination: SampleDestination; works: readonly SampleWork[]; catalogue?: string };
type DiscoveryTab = DiscoveryShelf & { id: string; label: string };
type DiscoveryTabs = readonly [DiscoveryTab, ...DiscoveryTab[]];
type RenderFeatureCover = (work: SampleWork, priority: boolean) => ReactNode;
type RenderTabWorks = (
  works: readonly SampleWork[],
  tab: DiscoveryTab,
  hrefFor: (work: SampleWork) => string,
) => ReactNode;
type Banner = { title: string; description: string; action: SampleLink; icon: LucideIcon };
type FeatureHeading = { title: string; description?: string; marks: readonly LucideIcon[] };

export type DiscoveryHomeData = {
  title: string;
  catalogue: string;
  featured: readonly Feature[];
  daily: readonly Feature[];
  tabs: DiscoveryTabs;
  categories: readonly DiscoveryShelf[];
  overview?: Omit<Banner, 'action'> & { destination: SampleDestination };
  spotlight?: FeatureHeading & DiscoveryShelf;
  collection?: FeatureHeading & { tabs: DiscoveryTabs };
};

const rankings = [
  ['trending', 'Trending'],
  ['popular', 'Popular'],
  ['new', 'New'],
  ['updated', 'Updated'],
] as const;

export function rankedDiscoveryTabs(
  path: string,
  ordered: Record<(typeof rankings)[number][0], readonly SampleWork[]>,
) {
  const tab = ([id, label]: (typeof rankings)[number]) => ({
    id,
    label,
    destination: { path: `${path}/${id}`, label: `More ${label}` },
    works: ordered[id],
  });
  return [tab(rankings[0]), tab(rankings[1]), tab(rankings[2]), tab(rankings[3])] as const;
}

function workHref(visit: SampleVisit, shelf: DiscoveryShelf, catalogue: string, work: SampleWork) {
  const target = shelf.catalogue ?? catalogue;
  const query = new URLSearchParams({ q: work.title });
  const anchor = sampleWorkAnchor(work.id);
  return shelf.destination.zone
    ? visit.zoneHref(shelf.destination.zone, target, query, anchor)
    : visit.href(target, query, anchor);
}

function useMedia(query: string) {
  const subscribe = useCallback(
    (update: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', update);
      return () => media.removeEventListener('change', update);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function featureColors({ primaryColor }: SampleWork): CSSProperties {
  const style: Record<string, string> = {};
  for (const theme of ['light', 'dark'] as const) {
    const color = primaryColor?.[theme] ?? primaryColor?.default;
    if (!color || !/^#[0-9a-f]{6}$/i.test(color)) continue;
    const channels = [1, 3, 5].map((offset) => {
      const ratio = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
      return ratio <= 0.04045 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
    });
    const [red = 0, green = 0, blue = 0] = channels;
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    style[`--feature-${theme}`] = color;
    style[`--feature-${theme}-text`] = luminance > 0.179 ? '#000' : '#fff';
  }
  return style;
}

function FeatureCarousel({
  featured,
  categories,
  visit,
  renderCover,
}: {
  featured: DiscoveryHomeData['featured'];
  renderCover?: RenderFeatureCover | undefined;
  categories: DiscoveryHomeData['categories'];
  visit: SampleVisit;
}) {
  const [start] = useState(() =>
    Math.max(
      0,
      featured.findIndex(({ destination }) => sampleSectionAnchor(destination.path) === visit.anchor.replace(/^#/, '')),
    ),
  );
  const [api, setApi] = useState<CarouselApi>();
  const [active, setActive] = useState(start);
  const [rotation, setRotation] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)');
  useEffect(() => {
    if (!api) return;
    const select = () => setActive(api.selectedScrollSnap());
    select();
    api.on('select', select);
    api.on('reInit', select);
    return () => {
      api.off('select', select);
      api.off('reInit', select);
    };
  }, [api]);
  useEffect(() => {
    if (!api || featured.length < 2 || !rotation || hovered || focused || reducedMotion) return;
    const advance = window.setTimeout(() => api.scrollNext(), 5_000);
    return () => window.clearTimeout(advance);
  }, [api, active, featured.length, rotation, hovered, focused, reducedMotion]);
  if (!featured.length) return null;

  return (
    <Carousel
      aria-label="Featured"
      className="zone-discovery-carousel"
      data-feature-layout={renderCover ? 'cover' : undefined}
      setApi={setApi}
      opts={{ loop: true, startIndex: start }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <CarouselContent>
        {featured.map(({ work, destination }, index) => {
          const anchor = categories.some((shelf) => shelf.destination.path === destination.path)
            ? undefined
            : sampleSectionAnchor(destination.path);
          const preview = work.previewGallery?.[0];
          return (
            <CarouselItem
              key={work.id}
              aria-label={`${index + 1} of ${featured.length}`}
              aria-hidden={active !== index}
              inert={active !== index}
            >
              <a
                className="zone-discovery-slide"
                style={featureColors(work)}
                data-has-preview={preview ? '' : undefined}
                id={anchor}
                href={sampleDestinationHref(visit, destination)}
                onClick={anchor ? rememberSectionHeading : undefined}
              >
                {renderCover && <div className="zone-discovery-slide-cover">{renderCover(work, index === start)}</div>}
                <div className="zone-discovery-slide-info">
                  {!renderCover && <SampleArt work={work} eager={index === start} />}
                  <h2>{work.title}</h2>
                  {renderCover && <p className="zone-discovery-slide-byline">{work.creator}</p>}
                  <p>{work.summary}</p>
                  {renderCover && (
                    <span className="zone-discovery-slide-action">
                      {destination.label} <ArrowRight aria-hidden="true" />
                    </span>
                  )}
                </div>
                {!renderCover && preview && (
                  <div className="zone-discovery-slide-preview">
                    <img
                      src={preview.src}
                      alt={preview.alt}
                      loading={index === start ? 'eager' : 'lazy'}
                      fetchPriority={index === start ? 'high' : undefined}
                      decoding="async"
                    />
                  </div>
                )}
                {!renderCover && <span className="sr-only">Explore {destination.label}</span>}
              </a>
            </CarouselItem>
          );
        })}
      </CarouselContent>
      {featured.length > 1 && (
        <div className="zone-discovery-carousel-controls">
          <CarouselPrevious />
          <div className="zone-discovery-slides" role="group" aria-label="Choose a featured item">
            {featured.map(({ work }, index) => (
              <button
                type="button"
                key={work.id}
                aria-label={`Show ${work.title}`}
                aria-pressed={index === active}
                onClick={() => api?.scrollTo(index)}
              />
            ))}
          </div>
          <CarouselNext />
          {!reducedMotion && (
            <button
              className="zone-discovery-rotation"
              type="button"
              aria-label={rotation ? 'Pause rotation' : 'Resume rotation'}
              onClick={() => setRotation(!rotation)}
            >
              {rotation ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            </button>
          )}
        </div>
      )}
    </Carousel>
  );
}

function DailyAndPromo({
  daily,
  overview,
  visit,
}: {
  daily: readonly Feature[];
  overview?: DiscoveryHomeData['overview'];
  visit: SampleVisit;
}) {
  const day = Math.floor(Date.now() / 86_400_000);
  const pick = daily.length ? daily[day % daily.length] : undefined;
  const promotion = overview
    ? {
        ...overview,
        action: { label: overview.destination.label, href: sampleDestinationHref(visit, overview.destination) },
      }
    : {
        title: 'REZICS Desktop',
        description: 'Explore desktop software on REZICS.',
        action: {
          label: 'Browse desktop apps',
          href: visit.zoneHref('software', 'tools', new URLSearchParams({ platform: 'desktop' })),
        },
        icon: Monitor,
      };
  return (
    <div className="zone-discovery-leads">
      {pick && (
        <section className="zone-discovery-daily" aria-labelledby="zone-daily-heading">
          <h2 id="zone-daily-heading">Top of the Day</h2>
          <a href={sampleDestinationHref(visit, pick.destination)}>
            <SampleArt work={pick.work} />
            <span>
              <strong>{pick.work.title}</strong>
              <span>{pick.work.summary}</span>
            </span>
            <ArrowRight className="zone-discovery-arrow" aria-hidden="true" />
          </a>
        </section>
      )}
      <Promotion className="zone-discovery-overview" banner={promotion} />
    </div>
  );
}

function Promotion({ banner, className }: { banner: Banner; className?: string }) {
  const Icon = banner.icon;
  return (
    <section className={`zone-discovery-promotion ${className ?? ''}`}>
      <div>
        <h2>{banner.title}</h2>
        <p>{banner.description}</p>
        <a className="zone-discovery-action" href={banner.action.href}>
          {banner.action.label} <ArrowRight aria-hidden="true" />
        </a>
      </div>
      <Icon className="zone-discovery-promotion-icon" strokeWidth={1.45} aria-hidden="true" />
    </section>
  );
}

function Cards({
  shelf,
  visit,
  catalogue,
  limit,
}: {
  shelf: DiscoveryShelf;
  visit: SampleVisit;
  catalogue: string;
  limit: number;
}) {
  return (
    <ul role="list" className="zone-discovery-cards">
      {shelf.works.slice(0, limit).map((work) => (
        <DiscoveryCard
          key={work.id}
          layout="row"
          className="zone-discovery-card"
          href={workHref(visit, shelf, catalogue, work)}
          title={{ text: work.title }}
          introduction={{ text: work.summary }}
          visual={
            <span className="zone-discovery-mark" style={featureColors(work)}>
              <SampleArt work={work} />
            </span>
          }
        />
      ))}
    </ul>
  );
}

function ShelfLink({
  destination,
  visit,
  restore = false,
}: {
  destination: SampleDestination;
  visit: SampleVisit;
  restore?: boolean;
}) {
  return (
    <a
      className="zone-discovery-more"
      href={sampleDestinationHref(visit, destination)}
      id={restore ? sampleSectionAnchor(destination.path) : undefined}
      onClick={restore ? rememberSectionHeading : undefined}
    >
      {destination.label} <ArrowRight aria-hidden="true" />
    </a>
  );
}

export function BrowseTabs({
  tabs,
  visit,
  catalogue,
  param = 'tab',
  label = 'Discover',
  renderWorks,
  paged = false,
  showMore = true,
  id,
}: Pick<DiscoveryHomeData, 'tabs' | 'catalogue'> & {
  visit: SampleVisit;
  param?: 'tab' | 'collection' | 'completed';
  label?: string;
  renderWorks?: RenderTabWorks | undefined;
  paged?: boolean | undefined;
  showMore?: boolean | undefined;
  id?: string | undefined;
}) {
  const router = useRouter();
  const pageParam = `${param}Page`;
  const rawPage = visit.query.get(pageParam) ?? '';
  const page = /^[1-9][0-9]{0,4}$/.test(rawPage) ? Number(rawPage) : 1;
  function goToPage(next: number) {
    const query = new URLSearchParams(visit.query);
    if (next === 1) query.delete(pageParam);
    else query.set(pageParam, String(next));
    void router.navigate({ href: visit.href('', query), resetScroll: false, hashScrollIntoView: false });
  }
  const value = tabs.find((tab) => tab.id === visit.query.get(param))?.id ?? tabs[0].id;
  return (
    <Tabs
      value={value}
      className="zone-discovery-tabs"
      id={id}
      tabIndex={id ? -1 : undefined}
      onValueChange={(id) => {
        if (typeof id !== 'string' || id === value) return;
        const query = new URLSearchParams(visit.query);
        query.delete(pageParam);
        if (id === tabs[0].id) query.delete(param);
        else query.set(param, id);
        void router.navigate({ href: visit.href('', query), resetScroll: false, hashScrollIntoView: false });
      }}
    >
      <TabsList aria-label={label} variant={showMore ? 'default' : 'line'}>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id}>
            <span className="line-clamp-2 wrap-anywhere">{tab.label}</span>
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.id} value={tab.id}>
          {paged || renderWorks ? (
            <DiscoveryGrid
              kind={renderWorks ? 'covers' : 'cards'}
              label={tab.label}
              works={tab.works}
              requestedPage={page}
              onPageChange={paged ? goToPage : undefined}
            >
              {(works) =>
                renderWorks ? (
                  renderWorks(works, tab, (work) => workHref(visit, tab, catalogue, work))
                ) : (
                  <Cards shelf={{ ...tab, works }} visit={visit} catalogue={catalogue} limit={works.length} />
                )
              }
            </DiscoveryGrid>
          ) : (
            <Cards shelf={tab} visit={visit} catalogue={catalogue} limit={12} />
          )}
          {showMore && <ShelfLink destination={tab.destination} visit={visit} />}
        </TabsContent>
      ))}
    </Tabs>
  );
}

function CategoryShelf({ shelf, visit, catalogue }: { shelf: DiscoveryShelf; visit: SampleVisit; catalogue: string }) {
  const { destination } = shelf;
  return (
    <section className="zone-discovery-shelf">
      <h2>{destination.label}</h2>
      <Cards shelf={shelf} visit={visit} catalogue={catalogue} limit={6} />
      <ShelfLink destination={{ ...destination, label: `More ${destination.label}` }} visit={visit} restore />
    </section>
  );
}

function FeatureTitle({ heading, headingId }: { heading: FeatureHeading; headingId: string }) {
  return (
    <>
      <div className="zone-discovery-feature-marks" aria-hidden="true">
        {heading.marks.map((Mark, index) => (
          <Mark key={index} strokeWidth={1.4} />
        ))}
      </div>
      <h2 id={headingId}>{heading.title}</h2>
      {heading.description && <p>{heading.description}</p>}
    </>
  );
}

function Spotlight({
  feature,
  visit,
  catalogue,
}: {
  feature: NonNullable<DiscoveryHomeData['spotlight']>;
  visit: SampleVisit;
  catalogue: string;
}) {
  const headingId = useId();
  return (
    <section className="zone-discovery-spotlight" aria-labelledby={headingId}>
      <div className="zone-discovery-spotlight-heading">
        <FeatureTitle heading={feature} headingId={headingId} />
      </div>
      <Cards shelf={feature} visit={visit} catalogue={catalogue} limit={6} />
      <ShelfLink destination={feature.destination} visit={visit} />
    </section>
  );
}

function CollectionFeature({
  feature,
  visit,
  catalogue,
  paged,
}: {
  feature: NonNullable<DiscoveryHomeData['collection']>;
  visit: SampleVisit;
  catalogue: string;
  paged?: boolean | undefined;
}) {
  const headingId = useId();
  return (
    <section className="zone-discovery-collection" aria-labelledby={headingId}>
      <div className="zone-discovery-collection-heading">
        <FeatureTitle heading={feature} headingId={headingId} />
      </div>
      <BrowseTabs
        tabs={feature.tabs}
        visit={visit}
        catalogue={catalogue}
        param="collection"
        label={feature.title}
        paged={paged}
      />
    </section>
  );
}

export function DiscoveryHome({
  data,
  visit,
  renderFeatureCover,
  renderTabWorks,
  pagedTabs,
  showMore,
  discoveryId,
  children,
}: {
  data: DiscoveryHomeData;
  visit: SampleVisit;
  renderFeatureCover?: RenderFeatureCover;
  renderTabWorks?: RenderTabWorks;
  pagedTabs?: boolean;
  showMore?: boolean;
  discoveryId?: string;
  children?: ReactNode;
}) {
  const { title, catalogue, featured, daily, overview, categories, spotlight, collection, tabs } = data;
  const shelf = (category: DiscoveryShelf) => (
    <CategoryShelf key={category.destination.path} shelf={category} visit={visit} catalogue={catalogue} />
  );
  return (
    <div className="zone-discovery-home">
      <h1 className="sr-only">{title}</h1>
      <FeatureCarousel featured={featured} categories={categories} visit={visit} renderCover={renderFeatureCover} />
      <DailyAndPromo daily={daily} overview={overview} visit={visit} />
      <BrowseTabs
        tabs={tabs}
        visit={visit}
        catalogue={catalogue}
        renderWorks={renderTabWorks}
        paged={pagedTabs}
        showMore={showMore}
        id={discoveryId}
      />
      {children ?? (
        <>
          {categories.slice(0, 2).map(shelf)}
          {spotlight && <Spotlight feature={spotlight} visit={visit} catalogue={catalogue} />}
          {categories.slice(2).map(shelf)}
          {collection && (
            <CollectionFeature feature={collection} visit={visit} catalogue={catalogue} paged={pagedTabs} />
          )}
        </>
      )}
    </div>
  );
}
