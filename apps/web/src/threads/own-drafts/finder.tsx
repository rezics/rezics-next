import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { SearchIcon, XIcon } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef } from 'react';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { m } from '../../paraglide/messages.js';
import type { OwnDraftEntry, OwnDraftLocale } from './model';

/** Match only the labels supplied on this admitted page. Never open a draft to resolve a match. */
export function matchingDrafts(rows: readonly OwnDraftEntry[], query: string, locale: OwnDraftLocale) {
  const fold = (value: string) => value.normalize('NFKC').toLocaleLowerCase(locale);
  const text = fold(query).trim();
  if (!text) return rows;
  const terms = text.split(/\s+/u);
  return rows.filter(({ title, board }) => {
    const labels = fold(`${title ?? ''} ${board.title ?? ''}`);
    return terms.every((term) => labels.includes(term));
  });
}

export function DraftFinder({
  locale,
  query,
  onChange,
  onFirstMatch,
  current: isCurrent,
}: {
  locale: OwnDraftLocale;
  query: string;
  onChange: (query: string) => void;
  onFirstMatch: () => void;
  current: () => boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const scopeId = useId();
  const label = m.rwdraftfind_label({}, { locale });
  const clearLabel = m.rwdraftfind_clear({}, { locale });
  const callbacks = useRef({ isCurrent, onChange, onFirstMatch });
  callbacks.current = { isCurrent, onChange, onFirstMatch };
  const focusQuery = useRef<string | null>(null);
  // Move only after the committed filter has mounted its matching rows.
  useLayoutEffect(() => {
    if (focusQuery.current === query) callbacks.current.onFirstMatch();
    focusQuery.current = null;
  }, [query]);
  const inHeader = useRegisterHeaderSearchPreset(
    useMemo(
      () => ({
        isCurrent: () => callbacks.current.isCurrent(),
        list: {
          label,
          scopeLabel: m.nav_drafts({}, { locale }),
          clearLabel,
          compactPlaceholder: label,
          spellCheck: false,
          query,
          onSubmit(value: string) {
            if (value === query) {
              callbacks.current.onFirstMatch();
              return;
            }
            focusQuery.current = value || null;
            callbacks.current.onChange(value);
          },
        },
      }),
      [label, locale, clearLabel, query],
    ),
  );
  if (inHeader)
    return (
      <p className="text-sm text-muted-foreground">
        {label} · {m.rwdraftfind_scope({}, { locale })}
      </p>
    );
  const clear = () => {
    onChange('');
    input.current?.focus();
  };
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="relative flex min-w-0 items-center">
        <SearchIcon aria-hidden="true" className="pointer-events-none absolute start-3 size-4 text-muted-foreground" />
        <Input
          ref={input}
          type="search"
          aria-label={label}
          aria-describedby={scopeId}
          placeholder={label}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="ps-9 pe-11 [&::-webkit-search-cancel-button]:hidden"
          value={query}
          onChange={(event) => onChange(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape' && query) {
              event.preventDefault();
              event.stopPropagation();
              clear();
            } else if (event.key === 'Enter') {
              event.preventDefault();
              onFirstMatch();
            }
          }}
        />
        {query ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ui-touch-target absolute end-0"
            aria-label={clearLabel}
            title={clearLabel}
            onClick={clear}
          >
            <XIcon aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      <p id={scopeId} className="text-xs leading-relaxed text-muted-foreground">
        {m.rwdraftfind_scope({}, { locale })}
      </p>
    </div>
  );
}
