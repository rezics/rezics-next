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
import { ClientOnly, useRouter } from '@tanstack/react-router';
import { ArrowRight, Pause, Play, type LucideIcon } from 'lucide-react';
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
  sampleSectionAnchor,
  sampleWorkAnchor,
  type SampleDestination,
  type SampleLink,
  type SampleVisit,
  type SampleWork,
} from './sample-page';
import { shelfDestinationHref } from './address';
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
type Banner = { title: string; description: string; action: SampleLink; secondary?: SampleLink; icon: LucideIcon };
type FeatureHeading = { title: string; description?: string; marks: readonly LucideIcon[] };

export type DiscoveryHomeData = {
  title: string;
  catalogue: string;
  featured: readonly Feature[];
  daily: readonly Feature[];
  tabs: DiscoveryTabs;
  categories: readonly DiscoveryShelf[];
  overview: Omit<Banner, 'action' | 'secondary'> & { destination: SampleDestination; secondary?: SampleDestination };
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

function workHref(visit: SampleVisit, shelf: DiscoveryShelf, catalogue: string, work: SampleWork, origin: string) {
  if (visit.detailPath && !shelf.destination.zone) {
    return shelfDestinationHref(visit, { path: visit.detailPath(work.id), label: work.title }, origin + '-' + work.id);
  }
  const target = shelf.catalogue ?? catalogue;
  const query = new URLSearchParams(shelf.destination.zone ? undefined : visit.homeQuery);
  query.set('q', work.title);
  if (!shelf.destination.zone) query.set('shelf', origin);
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
  // A featured link can lead to the same page as a category lower down.
  function featureAnchor({ work, destination }: Feature) {
    return visit.detailPath || categories.some((shelf) => shelf.destination.path === destination.path)
      ? sampleSectionAnchor(`featured-${work.id}`)
      : sampleSectionAnchor(destination.path);
  }
  const [start] = useState(() =>
    Math.max(
      0,
      featured.findIndex((item) => featureAnchor(item) === visit.anchor.replace(/^#/, '')),
    ),
  );
  const [api, setApi] = useState<CarouselApi>();
  const [active, setActive] = useState(start);
  const [rotation, setRotation] = useState(!visit.anchor);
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
          const anchor = featureAnchor({ work, destination });
          const preview = work.previewGallery?.[0];
          const artwork = !!visit.detailPath && !!preview;
          const target = visit.detailPath ? { path: visit.detailPath(work.id), label: work.title } : destination;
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
                data-artwork={artwork ? '' : undefined}
                data-has-preview={preview ? '' : undefined}
                id={anchor}
                href={shelfDestinationHref(visit, target, anchor)}
                onClick={rememberSectionHeading}
              >
                {renderCover && <div className="zone-discovery-slide-cover">{renderCover(work, index === start)}</div>}
                <div className="zone-discovery-slide-info">
                  {!renderCover && !artwork && <SampleArt work={work} eager={index === start} />}
                  {artwork && (
                    <span className="text-sm font-medium">
                      {work.category} · {work.creator}
                    </span>
                  )}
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
                      alt={artwork ? '' : preview.alt}
                      loading={index === start ? 'eager' : 'lazy'}
                      fetchPriority={index === start ? 'high' : undefined}
                      decoding="async"
                    />
                  </div>
                )}
                {!renderCover && !visit.detailPath && <span className="sr-only">Explore {destination.label}</span>}
              </a>
            </CarouselItem>
          );
        })}
      </CarouselContent>
      {featured.length > 1 && (
        <ClientOnly
          fallback={
            <nav className="zone-sample-chips" aria-label="More featured items">
              {featured.map(({ work, destination }) => (
                <a
                  key={work.id}
                  href={shelfDestinationHref(
                    visit,
                    visit.detailPath ? { ...destination, path: visit.detailPath(work.id) } : destination,
                    featureAnchor({ work, destination }),
                  )}
                >
                  {work.title}
                </a>
              ))}
            </nav>
          }
        >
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
        </ClientOnly>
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
  overview: DiscoveryHomeData['overview'];
  visit: SampleVisit;
}) {
  const day = Math.floor(Date.now() / 86_400_000);
  const pick = daily.length ? daily[day % daily.length] : undefined;
  const promotion: Banner = {
    title: overview.title,
    description: overview.description,
    icon: overview.icon,
    action: {
      label: overview.destination.label,
      href: shelfDestinationHref(visit, overview.destination, sampleSectionAnchor('catalogue')),
    },
    ...(overview.secondary
      ? {
          secondary: {
            label: overview.secondary.label,
            href: shelfDestinationHref(visit, overview.secondary, sampleSectionAnchor('platform')),
          },
        }
      : {}),
  };
  return (
    <div className="zone-discovery-leads">
      <Promotion className="zone-discovery-overview" banner={promotion} compact={!!visit.detailPath} />
      {pick && (
        <section className="zone-discovery-daily" aria-labelledby="zone-daily-heading">
          <h2 id="zone-daily-heading">Top of the Day</h2>
          <a
            id={sampleSectionAnchor('daily')}
            href={shelfDestinationHref(
              visit,
              visit.detailPath ? { ...pick.destination, path: visit.detailPath(pick.work.id) } : pick.destination,
              sampleSectionAnchor('daily'),
            )}
            onClick={rememberSectionHeading}
          >
            <SampleArt work={pick.work} />
            <span>
              <strong>{pick.work.title}</strong>
              <span>{pick.work.summary}</span>
            </span>
            <ArrowRight className="zone-discovery-arrow" aria-hidden="true" />
          </a>
        </section>
      )}
    </div>
  );
}

