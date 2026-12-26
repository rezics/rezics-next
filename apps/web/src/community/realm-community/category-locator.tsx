import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronDown, ChevronUp, CornerDownLeft, Search } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { RealmPublicationCategory } from '../contract/visit';
import type { PublishedSubject } from '../realm-page-model';
import { realmShelfRow } from '../realm-reading-return';
import { subjectTitle } from './category-presentation';

type LocatorProps = {
  items: readonly PublishedSubject[];
  locale: string;
  category: RealmPublicationCategory;
  current: () => boolean;
};

/** Locate a displayed title without filtering the shelf or changing its supplying address. */
export function CategoryLocator(props: LocatorProps) {
  const { category, locale, items, current } = props;
  if (items.length < 3 || !current() || !items.some((item) => subjectTitle(item, locale))) return null;
  return <TitleLocator key={`${category}:${locale}`} {...props} />;
}

function TitleLocator({ category, locale, items, current }: LocatorProps) {
  const input = useRef<HTMLInputElement>(null);
  const status = useId();
  const [source, setSource] = useState(items);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);

  function edit(value: string) {
    setQuery(value);
    setIndex(0);
  }

  // useShelfList preserves the existing row objects across appends, including sparse windows.
  // A replacement can have the same IDs but is a new reading of the shelf.
  if (source !== items) {
    setSource(items);
    if (!source.every((entry, position) => items[position] === entry)) edit('');
  }

  const fold = (value: string) => value.normalize('NFKC').toLocaleLowerCase(locale);
  const needle = fold(query.trim());
  const matches = needle
    ? items.flatMap((item) => {
        const title = subjectTitle(item, locale);
        return title && fold(title).includes(needle) ? [{ title, item }] : [];
      })
    : [];
  const match = matches[index];
  const multiple = matches.length > 1;
  const detail = multiple && match?.item.description;

  function move(step: number) {
    if (!current()) return edit('');
    if (multiple) setIndex((position) => (position + step + matches.length) % matches.length);
  }

  function jump() {
    if (!current()) return edit('');
    const field = input.current;
    if (!match || !field?.isConnected) return;
    const row = field.ownerDocument.getElementById(`realm-${realmShelfRow[category]}-${match.item.id}`);
    const shelf = field.closest(`[data-slot="realm-community-${category}"]`);
    if (!row || (shelf && !shelf.contains(row))) return;
    row.focus({ preventScroll: true });
    if (current() && row.isConnected) row.scrollIntoView?.({ block: 'center' });
  }

  return (
    <div className="min-w-0 max-w-xl space-y-1">
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={input}
          type="search"
          enterKeyHint="go"
          autoComplete="off"
          spellCheck={false}
          aria-label={m.rwcatlocate_find()}
          placeholder={m.rwcatlocate_find()}
          aria-describedby={status}
          className="scroll-my-28 ps-9"
          value={query}
          onChange={(event) => edit(current() ? event.currentTarget.value : '')}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              jump();
            } else if (event.key === 'Escape' && query) {
              event.preventDefault();
              edit('');
            } else if (multiple && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
              event.preventDefault();
              move(event.key === 'ArrowDown' ? 1 : -1);
            }
          }}
        />
      </div>
      <p
        id={status}
        role="status"
        aria-atomic="true"
        className="px-2 text-sm wrap-anywhere text-muted-foreground empty:hidden"
      >
        {match ? (
          <>
            {m.reader_find_position({ position: index + 1, count: matches.length })}
            <bdi className="sr-only"> {match.title}</bdi>
            {detail && <bdi lang={detail.language}> · {detail.value}</bdi>}
          </>
        ) : needle ? (
          m.rwcatlocate_empty()
        ) : null}
      </p>
      {match && (
        <div className="flex min-w-0 items-center gap-1">
          <Button
            type="button"
            variant="link"
            className="ui-control min-w-0 flex-1 justify-start px-2 text-start"
            aria-label={m.rwcatlocate_jump({ title: match.title })}
            aria-describedby={detail ? status : undefined}
            onClick={jump}
          >
            <CornerDownLeft aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
            <bdi className="line-clamp-2 min-w-0 wrap-anywhere">{match.title}</bdi>
          </Button>
          {multiple && (
            <>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="ui-touch-target"
                aria-label={m.reader_find_previous()}
                onClick={() => move(-1)}
              >
                <ChevronUp aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="ui-touch-target"
                aria-label={m.reader_find_next()}
                onClick={() => move(1)}
              >
                <ChevronDown aria-hidden="true" />
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
