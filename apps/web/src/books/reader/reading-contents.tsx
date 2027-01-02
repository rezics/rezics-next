import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import type { BookTitleDirection } from '@rezics/reader';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetClose } from '@rezics/ui/shadcn/sheet';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRight, List, LocateFixed, Search, X, LoaderCircle } from 'lucide-react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { SearchProgress } from '../../search/search-window/progress';
import { m } from '../../paraglide/messages.js';
import {
  sameSelection,
  type BookChapterAddress,
  type BookChapterPage,
  type BookOccurrence,
  type HostedBookSource,
} from './source';
import { createReadingTree, type ChapterLine, type ReadingTree } from './reading-tree';
import './reading-contents.css';

type Selection = {
  page: BookChapterPage;
  locale: string;
  href: (address: BookChapterAddress) => string | null;
  visit: (address: BookChapterAddress, keyboard: boolean) => void;
};

export function ReadingContents({
  source,
  current,
  ...selection
}: Selection & {
  source: HostedBookSource;
  current: () => boolean;
}) {
  const { page, locale } = selection;
  const [open, setOpen] = useState(false);
  const tree = useMemo(() => createReadingTree(source, page, locale, current), [source, page, locale, current]);
  const options = { locale: locale as never };
  const name = m.book_reader_contents({}, options);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        data-open-outline
        className="ui-control-sm flex min-h-11 shrink-0 items-center gap-2 rounded-md px-2 text-sm font-medium hover:bg-muted"
      >
        <List aria-hidden className="size-[1.125rem]" />
        {name}
      </SheetTrigger>
      <SheetContent
        side="left"
        showCloseButton={false}
        className="data-[side=left]:w-[min(24rem,94vw)] gap-0"
        data-slot="chapter-outline"
        initialFocus={false}
      >
        <Drawer
          tree={tree}
          {...selection}
          visit={(address, keyboard) => {
            setOpen(false);
            if (current() && !sameSelection(page.address.selection, address.selection))
              selection.visit(address, keyboard);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

function Drawer({ tree, ...selection }: Selection & { tree: ReadingTree }) {
  const { locale, page } = selection;
  const options = { locale: locale as never };
  const [query, setQuery] = useState('');
  const label = m.book_reader_locate_chapter({}, options);
  const search = m.book_chapter_search_open({}, options);
  const close = m.library_entry_reading_close({}, options);
  useLayoutEffect(() => tree.connect(), [tree]);
  return (
    <>
      <SheetHeader className="shrink-0 gap-3 px-4 pb-4 pt-[max(.875rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1 ps-1">
            <SheetTitle className="text-xl font-semibold">{m.book_reader_contents({}, options)}</SheetTitle>
            {page.publicationTitle && (
              <p className="mt-1 truncate text-xs text-muted-foreground" title={page.publicationTitle}>
                {page.publicationTitle}
              </p>
            )}
          </div>
          <Button
            size="icon"
            variant="ghost"
            className="size-11"
            aria-label={label}
            title={label}
            data-locate-current
            onClick={() => {
              setQuery('');
              void tree.locate();
            }}
          >
            <LocateFixed className="size-[1.125rem]" aria-hidden />
          </Button>
          <SheetClose
            className="ui-control-sm flex size-11 items-center justify-center rounded-md hover:bg-muted"
            aria-label={close}
          >
            <X aria-hidden className="size-5" />
          </SheetClose>
        </div>
        <label className="flex min-h-11 items-center gap-2 rounded-xl bg-muted/75 px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            maxLength={128}
            aria-label={search}
            placeholder={search}
            className="min-w-0 flex-1 appearance-none bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.preventDefault();
                event.stopPropagation();
                setQuery('');
              }
            }}
          />
        </label>
      </SheetHeader>
      {query.trim() ? (
        <ChapterResults key={query.trim()} tree={tree} text={query.trim()} {...selection} />
      ) : (
        <ChapterTree tree={tree} {...selection} />
      )}
    </>
  );
}

