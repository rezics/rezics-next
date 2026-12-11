import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { View } from '@rezics/composition';
import { useEffect, useRef } from 'react';
import { Check, ChevronDown, Languages } from 'lucide-react';
import { languageName } from '../../subject/language';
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

const barClass = 'sticky top-[var(--shell-header-height,4rem)] z-30 @container min-w-0 border-b border-border bg-background';
// The inactive color is the muted foreground: the 60% foreground the component defaults to does not clear 4.5:1.
const triggerClass =
  'flex min-h-11 flex-none items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring data-active:border-primary data-active:text-foreground';

/** Select from the admitted destinations without changing the route inventory or its counts. */
function readerLinks(tabs: readonly ViewTab[], book: boolean) {
  const find = (view: View) => tabs.find((tab) => tab.view === view);
  const structure = book ? find('contents') : (find('contents') ?? find('works') ?? find('appearances'));
  const community = book ? find('reviews') : (find('reviews') ?? find('discussion'));
  return [find('overview'), structure, community].filter((tab): tab is ViewTab => !!tab);
}

export function ViewTabs({
  active,
  book = false,
  account = false,
  workLanguage,
  ...navigation
}: ViewNavigation & {
  active: View | 'questions';
  book?: boolean;
  account?: boolean;
  workLanguage?: { choices: readonly string[]; current: string; choose(language: string): void };
}) {
  const { tabs, locale, labels } = navigation;
  const primary = account ? tabs : readerLinks(tabs, book);
  const secondary = account ? [] : tabs.filter((tab) => !primary.includes(tab));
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

  if (!account && !workLanguage && tabs.length === 1 && tabs[0]?.view === active) return null;

  const item = ({ view, count }: ViewTab, overflow = false) => (
    <li key={view} className="flex-none">
      <a
        className={
          overflow
            ? 'flex min-h-11 items-center justify-between gap-3 rounded-md px-3 py-1 text-sm wrap-anywhere text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-active:bg-muted data-active:font-semibold data-active:text-foreground'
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
        {(secondary.length > 0 || workLanguage) && (
          <details
            key={active}
            data-slot="subject-other-views"
            className="group/more relative min-w-0 max-w-[40%] shrink-0"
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
            <NativeDisclosureSummary className="no-underline flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-sm px-2.5 text-sm font-medium text-muted-foreground marker:content-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:px-3">
              <span className="truncate">
                {activeSecondary
                  ? labels.names[activeSecondary.view]
                  : m.subject_more_views({}, { locale: locale as never })}
              </span>
              <ChevronDown
                aria-hidden="true"
                className="size-3.5 shrink-0 transition-transform group-open/more:rotate-180"
              />
            </NativeDisclosureSummary>
            <ul className="absolute end-0 top-full z-10 mt-1 max-h-[65dvh] w-[min(18rem,100cqi)] overflow-y-auto rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lg">
              {secondary.map((tab) => item(tab, true))}
              {workLanguage && (
                <li className={secondary.length ? 'mt-1 border-t border-border pt-1' : undefined}>
                  <details className="group/languages" data-slot="book-language">
                    <NativeDisclosureSummary className="no-underline flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md px-3 text-sm font-medium marker:content-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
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
                            className="flex min-h-9 w-full items-center justify-between gap-2 rounded px-2 text-start text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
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
