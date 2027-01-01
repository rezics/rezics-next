import { SearchProgress } from '../search/search-window';
import { useRouter } from '@tanstack/react-router';
import { useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { SidebarMenu, SidebarMenuItem } from '@rezics/ui/shadcn/sidebar';
import { LocateFixed, Search } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { ShellPathLink } from '../shell/path-link';
import { productName } from '../shell/product-navigation';
import { manuscriptBookLink, manuscriptPlacementLink } from './book-toc';
import type { ChapterRange, Direction } from './chapter-window';
import type { StudioFailure } from './contract';
import { manuscriptCopy } from './manuscript-editor-copy';
import { choiceCopy } from './narrata-choice-copy';
import { useWritingAnchor, useWritingChapters, type WritingVisit } from './use-writing-outline';
import { writingControlsCopy } from './writing-controls-copy';

type OutlineProps = WritingVisit & { bookHref: string; menu: ReactNode };

export function WritingOutline(props: OutlineProps) {
  const { locale, menu, bookHref } = props;
  const { anchor, retry, retire } = useWritingAnchor(props);
  const options = { locale };
  return (
    <ShellContextNavigation workspace label={productName('studio', locale)}>
      <section
        className="studio-writing-outline studio-navigation"
        aria-label={m.studio_book_outline_label({}, options)}
      >
        {anchor && 'items' in anchor ? (
          <ChapterFinder visit={props} anchor={anchor} retire={retire} />
        ) : (
          <>
            <div className="flex items-center justify-between ps-2">
              <h2 className="font-semibold">{m.studio_book_outline_heading({}, options)}</h2>
              {menu}
            </div>
            {anchor ? (
              <div role="alert" className="grid justify-items-start gap-2 px-2 py-3 text-sm">
                <p>{anchor.message}</p>
                {anchor.kind === 'unavailable' && !anchor.notFound ? (
                  <Button type="button" size="sm" variant="outline" onClick={retry}>
                    {writingControlsCopy(locale).retry}
                  </Button>
                ) : (
                  <ShellPathLink {...manuscriptBookLink(bookHref)} className="studio-skip">
                    {manuscriptCopy[locale].openBook}
                  </ShellPathLink>
                )}
              </div>
            ) : (
              <p role="status" className="px-2 py-3 text-sm text-muted-foreground">
                {m.studio_draft_point_loading({}, options)}
              </p>
            )}
          </>
        )}
      </section>
    </ShellContextNavigation>
  );
}

type Ready = { visit: OutlineProps; anchor: ChapterRange; retire: (error: StudioFailure) => void };

type BrowsePosition = { top: number; range: ChapterRange };

function ChapterFinder({ visit, anchor, retire }: Ready) {
  const { locale, menu } = visit;
  const options = { locale };
  const copy = writingControlsCopy(locale);
  const [filter, setFilter] = useState('');
  const [composition, compose] = useState<string>();
  const [away, setAway] = useState(false);
  const [reset, recenter] = useState(0);
  const [submit, setSubmit] = useState(false);
  const [resume, save] = useState<BrowsePosition>();
  const [results, setResults] = useState<number>();
  const snapshot = useRef<() => BrowsePosition | undefined>(null);
  const panel = useRef<HTMLDivElement>(null);
  const search = composition ?? filter.trim();
  const count = search && results !== undefined ? results : anchor.chapterCount;
  const singular = new Intl.PluralRules(locale).select(count) === 'one';
  const countLabel =
    search && results !== undefined
      ? singular
        ? m.curation_puck_result
        : m.curation_puck_results
      : singular
        ? m.studio_release_chapters_one
        : m.studio_release_chapters_other;
  const locate = () => {
    setFilter('');
    setSubmit(false);
    setAway(false);
    save(undefined);
    recenter(reset + 1);
  };
  return (
    <>
      <div className="flex min-w-0 shrink-0 items-center gap-1 ps-2">
        <h2 className="me-auto flex min-w-0 flex-wrap items-baseline gap-x-2 font-semibold wrap-anywhere">
          {m.studio_book_outline_heading({}, options)}
          <span aria-live="polite" className="text-xs font-normal text-muted-foreground tabular-nums">
            {countLabel({ count: count.toLocaleString(locale) }, options)}
          </span>
        </h2>
        {(away || search) && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={copy.locate}
            title={copy.locate}
            onClick={locate}
          >
            <LocateFixed />
          </Button>
        )}
        {menu}
      </div>
      <div className="shrink-0 px-1 py-2">
        <InputGroup className="rounded-md bg-background">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={filter}
            autoComplete="off"
            enterKeyHint="go"
            maxLength={512}
            placeholder={copy.search}
            aria-label={m.book_chapter_search_open({}, options)}
            onCompositionStart={() => {
              if (!search) save(snapshot.current?.());
              setSubmit(false);
              compose(search);
            }}
            onCompositionEnd={(event) => {
              setFilter(event.currentTarget.value);
              compose(undefined);
            }}
            onChange={(event) => {
              if (!search && composition === undefined) save(snapshot.current?.());
              setSubmit(false);
              setFilter(event.target.value);
            }}
            onBlur={() => setSubmit(false)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || composition !== undefined) return;
              if (event.key === 'Escape' && filter) {
                event.preventDefault();
                event.stopPropagation();
                setFilter('');
                setSubmit(false);
              } else if (event.key === 'Enter' && search) {
                event.preventDefault();
                setSubmit(true);
              } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                const list = panel.current;
                if (!list) return;
                const top = list.getBoundingClientRect().top;
                const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-chapter-row]'));
                (rows.find((row) => row.getBoundingClientRect().top >= top) ?? rows[0])?.focus();
              }
            }}
          />
        </InputGroup>
      </div>
      <ChapterList
        key={JSON.stringify([search, reset])}
        visit={visit}
        anchor={anchor}
        retire={retire}
        panel={panel}
        resume={search ? undefined : resume}
        snapshot={snapshot}
        setResults={setResults}
        search={search}
        setAway={setAway}
        reset={reset}
        submit={submit}
        onSubmit={() => setSubmit(false)}
        locate={locate}
      />
    </>
  );
}

