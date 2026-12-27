import { Button } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowDownIcon, SearchIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';

type ReviewRow = { title: string; reviewed: boolean };

function searchable(title: string) {
  return title.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Display the original row number. Focus by index within the adjacent list, even for identical titles. */
export function ImportReviewJump({
  listId,
  offset,
  rows,
  busy,
}: {
  listId: string;
  offset: number;
  rows: readonly ReviewRow[];
  busy: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  if (rows.length < 2) return null;
  const needle = searchable(query);
  const first = rows.findIndex((row) => !row.reviewed);
  const matches = needle ? rows.flatMap((row, index) => (searchable(row.title).includes(needle) ? [index] : [])) : [];

  function jump(index: number) {
    if (busy || !rows[index]) return;
    const list = input.current?.ownerDocument.getElementById(listId);
    if (!list || list.children.length !== rows.length) return;
    const title = list.children.item(index)?.querySelector('h3');
    if (!title || title.closest('[hidden], [inert]')) return;
    if (!title.hasAttribute('tabindex')) title.tabIndex = -1;
    title.focus({ preventScroll: true });
    title.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  }

  return (
    <div role="search" aria-labelledby={`${id}-label`} className="grid min-w-0 gap-2">
      <FieldLabel id={`${id}-label`} htmlFor={`${id}-query`}>
        {m.rwimportjump_find()}
      </FieldLabel>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <div className="relative min-w-0 flex-1 basis-64">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={input}
            type="search"
            autoComplete="off"
            id={`${id}-query`}
            placeholder={m.library_column_title()}
            aria-controls={listId}
            aria-describedby={needle ? id : undefined}
            className="ps-9"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === 'Enter') {
                event.preventDefault();
                if (matches[0] !== undefined) jump(matches[0]);
              } else if (event.key === 'Escape' && query) {
                event.preventDefault();
                event.stopPropagation();
                setQuery('');
              }
            }}
          />
        </div>
        {first >= 0 ? (
          <Button
            type="button"
            variant="link"
            aria-controls={listId}
            disabled={busy}
            className="ui-control px-0 text-start"
            onClick={() => jump(first)}
          >
            <ArrowDownIcon aria-hidden />
            {m.rwimportjump_next()}
          </Button>
        ) : null}
      </div>
      <p role="status" id={id} className="empty:sr-only text-sm text-muted-foreground">
        {needle ? (matches.length ? m.rwimportjump_matches({ count: matches.length }) : m.rwimportjump_none()) : null}
      </p>
      {matches.length > 0 && (
        <ol className="max-h-56 min-w-0 divide-y overflow-y-auto rounded-md border">
          {matches.map((index) => (
            <li key={index}>
              <Button
                size="sm"
                variant="ghost"
                type="button"
                className="ui-control-sm w-full min-w-0 items-baseline justify-start gap-3 rounded-none px-3 py-2 text-start focus-visible:-outline-offset-2"
                onClick={() => jump(index)}
                disabled={busy}
              >
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {m.rwimportjump_position({ position: offset + index + 1 })}
                </span>
                <bdi className="min-w-0 font-medium wrap-anywhere">{rows[index]!.title}</bdi>
              </Button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