function ChapterAction({ row, page, locale, href, visit }: Selection & { row: BookOccurrence }) {
  const options = { locale: locale as never };
  if (!('chapter' in row))
    return (
      <span className="min-w-0 flex-1 px-3 py-3 text-muted-foreground">
        {row.title || m.book_reader_step_unavailable({}, options)}
      </span>
    );
  const selected = sameSelection(page.address.selection, row.chapter.selection);
  const url = href(row.chapter);
  const text = (
    <>
      <bdi className="min-w-0 flex-1 wrap-anywhere">{row.title}</bdi>
      {selected && <span className="shrink-0 text-xs font-medium">{m.book_reader_offline_current({}, options)}</span>}
    </>
  );
  const shared = { className: 'chapter-link', 'aria-current': selected ? ('location' as const) : undefined };
  return url ? (
    <a
      {...shared}
      href={url}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey ||
          event.button !== 0
        )
          return;
        event.preventDefault();
        visit(row.chapter, event.detail === 0);
      }}
    >
      {text}
    </a>
  ) : (
    <button {...shared} type="button" onClick={(event) => visit(row.chapter, event.detail === 0)}>
      {text}
    </button>
  );
}

function ChapterTree({ tree, ...selection }: Selection & { tree: ReadingTree }) {
  const options = { locale: selection.locale as never };
  const { lines, locate, loading } = useSyncExternalStore(tree.subscribe, tree.snapshot, tree.snapshot);
  if (loading)
    return (
      <div role="status" className="grid flex-1 place-items-center text-muted-foreground">
        <LoaderCircle aria-label={m.book_reader_loading({}, options)} className="size-5 animate-spin" />
      </div>
    );
  return <TreeWindow key={locate} tree={tree} lines={lines} {...selection} />;
}

