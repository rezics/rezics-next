import type { View } from '@rezics/composition';
import { useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { ViewTab } from './views';
import { formatCount } from '../count';
import { subjectUrlForView } from '../../subject/subject-href';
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
};

export function viewNavigationHref({ base, realm, returnTo, locale }: ViewNavigation, view: View) {
  return withSubjectVisitReturn(contextHref(subjectUrlForView({ href: base }, view), realm), returnTo ?? '', locale);
}

const barClass = 'sticky top-[var(--shell-header-height,4rem)] z-30 min-w-0 border-b border-border bg-background';
// The inactive color is the muted foreground: the 60% foreground the component defaults to does not clear 4.5:1.
const triggerClass =
  'flex min-h-10 flex-none items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring data-active:border-primary data-active:text-foreground';

const bookPrimaryViews = ['overview', 'contents', 'reviews'] as const;

/** Subject routes remain links. Book readers surface the regular reading destinations first. */
export function ViewTabs({ active, book = false, ...navigation }: ViewNavigation & { active: View; book?: boolean }) {
  const { tabs, locale, labels } = navigation;
  const primary = book ? bookPrimaryViews.flatMap((view) => tabs.filter((tab) => tab.view === view)) : tabs;
  const secondary = book ? tabs.filter(({ view }) => !primary.some((tab) => tab.view === view)) : [];
  const activeSecondary = secondary.find(({ view }) => view === active);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const rail = bar.current;
    const current = rail?.querySelector<HTMLElement>('[data-active]');
    if (!rail || !current) return;
    const track = rail.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    if (item.left < track.left || item.right > track.right) {
      rail.scrollBy?.({ left: item.left - track.left - (track.width - item.width) / 2 });
    }
  }, [active]);

  const item = ({ view, count }: ViewTab, overflow = false) => (
    <li key={view} className="flex-none">
      <a
        className={
          overflow
            ? 'flex min-h-10 items-center justify-between gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-active:bg-muted data-active:font-semibold data-active:text-foreground'
            : triggerClass
        }
        data-view={view}
        data-active={view === active ? '' : undefined}
        aria-current={view === active ? 'page' : undefined}
        href={viewNavigationHref(navigation, view)}
      >
        {labels.names[view]}
        {count && (
          <span data-slot="count" className="text-xs leading-none text-muted-foreground tabular-nums">
            {formatCount(count, locale)}
          </span>
        )}
      </a>
    </li>
  );

  return (
    <nav aria-label={labels.views} data-slot="view-tabs" className={barClass}>
      <div className="flex min-w-0 items-stretch">
        <div ref={bar} className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain">
          <ul className="flex w-max min-w-full flex-nowrap">{primary.map((tab) => item(tab))}</ul>
        </div>
        {secondary.length > 0 && (
          <details key={active} data-slot="subject-other-views" className="group relative min-w-0 max-w-[40%] shrink-0">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-sm px-2.5 text-sm font-medium text-muted-foreground marker:content-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:px-3">
              <span className="truncate">
                {activeSecondary
                  ? labels.names[activeSecondary.view]
                  : m.subject_more_views({}, { locale: locale as never })}
              </span>
              <ChevronDown
                aria-hidden="true"
                className="size-3.5 shrink-0 transition-transform group-open:rotate-180"
              />
            </summary>
            <ul className="absolute end-0 top-full z-10 mt-1 min-w-44 max-w-[min(18rem,85vw)] rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lg">
              {secondary.map((tab) => item(tab, true))}
            </ul>
          </details>
        )}
      </div>
    </nav>
  );
}
