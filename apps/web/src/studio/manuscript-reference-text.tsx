import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { ManuscriptItem } from './manuscript-contract';
import type { Consultation, Place } from './manuscript-reference-recent';
import { referenceCopy } from './manuscript-reference-copy';

// Only the active hit needs markup. Even a single repeated letter costs at most one offset per text unit.
function occurrences(text: string, query: string, anchor?: number) {
  const offsets = new Uint32Array(Math.floor(text.length / query.length));
  const literal = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
  let count = 0;
  // Flattening a ruby boundary can create a new, overlapping match. Prefer the chosen editor range.
  for (let hit = literal.exec(text); hit; hit = literal.exec(text)) {
    if (anchor !== undefined && hit.index < anchor && literal.lastIndex > anchor) literal.lastIndex = anchor;
    else offsets[count++] = hit.index;
  }
  return offsets.subarray(0, count);
}

// Recreate the exact match sequence, including the original editor boundary if
// the writer stepped on from a cross-chapter search result.
export function restoreMatch(text: string, place: Place) {
  const matches = occurrences(text, place.query, place.anchor);
  return matches.length === place.count && matches[place.position - 1] === place.offset ? matches : null;
}

export function ReferenceText({
  item,
  remember,
  restored,
  text,
  locale,
  passage,
}: {
  text: string;
  locale: Locale;
  item: ManuscriptItem;
  remember: (entry: Consultation) => void;
  restored?: { place: Place; matches: Uint32Array } | undefined;
  passage?: { query: string; offset: number };
}) {
  const id = useId();
  const options = { locale };
  const [input, setInput] = useState(restored?.place.query ?? passage?.query ?? '');
  const [matches, setMatches] = useState<Uint32Array | undefined>(
    () => restored?.matches ?? (passage && occurrences(text, passage.query, passage.offset)),
  );
  const [index, setIndex] = useState(() =>
    restored ? restored.place.position - 1 : passage && matches ? matches.indexOf(passage.offset) : 0,
  );
  const [anchor, setAnchor] = useState(restored?.place.anchor ?? passage?.offset);
  const mark = useRef<HTMLElement>(null);
  const query = input.trim();
  const offset = matches?.[index];
  const count = matches?.length ?? 0;
  useLayoutEffect(() => {
    if (offset === undefined && query) return;
    const place = offset === undefined ? undefined : { query, offset, position: index + 1, count, anchor };
    remember({ id, item, place });
  }, [id, item, query, offset, index, count, anchor, remember]);
  useLayoutEffect(() => {
    const target = mark.current;
    const area = target?.parentElement;
    if (!target || !area) return;
    // A slow result may arrive after Write. Scroll only the reading text in that case.
    if (!area.closest('aside')?.contains(document.activeElement)) {
      area.scrollTop += target.getBoundingClientRect().top - area.getBoundingClientRect().top - area.clientHeight / 2;
    } else target.scrollIntoView({ block: 'nearest' });
  }, [matches, index]);
  if (!text.trim()) return <p>{referenceCopy[locale].noText}</p>;
  return (
    <>
      <form
        className="flex flex-wrap items-center gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          if (!query) return;
          if (count) setIndex((index + 1) % count);
          else {
            setIndex(0);
            setMatches(occurrences(text, query));
          }
        }}
      >
        <Input
          className="min-w-24 flex-1"
          type="search"
          aria-label={m.reader_find_query({}, options)}
          placeholder={m.reader_find_open({}, options)}
          autoComplete="off"
          spellCheck={false}
          maxLength={256}
          value={input}
          onChange={(event) => {
            setInput(event.currentTarget.value);
            setAnchor(undefined);
            setMatches(undefined);
          }}
        />
        {count > 0 && (
          <Button
            type="button"
            variant="ghost"
            className="ui-touch-target"
            size="icon"
            aria-label={m.reader_find_previous({}, options)}
            onClick={() => setIndex((index + count - 1) % count)}
          >
            <ChevronUp />
          </Button>
        )}
        <Button
          type="submit"
          className="ui-touch-target"
          size="icon"
          variant="ghost"
          disabled={!query}
          aria-label={count ? m.reader_find_next({}, options) : m.search_submit({}, options)}
        >
          {count ? <ChevronDown /> : <Search />}
        </Button>
        <p role="status" className="studio-help w-full empty:hidden">
          {matches &&
            (count
              ? m.reader_find_position({ position: index + 1, count }, options)
              : m.reader_find_empty({}, options))}
        </p>
      </form>
      <div
        dir="auto"
        className="studio-reference-text overflow-y-auto overscroll-contain text-base leading-relaxed whitespace-pre-wrap wrap-anywhere"
        tabIndex={0}
      >
        {offset === undefined ? (
          text
        ) : (
          <>
            {text.slice(0, offset)}
            <mark ref={mark} className="bg-primary text-primary-foreground">
              {text.slice(offset, offset + query.length)}
            </mark>
            {text.slice(offset + query.length)}
          </>
        )}
      </div>
    </>
  );
}