function TreeWindow({ tree, lines, ...selection }: Selection & { tree: ReadingTree; lines: ChapterLine[] }) {
  const { locale, page } = selection;
  const options = { locale: locale as never };
  const root = useRef<HTMLDivElement>(null);
  const active = lines.findIndex((line) => line.key === page.address.selection.occurrenceId);
  const initial = useRef(active);
  const key = useCallback((index: number) => lines[index]!.key, [lines]);
  const list = useVirtualizer({
    count: lines.length,
    initialOffset: () => Math.max(0, (initial.current + 0.5) * 48 - (root.current?.clientHeight ?? 640) / 2),
    getScrollElement: () => root.current,
    estimateSize: () => 48,
    getItemKey: key,
    overscan: 8,
    anchorTo: 'end',
  });
  const items = list.getVirtualItems();
  const first = lines[list.range?.startIndex ?? 0];
  const path = first?.path.map((row) => row.title).join('  /  ');

  useLayoutEffect(() => {
    if (initial.current >= 0) list.scrollToIndex(initial.current, { align: 'center' });
  }, [list]);

  useEffect(() => {
    // A scroll correction can land between rendering a range and committing its new positions.
    // Only fetch edges that are still close to the measured viewport.
    const frame = requestAnimationFrame(() => {
      const box = root.current?.getBoundingClientRect();
      if (!box) return;
      for (const item of items) {
        const line = lines[item.index];
        if (!line?.fetch?.length) continue;
        const node = root.current?.querySelector<HTMLElement>('[data-index="' + item.index + '"]');
        const rect = node?.getBoundingClientRect();
        if (!rect || rect.top > box.bottom + 320 || rect.bottom < box.top - 320) continue;
        for (const request of line.fetch) void tree.load(request.parent, request.side);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [items, lines, tree]);

  const navigate = (event: KeyboardEvent, index: number, line: ChapterLine) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || line.kind !== 'row') return;
    const row = line.row;
    let next = index;
    if (event.key === 'ArrowDown') next++;
    else if (event.key === 'ArrowUp') next--;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const expand = event.key === 'ArrowRight';
      if ('contents' in row && expand !== line.expanded) {
        event.preventDefault();
        tree.toggle(row);
        return;
      }
      if (expand) {
        if (!line.expanded) return;
        next++;
      } else next = lines.findIndex((candidate) => candidate.key === row.parentOccurrenceId);
    } else return;
    event.preventDefault();
    const step = next < index ? -1 : 1;
    while (true) {
      const candidate = lines[next];
      if (candidate?.kind !== 'row' || candidate.row.kind !== 'unavailable') break;
      next += step;
    }
    if (next < 0 || next >= lines.length) return;
    const id = lines[next]!.key;
    list.scrollToIndex(next, { align: 'auto' });
    requestAnimationFrame(() => {
      const element = root.current?.querySelector<HTMLElement>('[data-index="' + next + '"]');
      if (element?.dataset.key === id) element.querySelector<HTMLElement>('a,button')?.focus({ preventScroll: true });
    });
  };
  return (
    <>
      {page.ancestors.length > 0 || path ? (
        <div
          data-slot="chapter-path"
          className="truncate bg-muted/40 px-5 py-2 text-xs text-muted-foreground empty:hidden"
          title={path}
        >
          {path}
        </div>
      ) : null}
      <div
        ref={root}
        data-slot="contents-scroll"
        role="tree"
        aria-label={m.book_reader_contents({}, options)}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t px-2 pt-2 pb-[max(.75rem,env(safe-area-inset-bottom))] [overflow-anchor:none]"
      >
        {lines.length === 0 && (
          <p role="status" className="p-4 text-muted-foreground">
            {m.book_reader_empty({}, options)}
          </p>
        )}
        <div className="relative" style={{ height: list.getTotalSize() }}>
          {items.map((item) => {
            const line = lines[item.index]!;
            const current =
              line.kind === 'row' &&
              'chapter' in line.row &&
              sameSelection(page.address.selection, line.row.chapter.selection);
            const folder = line.kind === 'row' && 'contents' in line.row;
            return (
              <div
                key={item.key}
                data-index={item.index}
                data-key={line.key}
                ref={list.measureElement}
                role={line.kind === 'row' ? 'treeitem' : 'presentation'}
                aria-level={line.depth + 1}
                aria-expanded={folder && line.kind === 'row' ? line.expanded : undefined}
                aria-disabled={(line.kind === 'row' && line.row.kind === 'unavailable') || undefined}
                className="absolute inset-x-0 top-0 py-px"
                style={{
                  transform: 'translateY(' + item.start + 'px)',
                  paddingInlineStart: Math.min(6, line.depth) * 14,
                }}
                onKeyDown={(event) => navigate(event, item.index, line)}
              >
                {line.kind === 'edge' ? (
                  <div className="flex min-h-11 items-center justify-center text-muted-foreground">
                    {line.failed ? (
                      <Button
                        variant="ghost"
                        className="min-h-11"
                        onClick={() => void tree.load(line.parent, line.side, true)}
                      >
                        {m.book_reader_retry({}, options)}
                      </Button>
                    ) : (
                      <LoaderCircle aria-label={m.book_reader_loading({}, options)} className="size-4 animate-spin" />
                    )}
                  </div>
                ) : (
                  <div
                    className="ui-navigation-row contents-row"
                    data-occurrence={line.row.occurrenceId}
                    data-current={current || undefined}
                  >
                    {'contents' in line.row && (
                      <button
                        type="button"
                        className="chapter-branch"
                        aria-expanded={line.expanded}
                        aria-label={
                          (line.expanded
                            ? m.book_reader_collapse_outline({}, options)
                            : m.book_reader_expand_outline({}, options)) +
                          ' · ' +
                          line.row.title
                        }
                        onClick={() => tree.toggle(line.row)}
                      >
                        <ChevronRight
                          aria-hidden
                          className="size-4 shrink-0 text-muted-foreground transition-transform"
                        />
                        {line.row.kind === 'container' && <bdi className="min-w-0 wrap-anywhere">{line.row.title}</bdi>}
                      </button>
                    )}
                    {line.row.kind !== 'container' && <ChapterAction row={line.row} {...selection} />}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function ChapterResults({ tree, text, ...selection }: Selection & { tree: ReadingTree; text: string }) {
  const options = { locale: selection.locale as never };
  const search = useMemo(() => tree.search(text), [tree, text]);
  const state = useSyncExternalStore(search.subscribe, search.getSnapshot, search.getSnapshot);
  const root = useRef<HTMLDivElement>(null);
  const offset = useRef(0);
  const insertion = useRef<{
    row: HTMLElement | undefined;
    top: number;
    side: BookTitleDirection;
    keyboard: boolean;
  } | null>(null);
  const keyboard = useRef<{ side: BookTitleDirection; source: Element | null } | null>(null);
  const busy = state.before === 'loading' || state.after === 'loading';

  useEffect(() => search.connect(), [search]);
  useVisibleRead(search, 180, () => void search.load('after'));

  // Keep the same occurrence under the reader's finger when either end is trimmed.
  useLayoutEffect(() => {
    const box = root.current;
    const saved = insertion.current;
    insertion.current = null;
    if (!box || !saved) return;
    if (!saved.row) {
      if (saved.keyboard) box.querySelector<HTMLElement>('.chapter-link')?.focus();
      return;
    }
    if (!saved.row.isConnected) return;
    box.scrollTop += saved.row.getBoundingClientRect().top - saved.top;
    offset.current = box.scrollTop;
    if (saved.keyboard) {
      const next = saved.side === 'after' ? saved.row.nextElementSibling : saved.row.previousElementSibling;
      next?.querySelector<HTMLElement>('.chapter-link')?.focus();
    }
  }, [state.pages]);

  const near = (box: HTMLElement, side: BookTitleDirection) =>
    (side === 'before' ? box.scrollTop : box.scrollHeight - box.scrollTop - box.clientHeight) < 240;

  const read = (side: BookTitleDirection, activation?: 'pointer' | 'keyboard') => {
    if (busy) return;
    if (activation === 'keyboard')
      keyboard.current = { side, source: root.current?.ownerDocument.activeElement ?? null };
    else if (state[side] !== 'paused') keyboard.current = null;
    const trigger = keyboard.current?.side === side && keyboard.current.source;
    void search.load(side, () => {
      const box = root.current;
      if (!box || (!activation && !near(box, side))) return false;
      const rows = box.querySelectorAll<HTMLElement>('[data-occurrence]');
      const row = rows[side === 'before' ? 0 : rows.length - 1];
      insertion.current = {
        row,
        side,
        top: row?.getBoundingClientRect().top ?? 0,
        keyboard:
          !!trigger &&
          (trigger === box.ownerDocument.activeElement ||
            (!trigger.isConnected && box.ownerDocument.activeElement === box.ownerDocument.body)),
      };
      return true;
    });
  };

  const edge = (side: BookTitleDirection) => {
    const status = state[side];
    if (status === 'end') return null;
    if (status === 'paused' || status === 'loading') {
      return (
        <div className="flex min-h-11 items-center justify-center gap-2 text-muted-foreground" role="status">
          <SearchProgress
            receipt={state}
            locale={selection.locale}
            progress={<LoaderCircle aria-label={m.book_reader_loading({}, options)} className="size-4 animate-spin" />}
            limit={64}
            suspended={busy}
            read={() => read(side)}
          />
        </div>
      );
    }
    const label =
      status === 'failed'
        ? m.book_reader_retry({}, options)
        : side === 'before'
          ? m.search_window_previous({}, options)
          : m.disclosure_show_more({}, options);
    const loading = !state.pages.length && status === 'more';
    return (
      <div className="flex min-h-11 justify-center text-muted-foreground" role="status">
        <Button
          variant="ghost"
          className="min-h-11"
          aria-disabled={busy || loading}
          onClick={(event) => {
            if (!loading) read(side, event.detail === 0 ? 'keyboard' : 'pointer');
          }}
        >
          {loading ? (
            <LoaderCircle aria-label={m.book_reader_loading({}, options)} className="size-4 animate-spin" />
          ) : (
            label
          )}
        </Button>
      </div>
    );
  };

  return (
    <div
      ref={root}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t px-2 py-2 [overflow-anchor:none]"
      data-slot="chapter-results"
      onScroll={(event) => {
        const box = event.currentTarget;
        const delta = box.scrollTop - offset.current;
        offset.current = box.scrollTop;
        const side = delta < 0 ? 'before' : 'after';
        if (delta && state[side] === 'more' && near(box, side)) read(side);
      }}
    >
      {edge('before')}
      {state.pages.map((rows) => (
        <Fragment key={rows[0]!.occurrenceId}>
          {rows.map((row) => (
            <div
              key={row.occurrenceId}
              className="ui-navigation-row contents-row my-0.5"
              data-current={
                ('chapter' in row && sameSelection(selection.page.address.selection, row.chapter.selection)) ||
                undefined
              }
              data-occurrence={row.occurrenceId}
            >
              <ChapterAction {...selection} row={row} />
            </div>
          ))}
        </Fragment>
      ))}
      {edge('after')}
      {!state.pages.length && state.after === 'end' && (
        <p role="status" className="p-3 text-center text-muted-foreground">
          {state.retired
            ? m.book_reader_navigation_unavailable({}, options)
            : m.book_reader_search_no_matches({}, options)}
        </p>
      )}
    </div>
  );
}
