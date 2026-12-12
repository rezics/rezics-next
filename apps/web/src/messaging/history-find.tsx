import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { Message } from './model';

export type HistoryMatch = { id: string; start: number; end: number };

// Keep only the neighbouring positions, even for a single character in a long history.
function historyMatches(messages: readonly Message[], text: string, selected: HistoryMatch | null) {
  let count = 0;
  let position = 0;
  let first: HistoryMatch | null = null;
  let last: HistoryMatch | null = null;
  let previous: HistoryMatch | null = null;
  let next: HistoryMatch | null = null;
  if (text.trim() && messages.some(({ body }) => body && body.length >= text.length)) {
    const literal = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
    for (const { id, body } of messages) {
      if (!body) continue;
      for (const match of body.matchAll(literal)) {
        const start = match.index;
        const end = start + match[0].length;
        count++;
        const current = { id, start, end };
        if (position && !next) next = current;
        if (selected?.id === id && selected.start === start && selected.end === end) {
          position = count;
          previous = last;
        }
        last = current;
        first ??= last;
      }
    }
  }
  return { count, position, previous: previous ?? last, next: next ?? first };
}

const iconSize = 'size-11 shrink-0 sm:size-9 pointer-coarse:size-11';

export function HistoryFind({
  messages,
  locale,
  hasOlder,
  selected,
  select,
  latest,
}: {
  messages: readonly Message[];
  locale: Locale;
  hasOlder: boolean;
  selected: HistoryMatch | null;
  select: (match: HistoryMatch | null) => void;
  latest: (() => void) | undefined;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const open = query !== null;
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const helpId = useId();
  const options = { locale };
  const label = m.rwdmfind_label({}, options);
  const close = m.header_search_close({}, options);
  const before = m.reader_find_previous({}, options);
  const after = m.reader_find_next({}, options);
  const returnLabel = m.rwdmfind_latest({}, options);
  const matches = useMemo(() => historyMatches(messages, query ?? '', selected), [messages, query, selected]);

  useLayoutEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useLayoutEffect(() => {
    if (selected && !matches.position) select(null);
  }, [matches.position, select, selected]);

  function dismiss() {
    select(null);
    setQuery(null);
    toggle.current?.focus();
  }

  if (!open && !latest) return null;
  const status = !query?.trim()
    ? ''
    : !matches.count
      ? m.rwdmfind_empty({}, options)
      : matches.position
        ? m.reader_find_position({ position: matches.position, count: matches.count }, options)
        : m.rwdmfind_count({ count: matches.count }, options);

  return (
    <div
      role={open ? 'search' : undefined}
      aria-label={open ? label : undefined}
      className={open ? 'min-w-0 flex-1 basis-80' : 'min-w-0'}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          dismiss();
        }
      }}
    >
      <div className="flex flex-wrap items-center">
        {open ? (
          <>
            <Input
              ref={input}
              type="search"
              className="h-11 min-w-24 flex-1 sm:h-9 pointer-coarse:h-11"
              aria-label={label}
              aria-describedby={helpId}
              placeholder={label}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              value={query}
              onChange={(event) => {
                select(null);
                setQuery(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                select(event.shiftKey ? matches.previous : matches.next);
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={iconSize}
              aria-label={before}
              title={before}
              disabled={!matches.previous}
              onClick={() => select(matches.previous)}
            >
              <ChevronUp aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={iconSize}
              aria-label={after}
              title={after}
              disabled={!matches.next}
              onClick={() => select(matches.next)}
            >
              <ChevronDown aria-hidden />
            </Button>
            {latest ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={iconSize}
                aria-label={returnLabel}
                title={returnLabel}
                onClick={() => {
                  select(null);
                  latest();
                }}
              >
                <ArrowDownToLine aria-hidden />
              </Button>
            ) : null}
          </>
        ) : null}
        <Button
          ref={toggle}
          type="button"
          variant="ghost"
          size={open ? 'icon' : 'sm'}
          className={
            open ? iconSize : 'h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11'
          }
          aria-expanded={open}
          aria-label={open ? close : label}
          title={open ? close : label}
          onClick={() => (open ? dismiss() : setQuery(''))}
        >
          {open ? (
            <X aria-hidden />
          ) : (
            <>
              <Search aria-hidden />
              {label}
            </>
          )}
        </Button>
      </div>
      {open ? (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs wrap-anywhere">
          <span role="status" aria-atomic="true" className="font-medium tabular-nums">
            {status}
          </span>
          <span id={helpId} className="text-muted-foreground">
            {hasOlder ? m.rwdmfind_older({}, options) : m.rwdmfind_scope({}, options)}
          </span>
        </div>
      ) : null}
    </div>
  );
}