function Promotion({ banner, className, compact }: { banner: Banner; compact: boolean; className?: string }) {
  const Icon = banner.icon;
  return (
    <section className={`zone-discovery-promotion ${className ?? ''}`}>
      <div>
        {!compact && (
          <>
            <h2>{banner.title}</h2>
            <p>{banner.description}</p>
          </>
        )}
        <a
          id={sampleSectionAnchor('catalogue')}
          className="zone-discovery-action"
          href={banner.action.href}
          onClick={rememberSectionHeading}
        >
          {banner.action.label} <ArrowRight aria-hidden="true" />
        </a>
        {banner.secondary && (
          <a
            id={sampleSectionAnchor('platform')}
            className="zone-discovery-action"
            href={banner.secondary.href}
            onClick={rememberSectionHeading}
          >
            {banner.secondary.label}
          </a>
        )}
      </div>
      {!compact && <Icon className="zone-discovery-promotion-icon" strokeWidth={1.45} aria-hidden="true" />}
    </section>
  );
}

function Cards({
  shelf,
  visit,
  catalogue,
  limit,
  origin,
}: {
  origin: string;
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
          href={workHref(visit, shelf, catalogue, work, origin)}
          title={{ text: work.title }}
          introduction={{ text: work.summary }}
          visual={
            <span
              {...(visit.detailPath && !shelf.destination.zone
                ? { id: origin + '-' + work.id, role: 'group', tabIndex: -1, 'aria-label': work.title }
                : {})}
              className="zone-discovery-mark"
              style={featureColors(work)}
            >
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
  origin,
}: {
  destination: SampleDestination;
  visit: SampleVisit;
  origin: string;
}) {
  return (
    <a
      className="zone-discovery-more"
      href={shelfDestinationHref(visit, destination, origin)}
      id={origin}
      onClick={rememberSectionHeading}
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
  function pageHref(next: number) {
    const query = new URLSearchParams(visit.homeQuery);
    if (next === 1) query.delete(pageParam);
    else query.set(pageParam, String(next));
    return visit.href('', query);
  }
  const value = tabs.find((tab) => tab.id === visit.query.get(param))?.id ?? tabs[0].id;
  function selectTab(next: string) {
    const query = new URLSearchParams(visit.homeQuery);
    query.delete(pageParam);
    if (next === tabs[0].id) query.delete(param);
    else query.set(param, next);
    return visit.href('', query);
  }
  return (
    <Tabs
      value={value}
      className="zone-discovery-tabs"
      id={id}
      tabIndex={id ? -1 : undefined}
      onValueChange={(id) => {
        if (typeof id !== 'string' || id === value) return;
        void router.navigate({ href: selectTab(id), resetScroll: false, hashScrollIntoView: false });
      }}
    >
      <ClientOnly
        fallback={
          <nav className="zone-sample-chips" aria-label={label}>
            {tabs.map((tab) => (
              <a key={tab.id} href={selectTab(tab.id)} aria-current={value === tab.id ? 'page' : undefined}>
                {tab.label}
              </a>
            ))}
          </nav>
        }
      >
        <TabsList aria-label={label} variant={showMore ? 'default' : 'line'}>
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              <span className="wrap-anywhere">{tab.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </ClientOnly>
      {tabs.map((tab) => (
        <TabsContent key={tab.id} value={tab.id}>
          {paged || renderWorks ? (
            <DiscoveryGrid
              kind={renderWorks ? 'covers' : 'cards'}
              label={tab.label}
              works={tab.works}
              requestedPage={page}
              pageHref={paged ? pageHref : undefined}
            >
              {(works) =>
                renderWorks ? (
                  renderWorks(works, tab, (work) => workHref(visit, tab, catalogue, work, sampleSectionAnchor(param)))
                ) : (
                  <Cards
                    shelf={{ ...tab, works }}
                    visit={visit}
                    catalogue={catalogue}
                    limit={works.length}
                    origin={sampleSectionAnchor(param)}
                  />
                )
              }
            </DiscoveryGrid>
          ) : (
            <Cards shelf={tab} visit={visit} catalogue={catalogue} limit={12} origin={sampleSectionAnchor(param)} />
          )}
          {showMore && tab.id === value && (
            <ShelfLink destination={tab.destination} visit={visit} origin={sampleSectionAnchor(param)} />
          )}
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
      <Cards
        shelf={shelf}
        visit={visit}
        catalogue={catalogue}
        limit={6}
        origin={sampleSectionAnchor(destination.path)}
      />
      <ShelfLink
        destination={{ ...destination, label: `More ${destination.label}` }}
        visit={visit}
        origin={sampleSectionAnchor(destination.path)}
      />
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
      <Cards shelf={feature} visit={visit} catalogue={catalogue} limit={6} origin={sampleSectionAnchor('spotlight')} />
      <ShelfLink destination={feature.destination} visit={visit} origin={sampleSectionAnchor('spotlight')} />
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