// A route change remounts the editor. Carry only one clicked row's geometry
// across that change, scoped to the router, author, Book and structure.
const positions = new WeakMap<object, { key: string; offset: number; time: number }>();
function positionKey({ viewer, catalogueId, revision, locale }: WritingVisit, id: string) {
  return JSON.stringify([viewer.accountId, viewer.authnEpoch, catalogueId, revision, locale, id]);
}

function ChapterList({
  visit,
  anchor,
  retire,
  panel,
  search,
  reset,
  setAway,
  submit,
  onSubmit,
  locate,
  snapshot,
  resume,
  setResults,
}: Ready & {
  resume: BrowsePosition | undefined;
  snapshot: RefObject<(() => BrowsePosition | undefined) | null>;
  setResults: (count: number | undefined) => void;
  panel: RefObject<HTMLDivElement | null>;
  search: string;
  reset: number;
  setAway: (away: boolean) => void;
  submit: boolean;
  onSubmit: () => void;
  locate: () => void;
}) {
  const { locale, occurrenceId, bookHref, revision } = visit;
  const router = useRouter({ warn: false });
  const options = { locale };
  const copy = writingControlsCopy(locale);
  const { range, previous, next, earlier, later, pending, failed, paused, searching, manual, number } =
    useWritingChapters(visit, resume?.range ?? anchor, search, panel, retire);
  useImperativeHandle(snapshot, () => () => range && { range, top: panel.current?.scrollTop ?? 0 }, [range, panel]);
  useLayoutEffect(() => {
    setResults(!search || earlier || later || failed || pending ? undefined : (range?.items.length ?? 0));
  }, [earlier, later, failed, pending, search, setResults, range]);
  const rows = range?.items ?? [];
  const numberWidth = Math.max(2, anchor.chapterCount.toLocaleString(locale).length);
  const afterManual = useRef<{ button: HTMLButtonElement; boundary: number; direction: Direction } | null>(null);
  const positioning = useRef<{ offset: number; top: number } | null | undefined>(undefined);
  const active = () => panel.current?.querySelector<HTMLElement>('[aria-current="page"]');
  const updateLocation = () => {
    if (search) return;
    const bounds = panel.current?.getBoundingClientRect();
    const row = active()?.getBoundingClientRect();
    setAway(!bounds || !row || row.bottom <= bounds.top || row.top >= bounds.bottom);
  };

  useLayoutEffect(() => {
    const host = panel.current;
    const row = active();
    const previous = positioning.current;
    if (!host || search || previous === null) return;
    positioning.current = null;
    if (resume) {
      host.scrollTop = resume.top;
      updateLocation();
      return;
    }
    if (!row) return;
    const top = () => row.getBoundingClientRect().top - host.getBoundingClientRect().top;
    // The first range may be too short on one side of the clicked row. Finish
    // positioning after its neighbor arrives, unless the author already scrolled.
    if (previous && Math.abs(top() - previous.top) > 1) return;
    const saved = router && positions.get(router);
    if (router) positions.delete(router);
    const restore =
      saved && !reset && saved.key === positionKey(visit, occurrenceId) && Date.now() - saved.time < 30_000;
    const offset = previous?.offset ?? (restore ? saved.offset : host.clientHeight / 3);
    host.scrollTop += top() - offset;
    const actual = top();
    if (!failed && !paused && (actual > offset + 1 ? later : actual < offset - 1 && earlier))
      positioning.current = { offset, top: actual };
    if (reset && !previous) row.focus({ preventScroll: true });
    updateLocation();
  });
  useLayoutEffect(() => {
    const host = panel.current;
    if (!host || search) return;
    updateLocation();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateLocation);
    observer.observe(host);
    return () => observer.disconnect();
  }, [panel, search, range]);

  useLayoutEffect(() => {
    if (!submit || !search || pending) return;
    const first = panel.current?.querySelector<HTMLElement>('[data-chapter-row]');
    if (!first && later && !failed && !paused) return;
    onSubmit();
    if (first?.matches('a')) first.click();
    else if (first?.hasAttribute('aria-current')) locate();
    else first?.focus();
  });

  useLayoutEffect(() => {
    const request = afterManual.current;
    const host = panel.current;
    if (!request || pending || !host) return;
    afterManual.current = null;
    const focus = host.ownerDocument.activeElement;
    if (focus !== request.button && (request.button.isConnected || focus !== host.ownerDocument.body)) return;
    const candidates = rows.filter((row) =>
      request.direction === 'earlier' ? row.number < request.boundary : row.number > request.boundary,
    );
    const row = request.direction === 'earlier' ? candidates.at(-1) : candidates[0];
    if (row) host.querySelector<HTMLElement>(`[data-chapter-row="${row.occurrenceId}"]`)?.focus();
  }, [panel, pending, rows]);

  const edge = (direction: Direction, more: boolean) => {
    const retry = failed === direction;
    const visible = retry || paused;
    const label = retry ? copy.retry : direction === 'earlier' ? m.book_catalogue_earlier({}, options) : copy.later;
    return (
      <div ref={direction === 'earlier' ? previous : next} className="min-h-px">
        {retry && (
          <p role="alert" className="px-2 text-sm text-muted-foreground">
            {choiceCopy[locale].failed}
          </p>
        )}
        {direction === 'later' && searching ? (
          <SearchProgress
            receipt={range}
            progress={
              <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
                {m.book_chapter_search_preparing({}, options)}{' '}
                {range && `${range.lastChapter.toLocaleString(locale)} / ${range.chapterCount.toLocaleString(locale)}`}
              </p>
            }
            limit={64}
            suspended={!!pending}
            locale={locale}
            read={() => manual(direction)}
          />
        ) : (
          (more || retry) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={visible ? 'ui-control-sm w-full' : 'sr-only focus:not-sr-only focus:w-full'}
              aria-disabled={!!pending}
              onClick={(event) => {
                if (pending) return;
                afterManual.current = {
                  button: event.currentTarget,
                  direction,
                  boundary: direction === 'earlier' ? (range?.firstChapter ?? 1) : (range?.lastChapter ?? 0),
                };
                manual(direction);
              }}
            >
              {label}
            </Button>
          )
        )}
      </div>
    );
  };
  return (
    <div ref={panel} className="studio-chapter-scroll" onScroll={updateLocation}>
      {edge('earlier', earlier)}
      <SidebarMenu className="studio-navigation-branch" aria-busy={!!pending}>
        {rows.map(({ occurrenceId: id, number: position, title, path, target }, index) => {
          const current = id === occurrenceId;
          const editable = 'documentId' in target && target.catalogueId === visit.catalogueId;
          const className =
            'ui-navigation-row ui-control-lg studio-navigation-row px-3 py-2 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring';
          const content = (
            <>
              <span
                className="shrink-0 text-end font-normal whitespace-nowrap text-muted-foreground tabular-nums"
                style={{ minInlineSize: `${numberWidth + 0.25}ch` }}
              >
                {position.toLocaleString(locale)}
              </span>
              <bdi className="min-w-0 wrap-anywhere">{title}</bdi>
            </>
          );
          return (
            <SidebarMenuItem key={id}>
              {path && path !== rows[index - 1]?.path && (
                <p className="px-3 py-2 text-xs font-medium wrap-anywhere text-muted-foreground">{path}</p>
              )}
              {current || !editable ? (
                <span
                  data-chapter-row={id}
                  tabIndex={-1}
                  aria-current={current ? 'page' : undefined}
                  className={editable ? className : className + ' text-muted-foreground'}
                >
                  {content}
                </span>
              ) : (
                <ShellPathLink
                  data-chapter-row={id}
                  className={className}
                  {...manuscriptPlacementLink(bookHref, id, revision)}
                  onClick={(event) => {
                    const host = panel.current;
                    if (
                      !router ||
                      !host ||
                      search ||
                      event.button ||
                      event.metaKey ||
                      event.altKey ||
                      event.shiftKey ||
                      event.ctrlKey
                    )
                      return;
                    positions.set(router, {
                      key: positionKey(visit, id),
                      offset: event.currentTarget.getBoundingClientRect().top - host.getBoundingClientRect().top,
                      time: Date.now(),
                    });
                  }}
                >
                  {content}
                </ShellPathLink>
              )}
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
      {!rows.length && !failed && !searching && (
        <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
          {pending || later
            ? m.book_chapter_search_preparing({}, options)
            : number !== undefined
              ? m.book_catalogue_no_number({ position: search }, options)
              : m.book_reader_search_no_matches({}, options)}
        </p>
      )}
      {edge('later', later)}
    </div>
  );
}
