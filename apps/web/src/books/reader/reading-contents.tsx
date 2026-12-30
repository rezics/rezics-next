import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetClose } from '@rezics/ui/shadcn/sheet';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRight, List, LocateFixed, Search, X, LoaderCircle } from 'lucide-react';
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
                    className="contents-row"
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
  const [state, setState] = useState<'busy' | 'more' | 'paused' | 'end' | 'error'>('busy');
  const [matches, setMatches] = useState<BookOccurrence[]>([]);
  const [retry, restart] = useState(0);
  const read = useRef<() => void>(() => {});
  useEffect(() => {
    const controller = new AbortController();
    const iterator = tree.search(text, controller.signal);
    const seen = new Set<string>();
    const next = async () => {
      setState('busy');
      const rows: BookOccurrence[] = [];
      try {
        let end = false;
        for (let count = 0; count < 8 && !rows.length; count++) {
          const window = await iterator.next();
          if (controller.signal.aborted) return;
          if (window.done) {
            end = true;
            break;
          }
          for (const row of window.value)
            if (!seen.has(row.occurrenceId)) {
              rows.push(row);
              seen.add(row.occurrenceId);
            }
        }
        setMatches((previous) => [...previous, ...rows]);
        setState(end ? 'end' : rows.length ? 'more' : 'paused');
      } catch {
        if (!controller.signal.aborted) setState('error');
      }
    };
    read.current = () => void next();
    const timer = setTimeout(read.current, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
      void iterator.return(undefined);
    };
  }, [tree, text, retry]);
  const root = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    count: matches.length,
    getScrollElement: () => root.current,
    estimateSize: () => 48,
    overscan: 6,
  });
  const items = list.getVirtualItems();
  const atEnd = matches.length > 0 && items.at(-1)?.index === matches.length - 1;
  useEffect(() => {
    if (atEnd && state === 'more') read.current();
  }, [atEnd, state, matches.length]);
  return (
    <div
      ref={root}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t px-3 py-2"
      data-slot="chapter-results"
    >
      <div className="relative" style={{ height: list.getTotalSize() }}>
        {items.map((item) => (
          <div
            key={item.key}
            data-index={item.index}
            ref={list.measureElement}
            className="contents-row absolute inset-x-0 top-0"
            style={{ transform: 'translateY(' + item.start + 'px)' }}
          >
            <ChapterAction {...selection} row={matches[item.index]!} />
          </div>
        ))}
      </div>
      <div role="status" className="flex justify-center p-3 text-muted-foreground">
        {state === 'busy' && (
          <LoaderCircle aria-label={m.book_reader_loading({}, options)} className="size-4 animate-spin" />
        )}
        {state === 'end' && !matches.length && m.book_reader_search_no_matches({}, options)}
        {state === 'paused' && (
          <Button variant="ghost" onClick={() => read.current()}>
            {m.book_chapter_search_continue({}, options)}
          </Button>
        )}
        {state === 'error' && (
          <Button
            variant="ghost"
            onClick={() => {
              setMatches([]);
              restart((n) => n + 1);
            }}
          >
            {m.book_reader_retry({}, options)}
          </Button>
        )}
      </div>
    </div>
  );
}
