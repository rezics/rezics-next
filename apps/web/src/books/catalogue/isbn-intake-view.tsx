import { useCallback, useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { catalogueEntries } from '../../features/catalogue/catalogue-entry';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/load-subject';
import {
  BOOK_ISBN_INPUT_LIMIT,
  lookUpBookIsbn,
  normalizeBookIsbn,
  type IsbnEdition,
  type ReadBookIsbn,
} from './isbn-intake';
import { bookIsbnReturn, writeBookIsbnReturn } from './isbn-intake-history';

type IntakeResult = { returnEdition?: string } & (
  | { state: 'idle' | 'pending' | 'invalid' | 'unavailable' }
  | { state: 'unknown'; isbn: string }
  | { state: 'candidates'; isbn: string; editions: readonly IsbnEdition[] }
);

export function BookIsbnIntake({ locale, read }: { locale: Locale; read: ReadBookIsbn }) {
  const inputId = useId();
  const statusId = useId();
  const [input, setInput] = useState('');
  const [result, setResult] = useState<IntakeResult>({ state: 'idle' });
  const active = useRef<AbortController | null>(null);
  const hidden = useRef(false);
  const candidates = useRef<HTMLUListElement>(null);
  const statusElement = useRef<HTMLParagraphElement>(null);
  const options = { locale };

  const lookup = useCallback(
    async (value: string, returnEdition?: string) => {
      active.current?.abort();
      const isbn = normalizeBookIsbn(value);
      if (!isbn) {
        active.current = null;
        setResult({ state: 'invalid' });
        return;
      }
      const operation = new AbortController();
      active.current = operation;
      setResult({ state: 'pending' });
      const next = await lookUpBookIsbn(isbn, read, locale, operation.signal).catch(() => undefined);
      if (!next || operation.signal.aborted || active.current !== operation) return;
      active.current = null;
      if (next.state === 'unique' && returnEdition === undefined) {
        window.location.assign(subjectHref(next.edition, locale).href);
        return;
      }
      const returned = returnEdition === undefined ? {} : { returnEdition };
      if (next.state === 'ambiguous' || next.state === 'unique') {
        setResult({
          state: 'candidates',
          isbn,
          editions: next.state === 'unique' ? [next.edition] : next.editions,
          ...returned,
        });
        return;
      }
      const { state } = next;
      setResult(state === 'unknown' ? { state, isbn, ...returned } : { state, ...returned });
    },
    [locale, read],
  );

  useEffect(() => {
    function restore() {
      const bookmark = bookIsbnReturn(window.history.state);
      if (hidden.current) return;
      if (!bookmark) {
        setResult((current) => (current.state === 'idle' ? current : { state: 'idle' }));
        return;
      }
      setInput(bookmark.isbn);
      void lookup(bookmark.isbn, bookmark.editionId);
    }
    function hide() {
      hidden.current = true;
      active.current?.abort();
      active.current = null;
      setResult({ state: 'idle' });
    }
    function show(event: PageTransitionEvent) {
      if (!event.persisted) return;
      hidden.current = false;
      restore();
    }
    restore();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      active.current?.abort();
      active.current = null;
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [lookup]);

  useEffect(() => {
    if (!result.returnEdition || document.activeElement !== document.body) return;
    const link = candidates.current?.querySelector<HTMLAnchorElement>(
      `[data-isbn-edition="${result.returnEdition}"] a`,
    );
    (link ?? statusElement.current)?.focus();
  }, [result]);

  const status =
    result.state === 'invalid'
      ? m.search_reader_condition_invalid({ field: 'ISBN' }, options)
      : result.state === 'unknown'
        ? m.search_no_results({}, options)
        : result.state === 'unavailable'
          ? m.library_copy_lookup_unavailable({}, options)
          : result.state === 'pending'
            ? m.library_copy_lookup_loading({}, options)
            : result.state === 'candidates'
              ? m.release_search_intro({}, options)
              : '';
  const contribution = result.state === 'unknown' ? catalogueEntries.publication({ locale, isbn: result.isbn }) : null;

  return (
    <div data-slot="book-isbn-intake" className="space-y-2">
      <form
        className="flex flex-wrap items-end gap-3"
        aria-busy={result.state === 'pending'}
        onSubmit={(event) => {
          event.preventDefault();
          writeBookIsbnReturn(window.history);
          void lookup(input);
        }}
      >
        <Field className="min-w-0 flex-1 basis-48">
          <FieldLabel htmlFor={inputId}>ISBN-10 / ISBN-13</FieldLabel>
          <Input
            id={inputId}
            value={input}
            maxLength={BOOK_ISBN_INPUT_LIMIT}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={result.state === 'invalid'}
            aria-describedby={status ? statusId : undefined}
            onChange={(event) => {
              active.current?.abort();
              active.current = null;
              writeBookIsbnReturn(window.history);
              setInput(event.currentTarget.value);
              setResult({ state: 'idle' });
            }}
          />
        </Field>
        <Button type="submit" variant="outline" disabled={result.state === 'pending'}>
          {m.nav_search({}, options)}
        </Button>
      </form>
      <p ref={statusElement} id={statusId} role="status" tabIndex={-1} className="text-sm">
        {status}
      </p>
      {contribution && (
        <a
          className={buttonVariants({ variant: 'outline', className: 'h-auto min-h-7 max-w-full whitespace-normal' })}
          href={contribution.href}
        >
          {contribution.label}
        </a>
      )}
      {result.state === 'candidates' && (
        <ul ref={candidates} aria-labelledby={statusId} className="divide-y">
          {result.editions.map((edition) => {
            const { isbn } = result;
            const label = edition.label || m.subject_value_unlabelled({}, options);
            const copiesHref = `/${locale}/library/copies?subjectId=${encodeURIComponent(edition.id)}`;
            function remember(event: MouseEvent<HTMLAnchorElement>) {
              if (hidden.current || active.current) {
                event.preventDefault();
                return;
              }
              if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              writeBookIsbnReturn(window.history, { isbn, editionId: edition.id });
            }
            return (
              <li
                key={edition.id}
                data-isbn-edition={edition.id}
                className="flex flex-wrap items-start justify-between gap-2 py-2"
              >
                <div className="min-w-0">
                  <a
                    className="underline underline-offset-4"
                    href={subjectHref(edition, locale).href}
                    onClick={remember}
                  >
                    {label}
                  </a>
                  {(edition.format || edition.language) && (
                    <p className="text-sm text-muted-foreground">
                      {[edition.format, edition.language].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <a
                  className="text-sm underline underline-offset-4"
                  href={copiesHref}
                  onClick={remember}
                  aria-label={`${m.library_copy_add({}, options)} — ${label}`}
                >
                  {m.library_copy_add({}, options)}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
