import { TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { cn } from '@rezics/ui/utils';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { View } from '@rezics/composition';
import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { Check, ChevronDown, ChevronRight, Ellipsis, Languages } from 'lucide-react';
import { BookShelfLink } from '../../books/catalogue/shelf-link';
import { languageName } from '../../subject/language';
import { m } from '../../paraglide/messages.js';
import type { ViewTab } from './views';
import { formatCount } from '../count';
import { subjectUrlForView } from '../../subject/subject-href';
import { parseZoneVisit, zoneVisitHref } from '../../zones/visit';
import { contextHref } from './context-navigation';
import { withSubjectVisitReturn } from './subject-visit-navigation';

export type ViewTabLabels = { views: string; names: Record<View, string> };

export type ViewNavigation = {
  tabs: readonly ViewTab[];
  locale: string;
  base: string;
  labels: ViewTabLabels;
  realm?: string | undefined;
  returnTo?: string | undefined;
  zoneListReturn?: string | undefined;
};

/** The Zone shell admits the list against its current navigation. Only its own Subject views can carry it. */
export function withZoneListReturn(href: string, locale: string, listHref: string | undefined): string {
  if (!listHref) return href;
  const destination = parseZoneVisit(href, locale);
  if (destination?.target.kind !== 'subject' || zoneVisitHref(destination) !== href) return href;
  const list = parseZoneVisit(listHref, locale);
  if (list?.target.kind !== 'route' || list.zoneId !== destination.zoneId || zoneVisitHref(list) !== listHref)
    return href;
  return href + '?' + new URLSearchParams({ via: listHref });
}

export function viewNavigationHref({ base, realm, returnTo, locale, zoneListReturn }: ViewNavigation, view: View) {
  const href = contextHref(subjectUrlForView({ href: base }, view), realm);
  return withZoneListReturn(withSubjectVisitReturn(href, returnTo ?? '', locale), locale, zoneListReturn);
}

const barClass =
  'sticky top-[var(--shell-header-height,4rem)] z-30 @container min-w-0 border-b border-border bg-background';
// The inactive color is the muted foreground: the 60% foreground the component defaults to does not clear 4.5:1.
const triggerClass =
  'flex min-h-11 items-center border-b-2 border-transparent text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring data-active:border-primary data-active:text-foreground';

const destinations = {
  account: {
    item: 'flex-none',
    link: `${triggerClass} flex-none gap-1.5 whitespace-nowrap px-3`,
  },
  reader: {
    item: 'min-w-0 flex-auto @lg:flex-initial',
    link: `${triggerClass} flex-col justify-center gap-y-0.5 px-1 text-center wrap-anywhere @lg:flex-row @lg:gap-x-1.5 @lg:px-3`,
  },
  facts: {
    item: 'min-w-0',
    link: 'flex min-h-11 min-w-0 items-center gap-1 rounded-sm py-2 text-sm font-semibold wrap-anywhere hover:bg-muted/40 hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
  },
  list: {
    item: 'min-w-0',
    link: 'ui-menu-row flex items-center justify-between gap-3 text-muted-foreground data-active:bg-muted data-active:font-semibold data-active:text-foreground',
  },
};

function destination(
  navigation: ViewNavigation,
  active: View | 'questions' | 'classification',
  { view, count }: ViewTab,
  placement: keyof typeof destinations,
) {
  const { labels, locale } = navigation;
  const styles = destinations[placement];
  return (
    <li key={view} className={styles.item}>
      <a
        className={styles.link}
        data-view={view}
        data-active={view === active ? '' : undefined}
        aria-current={view === active ? 'page' : undefined}
        href={viewNavigationHref(navigation, view)}
      >
        {placement === 'facts' ? <span className="min-w-0">{labels.names[view]}</span> : labels.names[view]}
        {count && (
          <span
            data-slot="count"
            className="shrink-0 text-xs leading-none whitespace-nowrap text-muted-foreground tabular-nums"
          >
            {formatCount(count, locale)}
          </span>
        )}
        {placement === 'facts' && (
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        )}
      </a>
    </li>
  );
}

// The overview and directory share one admission decision, including unknown and lower-bound counts.
export function OverviewFactLinks({
  includeOtherViews = false,
  history,
  ...navigation
}: ViewNavigation & { includeOtherViews?: boolean; history?: ReactNode }) {
  const facts = (['details', 'editions', 'releases'] as const).flatMap((view) =>
    navigation.tabs.filter((tab) => tab.view === view),
  );
  const links = includeOtherViews
    ? [...facts, ...navigation.tabs.filter((tab) => tab.view !== 'overview' && !facts.includes(tab))]
    : facts;
  if (!links.length && !history) return null;
  const list = (
    <ul data-slot="overview-fact-links" className="flex min-w-0 flex-wrap gap-x-5 border-t border-border/70">
      {links.map((tab) => destination(navigation, 'overview', tab, 'facts'))}
      {history && <li className="flex min-w-0 items-center">{history}</li>}
    </ul>
  );
  return includeOtherViews ? (
    <nav aria-label={navigation.labels.views} data-slot="view-tabs">
      {list}
    </nav>
  ) : (
    list
  );
}

/** A named task has a heading of its own. Keep its complete directory inside the frame disclosure. */
export function SubjectViewDirectory({ active, ...navigation }: ViewNavigation & { active: View | 'questions' }) {
  if (!navigation.tabs.length || (navigation.tabs.length === 1 && navigation.tabs[0]?.view === active)) return null;
  return (
    <nav aria-label={navigation.labels.views} data-slot="view-tabs">
      <ul className="grid min-w-0 gap-x-3 @sm:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4">
        {navigation.tabs.map((tab) => destination(navigation, active, tab, 'list'))}
      </ul>
    </nav>
  );
}

/** Classification belongs to the current subject and has no separate composition route. */
export function detailTabViews(tabs: readonly ViewTab[], classification: boolean, book = false) {
  const structure = (['contents', 'works', 'appearances'] as const).find(
    (view) => (!book || view === 'contents') && tabs.some((tab) => tab.view === view),
  );
  return (['overview', ...(structure ? [structure] : []), 'classification', 'relations'] as const).filter((view) =>
    view === 'classification' ? classification : tabs.some((tab) => tab.view === view),
  );
}

export function hasOnlyOverviewPanel(tabs: readonly ViewTab[], classification: boolean) {
  const views = detailTabViews(tabs, classification);
  return views.length === 1 && views[0] === 'overview';
}

/** A routed reader uses the same primary choices, with their admitted counts. */
function readerLinks(tabs: readonly ViewTab[], book: boolean) {
  return detailTabViews(tabs, false, book).flatMap((view) => tabs.filter((tab) => tab.view === view));
}

export function ViewTabs({
  active,
  local = false,
  classification = false,
  contentsTab,
  book = false,
  account = false,
  workLanguage,
  shelfType,
  shelfSubjectId,
  ...navigation
}: ViewNavigation & {
  active: View | 'classification';
  local?: boolean;
  classification?: boolean;
  contentsTab?: Ref<HTMLButtonElement>;
  book?: boolean;
  account?: boolean;
  shelfType?: string | undefined;
  shelfSubjectId?: string | undefined;
  workLanguage?: { choices: readonly string[]; current: string; choose(language: string): void };
}) {
  const { tabs, locale, labels } = navigation;
  const localViews = local ? detailTabViews(tabs, classification) : undefined;
  const primary = localViews ? [] : account ? tabs : readerLinks(tabs, book);
  const promoted = new Set<View | 'classification'>(localViews ?? primary.map(({ view }) => view));
  const secondary = tabs.filter(({ view }) => !promoted.has(view) && (!book || view !== 'details'));
  const activeSecondary = secondary.find(({ view }) => view === active);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!account && !local) return;
    const rail = bar.current;
    const current = rail?.querySelector<HTMLElement>('[data-active]');
    if (!rail || !current) return;
    const track = rail.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    if (item.left < track.left || item.right > track.right) {
      rail.scrollBy?.({ left: item.left - track.left - (track.width - item.width) / 2 });
    }
  }, [account, local, active]);

  if (
    !account &&
    !workLanguage &&
    !shelfType &&
    !secondary.length &&
    primary.length === 1 &&
    primary[0]?.view === active
  )
    return null;

  return (
    <nav aria-label={labels.views} data-slot="view-tabs" className={barClass}>
      <div className="flex min-w-0 items-stretch">
        <div
          ref={bar}
          className={account || local ? 'min-w-0 flex-1 overflow-x-auto overscroll-x-contain' : 'min-w-0 flex-1'}
        >
          {localViews ? (
            <TabsList
              variant="line"
              aria-label={labels.views}
              className="min-h-11 w-max min-w-full justify-start gap-0 p-0 @lg:min-w-0"
            >
              {localViews.map((view) => (
                <TabsTrigger
                  key={view}
                  ref={view === 'contents' ? contentsTab : undefined}
                  data-view={view}
                  value={view}
                  className="min-h-11 flex-auto transition-none after:transition-none scroll-mt-[var(--shell-header-height,4rem)] rounded-none px-0.5 text-center text-xs whitespace-nowrap text-muted-foreground group-data-horizontal/tabs:after:bottom-0 @min-[21rem]:px-1 @min-[21rem]:text-[13px] @sm:px-2 @sm:text-sm @lg:flex-none @lg:px-3"
                >
                  {view === 'classification'
                    ? m.subject_classification({}, { locale: locale as never })
                    : labels.names[view]}
                </TabsTrigger>
              ))}
            </TabsList>
          ) : (
            <ul className={account ? 'flex w-max min-w-full flex-nowrap' : 'flex min-w-0 items-stretch'}>
              {primary.map((tab) =>
                destination(navigation, active, book ? { view: tab.view } : tab, account ? 'account' : 'reader'),
              )}
            </ul>
          )}
        </div>
        {(secondary.length > 0 || workLanguage || shelfType) && (
          <details
            key={active}
            data-slot="subject-other-views"
            className="group/more relative min-w-0 max-w-[25%] shrink-0 @lg:max-w-[40%]"
            onBlur={(event) => {
              if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
                event.currentTarget.open = false;
              }
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || !(event.target instanceof Element)) return;
              const outer = event.currentTarget;
              const openSubmenu = event.target.closest<HTMLDetailsElement>('details[open]');
              const open = openSubmenu ?? outer;
              if (!open.open || !outer.contains(open)) return;
              event.preventDefault();
              open.open = false;
              open.querySelector('summary')?.focus();
            }}
          >
            <NativeDisclosureSummary className="no-underline flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center gap-1 rounded-sm px-1 text-sm font-medium text-muted-foreground marker:content-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring @lg:px-3">
              <span className={local ? 'sr-only @sm:not-sr-only' : 'min-w-0 wrap-anywhere'}>
                {activeSecondary
                  ? labels.names[activeSecondary.view]
                  : m.subject_more_views({}, { locale: locale as never })}
              </span>
              {local && <Ellipsis aria-hidden="true" className="size-5 @sm:hidden" />}
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'size-3.5 shrink-0 transition-transform group-open/more:rotate-180',
                  local && 'hidden @sm:block',
                )}
              />
            </NativeDisclosureSummary>
            <ul className="absolute end-0 top-full z-10 mt-1 max-h-[65dvh] w-[min(18rem,100cqi)] ui-menu-list overflow-y-auto border border-border bg-popover text-popover-foreground shadow-lg">
              {secondary.map((tab) => destination(navigation, active, tab, 'list'))}
              {shelfType && (
                <li className="[&_a]:w-full [&_a]:justify-start [&_a]:px-2 [&_a]:text-popover-foreground">
                  <BookShelfLink locale={locale} type={shelfType} subjectId={shelfSubjectId} />
                </li>
              )}
              {workLanguage && (
                <li className={secondary.length || shelfType ? 'mt-1 border-t border-border pt-1' : undefined}>
                  <details className="group/languages" data-slot="book-language">
                    <NativeDisclosureSummary className="ui-menu-row no-underline flex cursor-pointer list-none items-center gap-2 font-medium marker:content-none">
                      <Languages aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      {m.subject_book_language({}, { locale: locale as never })}
                      <ChevronDown
                        aria-hidden="true"
                        className="ms-auto size-3.5 shrink-0 group-open/languages:rotate-180"
                      />
                    </NativeDisclosureSummary>
                    <ul className="ms-4 border-s border-border ps-1">
                      {workLanguage.choices.map((language) => (
                        <li key={language}>
                          <button
                            type="button"
                            aria-pressed={language === workLanguage.current}
                            className="ui-menu-row flex w-full items-center justify-between gap-2 text-start"
                            onClick={(event) => {
                              workLanguage.choose(language);
                              const submenu = event.currentTarget.closest<HTMLDetailsElement>('details');
                              const more = submenu?.parentElement?.closest<HTMLDetailsElement>('details');
                              if (submenu) submenu.open = false;
                              if (more) {
                                more.open = false;
                                more.querySelector('summary')?.focus();
                              }
                            }}
                          >
                            {languageName(language, locale) ?? language}
                            {language === workLanguage.current && (
                              <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              )}
            </ul>
          </details>
        )}
      </div>
    </nav>
  );
}
