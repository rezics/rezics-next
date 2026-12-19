import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Search, X } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import {
  canJumpToChapterFindBlock,
  matchChapterFindBlocks,
  normalizeChapterFindText,
  readChapterFindText,
} from './chapter-find-text';
import './chapter-find.css';

const activeMatch = 'data-chapter-find-current';
const control = 'ui-control-sm text-start';
type FindIndex = { body: HTMLElement; text: ReturnType<typeof readChapterFindText> };

export function ChapterFind({
  article,
  current,
  locale,
}: {
  article: RefObject<HTMLElement | null>;
  current: () => boolean;
  locale: string;
}) {
  const options = { locale: locale as never };
  const panelId = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<FindIndex | null>(null);
  const [selected, setSelected] = useState<HTMLElement | null>(null);
  const normalized = normalizeChapterFindText(query);
  const searching = open && visible && normalized !== '';
  const matches = useMemo(() => (index ? matchChapterFindBlocks(index.text, normalized) : []), [index, normalized]);
  const position = selected === null ? -1 : matches.indexOf(selected);
  const active = position === -1 ? null : selected;

  useLayoutEffect(() => {
    const tools = opener.current?.closest<HTMLDetailsElement>('[data-slot="chapter-tools"]');
    if (!tools) return;
    const sync = () => setVisible(tools.open);
    sync();
    tools.addEventListener('toggle', sync);
    return () => tools.removeEventListener('toggle', sync);
  }, []);

  useLayoutEffect(() => {
    if (open) input.current?.focus();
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
    if (!open || !active || !current()) return;
    active.setAttribute(activeMatch, '');
    return () => {
      active.removeAttribute(activeMatch);
    };
  }, [active, current, open]);

  function close() {
    setOpen(false);
    setQuery('');
    setSelected(null);
    opener.current?.focus();
  }

  function move(direction: -1 | 1) {
    if (!open || !index || !matches.length || !current() || !article.current?.contains(index.body)) return;
    const next = position === -1 ? (direction === 1 ? 0 : matches.length - 1) : position + direction;
    const target = matches[(next + matches.length) % matches.length]!;
    if (!canJumpToChapterFindBlock(index.body, target, normalized)) return;
    setSelected(target);
    target.scrollIntoView({ block: 'center', behavior: 'instant' });
    // A tall pinned search can cover the middle of a phone screen.
    const panel = opener.current?.closest<HTMLElement>('[data-slot="reading-position"]');
    const viewport = target.ownerDocument.defaultView;
    if (!panel || !viewport || viewport.getComputedStyle(panel).position !== 'sticky') return;
    const overlap = panel.getBoundingClientRect().bottom + 12 - target.getBoundingClientRect().top;
    if (overlap > 0) viewport.scrollBy({ top: -overlap, behavior: 'instant' });
  }

  const status =
    !searching || !index
      ? ''
      : !matches.length
        ? m.reader_find_empty({}, options)
        : position === -1
          ? m.reader_find_count({ count: matches.length }, options)
          : m.reader_find_position({ position: position + 1, count: matches.length }, options);

  return (
    <div className={open ? 'min-w-0 basis-full pb-2' : 'min-w-0'} data-book-reader-tools>
      <Button
        size="sm"
        ref={opener}
        type="button"
        variant="ghost"
        title={m.reader_find_open({}, options)}
        className={`${control} min-w-8 gap-2 px-2`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <span>{m.reader_find_open({}, options)}</span>
      </Button>
      {open ? (
        <form
          id={panelId}
          role="search"
          aria-label={m.reader_find_open({}, options)}
          className="mt-2 grid min-w-0 gap-2"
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
            }
          }}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Input
              ref={input}
              type="search"
              aria-label={m.reader_find_query({}, options)}
              placeholder={m.reader_find_query({}, options)}
              autoComplete="off"
              maxLength={160}
              value={query}
              className="min-w-0 flex-1 basis-36 sm:h-8"
              onChange={(event) => {
                setQuery(event.target.value);
                setSelected(null);
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="ui-touch-target"
              aria-label={m.reader_find_close({}, options)}
              onClick={close}
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button
              size="sm"
              type="button"
              variant="outline"
              className={control}
              disabled={!matches.length}
              onClick={() => move(-1)}
            >
              {m.reader_find_previous({}, options)}
            </Button>
            <Button
              size="sm"
              type="button"
              variant="outline"
              className={control}
              disabled={!matches.length}
              onClick={() => move(1)}
            >
              {m.reader_find_next({}, options)}
            </Button>
            <span role="status" className="min-w-0 break-words text-sm text-muted-foreground">
              {status}
            </span>
          </div>
        </form>
      ) : null}
    </div>
  );
}
