import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import { RotateCcw, Search } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ListToolbar, ToolbarButton } from '@rezics/ui/toolbar';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import type { HostedOwnerBook, HostedOwnerInventory } from './hosted-contract';
import { hostedBookAnchor, type HostedInventoryVisit } from './hosted-inventory';
import { manuscriptCopy } from './manuscript-editor-copy';
import { workSearchCopy } from './work-search-copy';
import {
  filterWorks,
  forgetWork,
  firstWorks,
  keepWork,
  returningWork,
  searchWorks,
  type WorkFilter,
  type WorkRange,
} from './work-search';

const unfiltered: WorkFilter = { title: '', opening: 'any' };
const perPage = 12;
const moreGroups = 4;

type Props = {
  locale: Locale;
  visit: HostedInventoryVisit;
  page: HostedOwnerInventory;
  children: ReactNode;
  results: (
    shown: HostedOwnerBook[],
    compared: HostedOwnerBook[],
    cursors: Map<string, string | null>,
    keep: (id: string) => void,
    selected: string | undefined,
  ) => ReactNode;
};

export function WorkSearch({ locale, visit, page, children, results }: Props) {
  const options = { locale };
  const copy = workSearchCopy(locale);
  const router = useRouter({ warn: false });
  const entry = router?.history.location.state.__TSR_key;
  const [resume] = useState(() =>
    returningWork(visit, page, router?.state.location.hash || window.location.hash.slice(1), entry),
  );
  const [filter, setFilter] = useState(resume?.filter ?? unfiltered);
  const [range, setRange] = useState<WorkRange | null>(() =>
    resume ? { first: resume.first, previous: resume.previous, pages: [] } : null,
  );
  const [selected, setSelected] = useState(resume?.id);
  const [number, setNumber] = useState(1);
  const [busy, setBusy] = useState(Boolean(resume));
  const [remaining, setRemaining] = useState(0);
  const [paused, setPaused] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const report = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const returning = useRef(Boolean(resume));
  useLoadingFeedback(busy, 'activity');

  function read(start: WorkRange, { reuseOpening = false, allowance = moreGroups, seek = false } = {}) {
    setPaused(false);
    setRemaining(allowance);
    request.current?.abort();
    const next = new AbortController();
    request.current = next;
    setRange(start);
    setBusy(true);
    void searchWorks(visit, start, next.signal, setRange, reuseOpening, seek ? { filter, locale } : undefined).finally(
      () => {
        if (next.signal.aborted || !visit.isCurrent()) return;
        request.current = null;
        setBusy(false);
      },
    );
  }

  useLayoutEffect(() => {
    if (!resume) return () => request.current?.abort();
    read({ first: resume.first, previous: resume.previous, pages: [] }, { reuseOpening: true, allowance: 0 });
    const cancel = () => {
      returning.current = false;
    };
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    return () => {
      request.current?.abort();
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
    };
  }, [visit, resume]);

  function change(next: WorkFilter) {
    forgetWork(visit);
    setFilter(next);
    setSelected(undefined);
    setNumber(1);
    setRemaining(moreGroups);
    if (!next.title.trim() && next.opening === 'any') {
      request.current?.abort();
      setBusy(false);
      setRange(null);
    } else if (!range || range.first.cursor || paused) {
      // Filtering the first group stays local. A new phrase must also see books in earlier groups.
      read({ ...firstWorks(), pages: [] }, { reuseOpening: true });
    }
  }

  const view = range && filterWorks(range, filter, locale);
  const following = !busy && !paused && !selected && remaining > 0 && view?.next && !view.matches.length;
  const receipt = useMemo(() => ({ range, filter }), [range, filter]);
  useVisibleRead(receipt, following ? 350 : null, () => {
    if (!following || !view?.next || !visit.isCurrent() || request.current) return;
    read({ ...view.next, pages: [] }, { allowance: remaining - 1, seek: true });
  });
  const position = selected && view ? view.matches.findIndex((book) => book.catalogueId === selected) : -1;
  const current = position >= 0 ? Math.floor(position / perPage) + 1 : number;
  const stale = range?.issue === 'stale';
  const moved = selected && !busy && !range?.issue && position < 0;
  useLayoutEffect(() => {
    if (!returning.current || busy || !range || !selected) return;
    returning.current = false;
    const target = document.getElementById(hostedBookAnchor(selected)) ?? report.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center' });
  }, [range, selected, busy]);

  function move(start: WorkRange, allowance = moreGroups) {
    forgetWork(visit);
    setNumber(1);
    setSelected(undefined);
    report.current?.focus({ preventScroll: true });
    report.current?.scrollIntoView({ block: 'nearest' });
    read(start, { allowance });
  }
  const labels = [
    { value: 'any', label: copy.any },
    { value: 'draft', label: m.studio_books_draft({}, options) },
    { value: 'published', label: m.studio_books_published({}, options) },
    { value: 'changed', label: manuscriptCopy[locale].pendingOpening },
    { value: 'protected', label: m.studio_books_protected({}, options) },
  ] satisfies { value: WorkFilter['opening']; label: string }[];

  return (
    <>
      <ListToolbar
        label={copy.title}
        scopeClassName="grow basis-40"
        scope={
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              ref={field}
              type="search"
              aria-label={copy.title}
              placeholder={copy.title}
              className="ps-9"
              maxLength={512}
              value={filter.title}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => change({ ...filter, title: event.currentTarget.value })}
            />
          </div>
        }
        fields={
          <Select<WorkFilter['opening']>
            items={labels}
            value={filter.opening}
            onValueChange={(opening) => change({ ...filter, opening: opening ?? 'any' })}
          >
            <SelectTrigger aria-label={manuscriptCopy[locale].opening} className="max-w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {labels.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        }
        actions={
          range && (
            <ToolbarButton
              compact
              className="ui-touch-target"
              icon={<RotateCcw />}
              label={copy.clear}
              onClick={() => {
                change(unfiltered);
                field.current?.focus();
              }}
            />
          )
        }
      />
      {!range || !view ? (
        children
      ) : (
        <>
          <div className="grid min-w-0 scroll-mt-24 gap-1" data-work-results="" ref={report} tabIndex={-1}>
            <div className="studio-action-row">
              <p role="status" className="studio-help me-auto">
                {busy || following
                  ? m.studio_books_loading({}, options)
                  : stale
                    ? m.arc_entry_books_page_stale({}, options)
                    : view.checked
                      ? copy.range(
                          (range.first.before + 1).toLocaleString(locale),
                          (range.first.before + view.checked).toLocaleString(locale),
                          view.matches.length.toLocaleString(locale),
                        )
                      : range.issue
                        ? null
                        : copy.none}
                {!busy && !following && view.next && <> · {copy.unread}</>}
              </p>
              {busy || following ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  onClick={() => {
                    request.current?.abort();
                    request.current = null;
                    returning.current = false;
                    setBusy(false);
                    setPaused(true);
                  }}
                >
                  {m.search_collection_check_stop({}, options)}
                </Button>
              ) : paused ? (
                <Button type="button" variant="outline" className="ui-control" onClick={() => read(range)}>
                  {m.search_collection_check_start({}, options)}
                </Button>
              ) : null}
              {!busy &&
                !following &&
                (stale || (range.first.cursor && view.prior && view.prior.first.cursor !== null)) && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="ghost"
                    onClick={() => move({ ...firstWorks(), pages: [] })}
                  >
                    {m.book_chapter_search_restart({}, options)}
                  </Button>
                )}
              {!busy && !following && !stale && view.prior && (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  onClick={() => move({ ...view.prior!, pages: [] }, 0)}
                >
                  {copy.prior}
                </Button>
              )}
              {!busy && !following && !paused && view.next && (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  onClick={() => move({ ...view.next!, pages: [] })}
                >
                  {copy.more}
                </Button>
              )}
            </div>
            {!busy && range.issue === 'unavailable' && (
              <div className="studio-action-row">
                <p className="studio-help" role="alert">
                  {copy.interrupted}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    // A retry during return can still find the requested book on the interrupted page.
                    returning.current = Boolean(selected && position < 0);
                    report.current?.focus({ preventScroll: true });
                    read({ ...range, issue: undefined });
                  }}
                >
                  {m.studio_books_retry({}, options)}
                </Button>
              </div>
            )}
            {view.partial && page.scope.crossHome === 'complete' && (
              <p className="studio-help">{m.studio_books_partial({}, options)}</p>
            )}
            {moved && (
              <p role="status" className="studio-help">
                {copy.moved}
              </p>
            )}
          </div>
          {!stale && view.matches.length > 0 && (
            <>
              <CataloguePageNavigation
                page={current}
                pages={Math.ceil(view.matches.length / perPage)}
                onPageChange={(page) => {
                  forgetWork(visit);
                  setSelected(undefined);
                  setNumber(page);
                }}
                labels={{
                  navigation: copy.title,
                  previous: m.search_window_previous({}, options),
                  next: m.search_window_next({}, options),
                  page: (page) => m.library_window_number({ page }, options),
                }}
              />
              {results(
                view.matches.slice((current - 1) * perPage, current * perPage),
                view.works,
                view.cursors,
                (id) => keepWork(visit, page, filter, range, id, entry),
                selected,
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
