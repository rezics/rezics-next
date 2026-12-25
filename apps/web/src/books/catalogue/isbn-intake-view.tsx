import { ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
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
import { bookIsbnReturn, writeBookIsbnReturn, type BookIsbnBookmark } from './isbn-intake-history';

type IntakeResult = { bookmark?: BookIsbnBookmark } & (
  | { state: 'idle' | 'pending' | 'invalid' | 'unavailable' }
  | { state: 'unknown'; isbn: string }
  | { state: 'candidates'; isbn: string; editions: readonly IsbnEdition[] }
);

export function BookIsbnIntake({
  locale,
  read,
  initialIsbn,
}: {
  locale: Locale;
  read: ReadBookIsbn;
  initialIsbn?: string | undefined;
}) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const inputId = useId();
  const statusId = useId();
  const linked = useRef(initialIsbn);
  const [input, setInput] = useState(initialIsbn ?? '');
  const [result, setResult] = useState<IntakeResult>({ state: 'idle' });
  const active = useRef<AbortController | null>(null);
  const hidden = useRef(false);
  const candidates = useRef<HTMLUListElement>(null);
  const contribute = useRef<HTMLAnchorElement>(null);
  const statusElement = useRef<HTMLParagraphElement>(null);
  const options = { locale };

  const lookup = useCallback(
    async (value: string, source: 'submit' | 'link' | BookIsbnBookmark) => {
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
      // The native toggle event may still be queued when the resolver settles.
      if (!disclosure.current?.open) {
        setResult({ state: 'idle' });
        return;
      }
      // A link or a history return must never navigate again without a choice.
      if (next.state === 'unique' && source === 'submit') {
        writeBookIsbnReturn(window.history, { isbn, action: 'edition', editionId: next.edition.id });
        window.location.assign(subjectHref(next.edition, locale).href);
        return;
      }
      const returned = typeof source === 'object' ? { bookmark: source } : {};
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
      const isbn = bookmark?.isbn ?? linked.current;
      if (!isbn) {
        setResult((current) => (current.state === 'idle' ? current : { state: 'idle' }));
        return;
      }
      if (disclosure.current) disclosure.current.open = true;
      setInput(isbn);
      void lookup(isbn, bookmark ?? 'link');
    }
    function hide(event: PageTransitionEvent) {
      hidden.current = true;
      active.current?.abort();
      active.current = null;
      if (event.isTrusted && event.persisted) flushSync(() => setResult({ state: 'idle' }));
      else setResult({ state: 'idle' });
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
    const { bookmark } = result;
    if (!bookmark || document.activeElement !== document.body) return;
    const link =
      bookmark.action === 'contribute'
        ? contribute.current
        : candidates.current?.querySelector<HTMLAnchorElement>(
            `[data-isbn-edition="${bookmark.editionId}"] a[data-isbn-action="${bookmark.action}"]`,
          );
    (link ?? statusElement.current)?.focus();
  }, [result]);

  function remember(event: MouseEvent<HTMLAnchorElement>, bookmark: BookIsbnBookmark) {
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
    writeBookIsbnReturn(window.history, bookmark);
  }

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
    <details
      ref={disclosure}
      data-slot="book-isbn-intake"
      className="group space-y-2"
      onToggle={(event) => {
        if (event.currentTarget.open) return;
        linked.current = undefined;
        if (!active.current) return;
        active.current.abort();
        active.current = null;
        setResult({ state: 'idle' });
      }}
    >
      <NativeDisclosureSummary className="flex w-fit cursor-pointer items-center gap-1 text-sm font-medium hover:underline">
        {m.books_catalogue_isbn({}, options)}{' '}
        <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
      </NativeDisclosureSummary>
      <form
        className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:gap-3"
        aria-busy={result.state === 'pending'}
        onSubmit={(event) => {
          event.preventDefault();
          writeBookIsbnReturn(window.history);
          linked.current = undefined;
          void lookup(input, 'submit');
        }}
      >
        <Field className="min-w-0 gap-1">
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
              linked.current = undefined;
              setInput(event.currentTarget.value);
              setResult({ state: 'idle' });
            }}
          />
        </Field>
        <Button className="ui-control" type="submit" variant="outline" disabled={result.state === 'pending'}>
          {m.nav_search({}, options)}
        </Button>
      </form>
      <p ref={statusElement} id={statusId} role="status" tabIndex={-1} className="text-sm empty:hidden">
        {status}
      </p>
      {contribution && result.state === 'unknown' && (
        <a
          ref={contribute}
          className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
          href={contribution.href}
          onClick={(event) => remember(event, { isbn: result.isbn, action: 'contribute' })}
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
                    data-isbn-action="edition"
                    onClick={(event) => remember(event, { isbn, action: 'edition', editionId: edition.id })}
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
                  data-isbn-action="copy"
                  onClick={(event) => remember(event, { isbn, action: 'copy', editionId: edition.id })}
                  aria-label={`${m.library_copy_add({}, options)} — ${label}`}
                >
                  {m.library_copy_add({}, options)}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}
