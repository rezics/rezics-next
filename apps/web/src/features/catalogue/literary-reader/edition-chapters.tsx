import { alignByKey } from '@rezics/composition/analysis';
import { useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { cn } from '@rezics/ui/utils';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { ChapterPlacement } from '../../../books/reader/catalogue-chapters';
import { useChapterViewer } from '../../../books/reader/catalogue-contents';
import { ChapterContentsList, ChapterContentsRow, PlacementLabel } from '../../../books/reader/chapter-contents-list';
import type { ChapterBook } from '../../../books/reader/chapter-discovery';
import { useChapterMatches } from '../../../books/reader/chapter-search';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { editionEntries } from './edition-entries';
import { EditionReference, EarlierChoices } from './edition-reference';
import {
  changeEntry,
  emptySelection,
  sameEntry,
  selectedEntries,
  selectionLimit,
  type EditionPoint,
  type EditionSelection,
} from './edition-selection';
import { literaryStyle } from './style';

/** Browser Back remembers coordinates for a fresh read, never labels or chapter data. */
export type EditionVisit = EditionPoint & {
  editions: string[];
  ordered: boolean;
  source?: boolean;
  selection?: EditionSelection;
  comparing?: boolean;
  sources?: boolean;
};

type Column = {
  id: string;
  heading: ReactNode;
  status: ReactNode;
  book: ChapterBook | undefined;
  source?: ((row: ChapterPlacement) => string | undefined) | undefined;
};

function useEditionIndex(
  book: ChapterBook | undefined,
  viewer: string | null,
  generation: string,
  visit: EditionVisit | undefined,
  publicCatalogue: boolean,
) {
  const [restart, setRestart] = useState(0);
  // From a picker source, reopen its exact window. Returning from review starts both lists at the beginning.
  const cursor = !restart && !visit?.selection?.reviewing && book?.id === visit?.holder ? visit?.cursor : undefined;
  const page = useChapterMatches(
    book && {
      book,
      viewer: publicCatalogue ? null : viewer,
      publicCatalogue,
      generation: generation + ':' + restart,
      source: { kind: 'catalogue' },
    },
    undefined,
    cursor,
  );
  const entries = page.failed ? [] : editionEntries(book, page);
  return {
    entries,
    startCursor: cursor ?? null,
    chapters: new Set(entries.map(({ row }) => row.id)).size,
    first: cursor || (page.failed && (page.more || page.rows.length > 0)) ? () => setRestart((n) => n + 1) : undefined,
    page,
  };
}

export type Edition = Column & ReturnType<typeof useEditionIndex>;
export type Entry = Edition['entries'][number];

export type OpenPlacement = (event: MouseEvent<HTMLAnchorElement>, entry: Entry) => void;

function Placement({
  entry,
  open,
  ordered,
  locale,
  titleNumber,
  source,
  alternate,
  picking,
}: {
  entry: Entry;
  open: OpenPlacement;
  ordered: boolean;
  locale: Locale;
  titleNumber?: number | undefined;
  source?: string | undefined;
  alternate?: boolean;
  picking: { selection: EditionSelection; toggle: (entry: Entry) => void } | undefined;
}) {
  const { row, kind, href, ordinal } = entry;
  const o = { locale };
  const caption = (
    <>
      <span className="sr-only">{entry.edition} · </span>
      {ordered ? (
        <span className="flex min-w-0 items-baseline gap-2">
          <PlacementLabel row={row} locale={locale} />
          {titleNumber && <small className="shrink-0 whitespace-nowrap text-muted-foreground">#{titleNumber}</small>}
        </span>
      ) : (
        <>
          <span className={alternate ? undefined : 'sr-only'}>
            <bdi lang={row.lang}>{row.label || m.subject_value_unlabelled({}, o)}</bdi>
            {titleNumber && ` #${titleNumber}`} ·{' '}
          </span>
          <bdi className="font-medium tabular-nums underline underline-offset-4">
            {row.position || m.literary_edition_chapters_unknown({}, o)}
          </bdi>
        </>
      )}
      {ordered && !row.position && (
        <span className="text-xs text-muted-foreground">{m.literary_edition_chapters_unknown({}, o)}</span>
      )}
      {kind && (
        <bdi lang={kind.language} className="text-xs text-muted-foreground">
          {kind.value}
        </bdi>
      )}
      {ordinal && (
        <span className="text-xs text-muted-foreground">
          {m.literary_edition_chapters_entry({ number: ordinal }, o)}
        </span>
      )}
    </>
  );
  const checked = picking?.selection.points.some((point) => sameEntry(point, entry));
  return (
    <>
      {picking ? (
        <label className="ui-touch-target flex min-w-0 cursor-pointer items-center gap-2 rounded px-1 py-2 hover:bg-muted has-[[data-checked]]:bg-muted">
          <Checkbox
            data-holder={entry.holder}
            data-pick={row.statement}
            className="scroll-mt-[calc(var(--shell-header-height,0px)+25dvh)]"
            checked={!!checked}
            disabled={!checked && selectedEntries(picking.selection, entry.holder).length >= selectionLimit}
            onCheckedChange={() => picking.toggle(entry)}
          />
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 [&_bdi]:no-underline">{caption}</span>
        </label>
      ) : (
        <a
          href={href}
          data-holder={entry.holder}
          data-placement={row.statement}
          onClick={(event) => open(event, entry)}
          className="ui-touch-target flex min-w-0 scroll-mt-[calc(var(--shell-header-height,0px)+25dvh)] flex-wrap items-baseline gap-x-2 gap-y-1 rounded px-1 py-2 text-destination hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        >
          {caption}
        </a>
      )}
      {source && (
        <a
          href={source}
          data-holder={entry.holder}
          data-placement-source={row.statement}
          className="ui-touch-target inline-flex items-center px-1 text-xs text-destination underline-offset-4 hover:underline focus-visible:underline"
          onClick={(event) => open(event, entry)}
        >
          {m.value_why({}, o)}
          <span className="sr-only">
            {' '}
            · {entry.edition} · <bdi lang={row.lang}>{row.label}</bdi> · {row.position}{' '}
            {ordinal && m.literary_edition_chapters_entry({ number: ordinal }, o)}
          </span>
        </a>
      )}
    </>
  );
}

function placementLink(root: HTMLElement, entry: Entry, source = false) {
  return (
    root.querySelector<HTMLElement>(
      `a[data-holder="${entry.holder}"][data-placement${source ? '-source' : ''}="${entry.row.statement}"]`,
    ) ??
    root.querySelector<HTMLElement>(`[data-holder="${entry.holder}"][data-pick="${entry.row.statement}"]`) ??
    undefined
  );
}

function useComparisonTable(admitted: boolean, editions: Edition[]) {
  const table = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  useLayoutEffect(() => {
    const root = table.current;
    const header = root?.querySelector('thead');
    if (!root || !header || typeof ResizeObserver === 'undefined') return;
    // Long titles and short viewports must leave room to reach the rows.
    const measure = () =>
      setPinned(header.offsetHeight <= window.innerHeight / 4 && header.scrollWidth <= root.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(root);
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, [admitted]);
  // A newly disclosed placement can align with an earlier row above the viewport.
  const pending = useRef<{ id: string; offset: number } | null>(null);
  useLayoutEffect(() => {
    const target = pending.current;
    if (!target) return;
    const edition = editions.find(({ id }) => id === target.id);
    if (edition?.page.busy) return;
    pending.current = null;
    const root = table.current;
    const entry = edition?.entries[target.offset];
    if (!root || !entry || document.activeElement !== document.body) return;
    const link = placementLink(root, entry);
    link?.focus({ preventScroll: true });
    link?.scrollIntoView({ block: 'center' });
  }, [editions]);
  useEffect(() => {
    const cancel = () => {
      pending.current = null;
    };
    const events = ['pointerdown', 'keydown', 'wheel'] as const;
    for (const event of events) document.addEventListener(event, cancel, true);
    return () => {
      for (const event of events) document.removeEventListener(event, cancel, true);
    };
  }, []);
  return {
    table,
    pinned,
    reveal(id: string, offset: number) {
      pending.current = { id, offset };
    },
  };
}

type Reveal = (id: string, offset: number) => void;

function indexControls({ id, book, entries, page }: Edition, reveal: Reveal) {
  if (!book || !(page.more || page.busy || page.failed)) return null;
  return (
    <div
      role="group"
      aria-label={book.label}
      onClickCapture={(event) => {
        if (event.target instanceof Element && event.target.closest('button')) reveal(id, entries.length);
      }}
    >
      {page.controls}
    </div>
  );
}

function EditionHeading({ edition, locale, reveal }: { edition: Edition; locale: Locale; reveal: Reveal }) {
  const o = { locale };
  const { id, heading, status, book, entries, chapters, page, first } = edition;
  return (
    <TableHead
      role="columnheader"
      scope="col"
      className="h-auto min-w-0 px-1 pb-2 align-top whitespace-normal [&_a]:px-0"
    >
      {heading}
      {status}
      {!status && !book && <p className={literaryStyle.muted}>{m.literary_edition_compare_unavailable({}, o)}</p>}
      {book && (
        <div aria-live="polite" className="text-xs font-normal text-balance text-muted-foreground tabular-nums">
          {entries.length > 0 && m.literary_edition_chapters_counts({ chapters, entries: entries.length }, o)}
          {page.empty && m.literary_edition_chapters_empty({}, o)}
          {!entries.length && indexControls(edition, reveal)}
          {entries.length > 0 && page.more && !page.preparing && !page.failed && (
            <span className="block">{m.literary_edition_chapters_more({}, o)}</span>
          )}
          {first && (
            <Button
              type="button"
              size="sm"
              variant="link"
              className="ui-touch-target flex h-auto max-w-full px-0 text-start whitespace-normal"
              onClick={() => {
                reveal(id, 0);
                first();
              }}
            >
              {m.literary_edition_chapters_first({}, o)}
            </Button>
          )}
        </div>
      )}
    </TableHead>
  );
}

/** A column owns one bounded, independently continued index. A failed edition cannot lend another its rows. */
export function EditionChapters({
  columns,
  publicCatalogue = false,
  owner,
  visit,
  viewer,
  instance,
  locale,
}: {
  columns: Column[];
  publicCatalogue?: boolean;
  owner: string;
  visit: EditionVisit | undefined;
  viewer: string | null;
  instance: string;
  locale: string;
}) {
  const canSelect = publicCatalogue && columns.length === 2;
  const [selection, select] = useState<EditionSelection | undefined>(canSelect ? visit?.selection : undefined);
  const [ordered, setOrdered] = useState(visit?.ordered ?? false);
  const router = useRouter({ warn: false });
  const o = { locale: locale as Locale };
  // A public work page can have an anonymous cache identity even in a signed-in tab.
  const session = useChapterViewer();
  const admitted = session.ready && (!viewer || session.viewer === viewer);
  const generation = instance + ':' + session.generation;
  const scope = [session.viewer, generation, visit, publicCatalogue] as const;
  const first = useEditionIndex(admitted ? columns[0]?.book : undefined, ...scope);
  const second = useEditionIndex(admitted ? columns[1]?.book : undefined, ...scope);
  const third = useEditionIndex(admitted ? columns[2]?.book : undefined, ...scope);
  const indexes = [first, second, third];
  const editions = columns.map((column, i) => ({ ...column, ...indexes[i]! }));
  const { table, pinned, reveal } = useComparisonTable(admitted && !selection?.reviewing, editions);
  const toolbar = useRef<HTMLDivElement>(null);
  const focusAction = useRef(false);
  useLayoutEffect(() => {
    if (!focusAction.current) return;
    focusAction.current = false;
    const action = toolbar.current?.querySelector<HTMLElement>('[data-selection-action]');
    action?.focus({ preventScroll: true });
    action?.scrollIntoView({ block: 'nearest' });
  }, [selection]);
  function changeMode(next: EditionSelection | undefined) {
    focusAction.current = true;
    select(next);
  }
  const active =
    visit &&
    editions
      .flatMap(({ entries }) => entries)
      .find(
        ({ holder, row }) => holder === visit.holder && row.statement === visit.statement && row.id === visit.chapter,
      );
  const waiting = editions.some(({ page, book }) => !!book && page.busy);
  useEffect(() => {
    if (!selection?.reviewing && router && table.current && active && !waiting) {
      const root = table.current;
      restoreHistoryReturnFocus(
        router,
        'book-directory',
        root,
        owner,
        () => placementLink(root, active, visit?.source) ?? placementLink(root, active),
      );
      // The document scroll position cannot reveal a row inside the comparison dialog.
      const focused = root.ownerDocument.activeElement;
      if (focused && root.contains(focused) && focused.closest('[role="dialog"]'))
        focused.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [router, owner, active, waiting, visit, selection?.reviewing]);
  function open(event: MouseEvent<HTMLAnchorElement>, entry: Entry) {
    if (!router) return;
    const point: EditionVisit = {
      editions: columns.map(({ id }) => id),
      ordered,
      ...(selection && { selection }),
      ...(columns.some((column) => column.source) && { sources: true }),
      ...(event.currentTarget.hasAttribute('data-compare-chapters') && { comparing: true }),
      ...(event.currentTarget.dataset.placementSource && { source: true }),
      holder: entry.holder,
      statement: entry.row.statement,
      chapter: entry.row.id,
      cursor: entry.cursor,
    };
    rememberHistoryReturnFocus(router, 'book-directory', event, owner, {
      link: event.currentTarget,
      key: JSON.stringify(point),
    });
  }
  if (!admitted)
    return (
      <p role="status" className={literaryStyle.muted}>
        {session.unavailable || session.ready ? m.subject_section_failed({}, o) : m.discovery_loading({}, o)}
      </p>
    );
  if (selection?.reviewing)
    return (
      <div ref={toolbar}>
        <EditionReference
          editions={editions}
          selection={selection}
          generation={generation}
          locale={o.locale}
          update={select}
          edit={() => changeMode({ ...selection, reviewing: false })}
          clear={() => changeMode(undefined)}
          visit={visit}
          owner={owner}
          open={open}
        />
      </div>
    );
  const picking = selection && {
    selection,
    toggle: ({ holder, row, cursor }: Entry) =>
      select(changeEntry(selection, { holder, statement: row.statement, chapter: row.id, cursor })),
  };
  const counts = editions.map(({ id }) => (selection ? selectedEntries(selection, id).length : 0));
  const groups = alignByKey(first.entries, [...second.entries, ...third.entries], ({ row }) => row.id);
  const names = Map.groupBy(groups, ({ left, right }) => (left[0] ?? right[0])!.row.label);
  const titles = new Map<string, number>();
  for (const shared of names.values()) {
    if (shared.length > 1) shared.forEach((group, index) => titles.set(group.key!, index + 1));
  }
  const responsive = columns.length === 2 ? '@max-lg:grid @max-lg:grid-cols-2' : '@max-lg:grid @max-lg:grid-cols-3';
  return (
    <div
      ref={table}
      data-slot="edition-chapters"
      className={cn(
        '@container isolate min-w-0 space-y-2',
        pinned && '[&>[data-slot=table-container]]:overflow-visible',
      )}
    >
      <div
        ref={toolbar}
        className={cn(
          'flex flex-wrap items-center',
          canSelect ? 'gap-x-3 gap-y-1' : 'justify-between gap-x-4',
          selection && 'sticky top-[var(--shell-header-height,0px)] z-20 bg-background py-1',
        )}
      >
        {!canSelect && <p className={literaryStyle.muted}>{m.literary_edition_chapters_scope({}, o)}</p>}
        {canSelect &&
          (selection ? (
            <>
              <Button
                type="button"
                className="ui-control-sm"
                disabled={counts.includes(0)}
                onClick={() => changeMode({ ...selection, reviewing: true })}
              >
                {m.subject_compare_chapter_review({}, o)}
                <span aria-live="polite" className="tabular-nums">
                  {counts.join(' · ')}
                </span>
              </Button>
              <Button
                data-selection-action
                type="button"
                variant="ghost"
                className="ui-control-sm"
                onClick={() => changeMode(undefined)}
              >
                {m.action_cancel({}, o)}
              </Button>
            </>
          ) : (
            <Button
              data-selection-action
              type="button"
              className="ui-control-sm"
              variant="outline"
              disabled={editions.some(({ entries }) => !entries.length)}
              onClick={() => changeMode(emptySelection)}
            >
              {m.subject_compare_chapter_select({}, o)}
            </Button>
          ))}

        {groups.length > 0 && (
          <label className="ui-touch-target flex cursor-pointer items-center gap-2">
            <Checkbox checked={ordered} onCheckedChange={setOrdered} />
            {m.literary_edition_chapters_order({}, o)}
          </label>
        )}
      </div>
      {canSelect && (
        <p className={literaryStyle.muted}>
          {selection
            ? m.subject_compare_chapter_choose({ limit: selectionLimit }, o)
            : !ordered
              ? m.subject_compare_chapter_scope({}, o)
              : m.literary_edition_chapters_scope({}, o)}
        </p>
      )}
      {selection && (
        <EarlierChoices
          selection={selection}
          editions={editions}
          generation={generation}
          locale={o.locale}
          update={select}
        />
      )}
      <Table
        role="table"
        aria-label={m.book_contents_chapters({}, o)}
        className="table-fixed wrap-anywhere @max-lg:block"
      >
        <TableHeader
          role="rowgroup"
          className={cn(
            '@max-lg:block',
            pinned &&
              !selection &&
              'sticky top-[var(--shell-header-height,0px)] z-10 bg-background shadow-[0_1px_var(--border)]',
          )}
        >
          <TableRow role="row" className={responsive}>
            {!ordered && (
              <TableHead role="columnheader" scope="col" className="px-1 whitespace-normal @max-lg:hidden">
                {m.book_chapter_search_title({}, o)}
              </TableHead>
            )}
            {editions.map((edition) => (
              <EditionHeading key={edition.id} edition={edition} locale={o.locale} reveal={reveal} />
            ))}
          </TableRow>
        </TableHeader>
        <TableBody role="rowgroup" className="@max-lg:block">
          {ordered ? (
            <TableRow role="row" className={responsive + ' hover:bg-transparent'}>
              {editions.map(({ entries, id, source }) => (
                <TableCell role="cell" key={id} className="min-w-0 p-1 align-top whitespace-normal">
                  <ChapterContentsList>
                    {entries.map((entry) => (
                      <ChapterContentsRow
                        key={entry.row.statement}
                        occurrenceId={entry.row.statement}
                        chapter={
                          <Placement
                            picking={picking}
                            entry={entry}
                            open={open}
                            source={source?.(entry.row)}
                            ordered
                            locale={o.locale}
                            titleNumber={titles.get(entry.row.id)}
                          />
                        }
                      />
                    ))}
                  </ChapterContentsList>
                </TableCell>
              ))}
            </TableRow>
          ) : (
            groups.map((group) => {
              const entries = [...group.left, ...group.right];
              const { row } = entries[0]!;
              const titleNumber = titles.get(row.id);
              return (
                <TableRow role="row" key={group.key} className={responsive}>
                  <TableHead
                    role="rowheader"
                    scope="row"
                    className="h-auto px-1 py-2 whitespace-normal @max-lg:col-span-full @max-lg:pb-0"
                  >
                    <bdi lang={row.lang}>{row.label || m.subject_value_unlabelled({}, o)}</bdi>
                    {titleNumber && (
                      <span className="ms-2 text-xs whitespace-nowrap text-muted-foreground">#{titleNumber}</span>
                    )}
                  </TableHead>
                  {editions.map(({ id, book, page, source }) => {
                    const matches = entries.filter((e) => e.holder === id);
                    return (
                      <TableCell
                        role="cell"
                        key={id}
                        className="min-w-0 px-1 py-0 whitespace-normal @max-lg:self-center"
                      >
                        {matches.length ? (
                          matches.map((entry) => (
                            <Placement
                              picking={picking}
                              key={entry.row.statement}
                              entry={entry}
                              open={open}
                              source={source?.(entry.row)}
                              alternate={entry.row.label !== row.label || entry.row.lang !== row.lang}
                              ordered={false}
                              locale={o.locale}
                              titleNumber={titleNumber}
                            />
                          ))
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {book && !page.failed && !page.busy && !page.preparing
                              ? m.literary_edition_chapters_unmatched({}, o)
                              : '—'}
                          </span>
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })
          )}
        </TableBody>
        {editions.some(({ page, entries }) => entries.length && (page.more || page.busy || page.failed)) && (
          <TableFooter role="rowgroup" className="border-0 bg-transparent @max-lg:block">
            <TableRow role="row" className={responsive}>
              {!ordered && <TableCell className="@max-lg:hidden" />}
              {editions.map((edition) => (
                <TableCell role="cell" key={edition.id} className="min-w-0 p-1 align-top whitespace-normal">
                  {edition.entries.length > 0 && indexControls(edition, reveal)}
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
  );
}
