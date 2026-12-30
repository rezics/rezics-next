import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, List, Search, Undo2 } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import {
  chapterExcerpt,
  chapterHitRanges,
  chapterMatches,
  normalizeChapterFindText,
  readChapterFindText,
} from './chapter-find-text';
import { highlightChapterHit, rememberChapterLine, revealChapterHit } from './chapter-find-position';
import { ChapterPassage } from './chapter-passage';
import './chapter-find.css';

const pageSize = 6;
const control = 'ui-control-sm min-w-0 gap-2 px-2 text-start';
type FindIndex = { body: HTMLElement; text: ReturnType<typeof readChapterFindText> };
type Selected = { ordinal: number; block: HTMLElement; start: number; node: Text };

export function ChapterFind({
  snapshot,
  article,
  current,
  locale,
}: {
  snapshot: DocumentSnapshot;
  article: RefObject<HTMLElement | null>;
  current: () => boolean;
  locale: string;
}) {
  const options = { locale: locale as never };
  const panelId = useId();
  const listId = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const origin = useRef<(() => void) | null>(null);
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<FindIndex | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [visited, setVisited] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [page, setPage] = useState(0);
  const [focus, setFocus] = useState<number | null>(null);
  const jumping = useRef(false);
  const focusOpener = useRef(false);
  const normalized = normalizeChapterFindText(query);
  const searching = open && visible && normalized !== '';
  const matches = useMemo(() => chapterMatches(index?.text ?? [], normalized), [index, normalized]);
  const { count } = matches;
  const active = selected && selected.ordinal < count ? matches.at(selected.ordinal) : null;
  const position =
    active &&
    selected &&
    active.run.block === selected.block &&
    active.start === selected.start &&
    active.run.fragments[0]?.node === selected.node
      ? selected.ordinal
      : -1;
  const first = Math.min(page, Math.max(0, Math.ceil(count / pageSize) - 1)) * pageSize;
  const end = Math.min(first + pageSize, count);

  useLayoutEffect(() => {
    const tools = opener.current?.closest<HTMLDetailsElement>('[data-slot="chapter-tools"]');
    if (!tools) return;
    const summary = tools.querySelector('summary');
    // Capture the reading line before Tools covers it.
    const capture = () => {
      if (!open && !tools.open && article.current && current())
        origin.current = rememberChapterLine(article.current, tools);
    };
    const sync = () => {
      setVisible(tools.open);
      if (!tools.open && !open) origin.current = null;
    };
    sync();
    summary?.addEventListener('click', capture);
    tools.addEventListener('toggle', sync);
    return () => {
      summary?.removeEventListener('click', capture);
      tools.removeEventListener('toggle', sync);
    };
  }, [article, current, open]);

  useLayoutEffect(() => {
    if (open) input.current?.focus();
    else if (focusOpener.current) {
      focusOpener.current = false;
      opener.current?.focus();
    }
  }, [open]);

  useLayoutEffect(() => {
    if (!searching || !current()) {
      setIndex(null);
      return;
    }
    const body = article.current?.querySelector<HTMLElement>('[data-slot="document-body"]');
    if (!body) return;
    const refresh = () => {
      if (current() && body.isConnected && article.current?.contains(body))
        setIndex({ body, text: readChapterFindText(body) });
    };
    refresh();
    // Only an active query observes the admitted document, including its live spoiler disclosure.
    const Observer = body.ownerDocument.defaultView?.MutationObserver;
    if (!Observer) return;
    const observer = new Observer(refresh);
    observer.observe(body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-hidden', 'class', 'data-block-id', 'hidden', 'inert', 'open', 'style'],
    });
    return () => observer.disconnect();
  }, [article, current, searching]);

  useLayoutEffect(() => {
    if (focus === null) return;
    list.current?.querySelector<HTMLButtonElement>(`[data-find-ordinal="${focus}"]`)?.focus();
    setFocus(null);
  }, [focus]);

  useLayoutEffect(() => {
    if (!searching || !index || position < 0 || !current() || !article.current?.contains(index.body)) return;
    const target = matches.at(position);
    const ranges = chapterHitRanges(index.body, target);
    if (!ranges.length) return;
    if (jumping.current && input.current) {
      jumping.current = false;
      revealChapterHit(target.run.block, ranges[0]!, input.current);
    }
    return highlightChapterHit(target.run.block, ranges);
  }, [article, current, index, matches, position, searching, selected]);

  function close(restore = false) {
    const tools = opener.current?.closest<HTMLDetailsElement>('[data-slot="chapter-tools"]');
    opener.current?.closest<HTMLElement>('[data-reader-panel]')?.style.removeProperty('--passage-space');
    setOpen(false);
    setQuery('');
    setSelected(null);
    setVisited(false);
    setPage(0);
    setExpanded(true);
    if (restore && tools && current()) {
      tools.open = false;
      tools.querySelector('summary')?.focus({ preventScroll: true });
      origin.current?.();
    } else {
      focusOpener.current = true;
    }
    // A second search launched without closing Tools starts from the place just chosen.
    origin.current = null;
  }

  function jump(ordinal: number) {
    if (!searching || !index || !count || !current() || !article.current?.contains(index.body)) return;
    const { run, start } = matches.at(ordinal);
    const node = run.fragments[0]?.node;
    if (!node?.isConnected) return;
    if (list.current?.contains(document.activeElement)) toggle.current?.focus({ preventScroll: true });
    jumping.current = true;
    setSelected({ ordinal, block: run.block, start, node });
    setVisited(true);
    setExpanded(false);
    setPage(Math.floor(ordinal / pageSize));
  }

  function move(direction: -1 | 1) {
    if (count) jump(position < 0 ? (direction === 1 ? 0 : count - 1) : (position + direction + count) % count);
  }

  function browse(ordinal: number) {
    setExpanded(true);
    setPage(Math.floor(ordinal / pageSize));
    setFocus(ordinal);
  }

  const status =
    !searching || !index
      ? ''
      : !count
        ? m.reader_find_empty({}, options)
        : position === -1
          ? m.reader_find_count({ count }, options)
          : m.reader_find_position({ position: position + 1, count }, options);

  return (
    <div className="min-w-0" data-book-reader-tools data-slot="chapter-find" data-searching={open}>
      <Button
        size="sm"
        ref={opener}
        type="button"
        variant="ghost"
        title={m.reader_find_open({}, options)}
        className="reading-tool-row"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          if (open) return close();
          if (article.current && opener.current && !origin.current)
            origin.current = rememberChapterLine(article.current, opener.current);
          setOpen(true);
        }}
      >
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <span>{m.reader_find_open({}, options)}</span>
        <ChevronRight aria-hidden className="tool-next ms-auto rtl:rotate-180" />
      </Button>
      {open ? (
        <form
          id={panelId}
          role="search"
          aria-label={m.reader_find_open({}, options)}
          className="grid min-w-0 gap-1 py-1"
          onSubmit={(event) => {
            event.preventDefault();
            move(1);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape') {
              event.preventDefault();
              close();
            } else if (event.target === input.current && event.key === 'Enter') {
              event.preventDefault();
              move(event.shiftKey ? -1 : 1);
            } else if (
              count &&
              (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
              !event.altKey &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey
            ) {
              event.preventDefault();
              const row = (event.target as HTMLElement).closest<HTMLElement>('[data-find-ordinal]');
              const down = event.key === 'ArrowDown';
              browse(
                row ? (Number(row.dataset.findOrdinal) + (down ? 1 : -1) + count) % count : down ? first : end - 1,
              );
            }
          }}
        >
          <div className="flex items-center gap-1 px-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="ui-touch-target"
              aria-label={m.reader_find_close({}, options)}
              title={m.reader_find_close({}, options)}
              onClick={() => close()}
            >
              <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
            </Button>
            <Input
              ref={input}
              type="search"
              aria-label={m.reader_find_query({}, options)}
              placeholder={m.reader_find_query({}, options)}
              autoComplete="off"
              maxLength={160}
              value={query}
              className="min-w-0 flex-1 sm:h-8"
              onChange={(event) => {
                setQuery(event.target.value);
                setSelected(null);
                setPage(0);
                setExpanded(true);
              }}
            />
            {([-1, 1] as const).map((direction) => {
              const label = direction < 0 ? m.reader_find_previous({}, options) : m.reader_find_next({}, options);
              const Icon = direction < 0 ? ChevronUp : ChevronDown;
              return (
                <Button
                  key={direction}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="ui-touch-target"
                  disabled={!count}
                  title={label}
                  aria-label={label}
                  onClick={() => move(direction)}
                >
                  <Icon aria-hidden="true" />
                </Button>
              );
            })}
          </div>
          {!normalized && visible && (
            <ChapterPassage
              snapshot={snapshot}
              article={article}
              current={current}
              locale={locale}
              visited={() => setVisited(true)}
            />
          )}
          <span role="status" className="sr-only">
            {status}
          </span>
          {(status || visited) && (
            <div className="grid min-w-0 gap-1 text-sm">
              {count ? (
                <Button
                  type="button"
                  ref={toggle}
                  variant="ghost"
                  size="sm"
                  className={`${control} w-full justify-start`}
                  aria-expanded={expanded}
                  aria-controls={expanded ? listId : undefined}
                  onClick={() => (!expanded && position >= 0 ? browse(position) : setExpanded(!expanded))}
                >
                  <List aria-hidden="true" />
                  {status}
                </Button>
              ) : (
                <span aria-hidden="true" className="px-2 text-muted-foreground">
                  {status}
                </span>
              )}
              {visited && (
                <Button type="button" variant="outline" size="sm" className={control} onClick={() => close(true)}>
                  <Undo2 aria-hidden="true" />
                  {m.reader_find_return({}, options)}
                </Button>
              )}
            </div>
          )}
          {expanded && count > 0 && (
            <ol
              key={normalized}
              ref={list}
              id={listId}
              className="chapter-find-results min-w-0 overflow-y-auto overscroll-contain border-t"
            >
              {first > 0 && (
                <li>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className={control}
                    onClick={() => browse(first - pageSize)}
                  >
                    {m.reader_find_earlier({}, options)}
                  </Button>
                </li>
              )}
              {Array.from({ length: end - first }, (_, i) => {
                const ordinal = first + i;
                const { before, match, after } = chapterExcerpt(matches.at(ordinal));
                return (
                  <li key={ordinal}>
                    <Button
                      type="button"
                      variant="ghost"
                      data-find-ordinal={ordinal}
                      aria-current={position === ordinal ? 'true' : undefined}
                      className="h-auto min-h-11 w-full justify-start gap-3 rounded-md px-2 py-2 text-start text-sm font-normal whitespace-normal aria-[current=true]:bg-muted"
                      onClick={() => jump(ordinal)}
                    >
                      <span className="min-w-5 text-end text-xs tabular-nums text-muted-foreground">{ordinal + 1}</span>
                      <bdi className="min-w-0 wrap-anywhere">
                        {before}
                        <mark className="bg-muted font-semibold text-foreground underline underline-offset-2">
                          {match}
                        </mark>
                        {after}
                      </bdi>
                    </Button>
                  </li>
                );
              })}
              {end < count && (
                <li>
                  <Button type="button" size="sm" variant="ghost" className={control} onClick={() => browse(end)}>
                    {m.reader_find_later({}, options)}
                  </Button>
                </li>
              )}
            </ol>
          )}
        </form>
      ) : null}
    </div>
  );
}
