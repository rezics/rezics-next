import type { AnyRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { catalogueEntries } from '../../features/catalogue/catalogue-entry';
import { IsbnEditionRow } from '../../features/catalogue/isbn-edition-row';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { useSearchComposer } from '../../search/header-search/filter-region';
import { websiteSignInHref } from '../../session/return-target';
import { subjectHref } from '../../subject/subject-href';
import { catalogueIsbn, lookUpBookIsbn, type IsbnEdition, type ReadBookIsbn } from './isbn-intake';
import {
  bookIsbnReturn,
  captureBookIsbnReader,
  changeBookIsbn,
  consumeBookGesture,
  openBookEdition,
  writeBookIsbnReturn,
  type BookIsbnBookmark,
} from './isbn-intake-history';

function restingFocus() {
  return document.activeElement === document.body || document.activeElement === document.getElementById('main-content');
}

type IntakeResult = { restore?: { bookmark: BookIsbnBookmark; current(): boolean } } & (
  | { state: 'idle' | 'pending' | 'invalid' | 'unavailable' }
  | { state: 'unknown'; isbn: string }
  | { state: 'candidates'; isbn: string; editions: readonly IsbnEdition[]; complete: boolean }
);

export type BookLookup = {
  readIsbn?: ReadBookIsbn | undefined;
  initialIsbn?: string | undefined;
  router?: AnyRouter | undefined;
};

/** The header owns unsubmitted text. This reader owns only an explicitly admitted lookup. */
export function useBookLookup({
  locale,
  readIsbn,
  initialIsbn,
  router,
  guest,
  titles,
}: BookLookup & { locale: Locale; guest: boolean; titles: boolean }) {
  const [query, setQuery] = useState(initialIsbn ?? '');
  const [result, setResult] = useState<IntakeResult>({ state: 'idle' });
  const active = useRef<AbortController | null>(null);
  const composer = useSearchComposer();
  const applied = useRef(initialIsbn);
  const hidden = useRef(false);
  const statusId = useId();
  const candidates = useRef<HTMLUListElement>(null);
  const contribute = useRef<HTMLAnchorElement>(null);
  const statusElement = useRef<HTMLParagraphElement>(null);
  const options = { locale };

  const lookup = useCallback(
    async function lookup(
      isbn: string,
      source: 'submit' | 'link' | BookIsbnBookmark,
      current = source === 'link' ? undefined : captureBookIsbnReader(),
    ): Promise<void> {
      if (!readIsbn) return;
      active.current?.abort();
      const key = router?.history.location.state.__TSR_key;
      const operation = new AbortController();
      active.current = operation;
      applied.current = isbn;
      setQuery(isbn);
      setResult({ state: 'pending' });
      const next = await lookUpBookIsbn(isbn, readIsbn, locale, operation.signal).catch(() => undefined);
      if (
        !next ||
        operation.signal.aborted ||
        active.current !== operation ||
        key !== router?.history.location.state.__TSR_key
      )
        return;
      if (next.state === 'unique' && source === 'submit' && current?.()) {
        writeBookIsbnReturn(window.history, { isbn, action: 'edition', editionId: next.edition.id });
        const href = subjectHref(next.edition, locale).href;
        if (router) {
          const bookmark = await openBookEdition(router, href, operation.signal);
          if (operation.signal.aborted || active.current !== operation) return;
          if (bookmark?.isbn === isbn && bookmark.action === 'edition' && bookmark.editionId === next.edition.id)
            return lookup(isbn, bookmark, current);
          setResult({ state: 'idle' });
        } else window.location.assign(href);
        active.current = null;
        return;
      }
      active.current = null;
      const returned = typeof source === 'object' && current ? { restore: { bookmark: source, current } } : {};
      if (next.state === 'ambiguous' || next.state === 'unique') {
        setResult({
          state: 'candidates',
          isbn,
          editions: next.state === 'unique' ? [next.edition] : next.editions,
          complete: next.state === 'unique' || next.complete,
          ...returned,
        });
        return;
      }
      const { state } = next;
      setResult(state === 'unknown' ? { state, isbn, ...returned } : { state, ...returned });
    },
    [locale, readIsbn, router],
  );

  useEffect(() => {
    if (!readIsbn) return;
    let focusFrame: number | undefined;
    function restore(isbn?: string) {
      if (hidden.current) return;
      const bookmark = bookIsbnReturn(window.history.state);
      const returned = bookmark && ((!router && !isbn) || bookmark.isbn === isbn) ? bookmark : undefined;
      const value = returned?.isbn ?? isbn;
      const gesture = router && consumeBookGesture(router);
      if (value) void lookup(value, returned ?? (gesture ? 'submit' : 'link'), gesture);
      else {
        applied.current = undefined;
        setQuery('');
        setResult({ state: 'idle' });
        if (gesture && composer) {
          focusFrame = requestAnimationFrame(() => {
            if (gesture() && restingFocus()) composer.current?.editQuery();
          });
        }
      }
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
      restore(applied.current);
    }
    restore(initialIsbn);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
      active.current?.abort();
      active.current = null;
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [initialIsbn, lookup, readIsbn, router, composer]);

  const retire = useCallback(() => {
    active.current?.abort();
    active.current = null;
    applied.current = undefined;
    writeBookIsbnReturn(window.history);
    setResult({ state: 'idle' });
  }, []);

  const edit = useCallback(
    (draft: string | null) => {
      // Leaving Books for global search must also cancel a pending automatic opening.
      if (draft === null ? active.current : applied.current !== undefined && draft !== applied.current) retire();
    },
    [retire],
  );

  const submit = useCallback(
    (text: string) => {
      const isbn = readIsbn && text ? catalogueIsbn(text) : undefined;
      if (isbn === undefined && text && titles) return false;
      retire();
      if (isbn) {
        if (router && isbn !== initialIsbn) changeBookIsbn(router, locale, isbn);
        else void lookup(isbn, 'submit');
      } else if (text) {
        applied.current = text;
        setQuery(text);
        setResult({ state: 'invalid' });
      } else {
        setQuery('');
        if (router && initialIsbn) changeBookIsbn(router, locale);
      }
      return true;
    },
    [initialIsbn, lookup, router, locale, readIsbn, retire, titles],
  );

  useEffect(() => {
    if (!result.restore?.current() || !restingFocus()) return;
    const { bookmark } = result.restore;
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

  const partial = result.state === 'candidates' && !result.complete;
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
              ? partial
                ? m.wikidesk_isbn_partial({}, options)
                : m.release_search_intro({}, options)
              : '';
  const contribution = result.state === 'unknown' ? catalogueEntries.publication({ locale, isbn: result.isbn }) : null;
  const retry = () => void lookup(query, 'link');
  const results = result.state !== 'idle' && (
    <section data-slot="book-isbn-intake" className="space-y-2" aria-busy={result.state === 'pending'}>
      <h2 className="text-sm font-medium text-muted-foreground wrap-anywhere">
        ISBN
        {result.state !== 'invalid' && (
          <>
            {' '}
            <bdi dir="ltr">{query}</bdi>
          </>
        )}
      </h2>
      <p
        ref={statusElement}
        id={statusId}
        role="status"
        tabIndex={-1}
        className={
          result.state === 'candidates' && !partial ? 'sr-only focus:not-sr-only' : 'text-sm text-muted-foreground'
        }
      >
        {status}
      </p>
      {(partial || result.state === 'unavailable') && (
        <Button variant="outline" className="ui-control" onClick={retry}>
          {m.sources_retry({}, options)}
        </Button>
      )}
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
        <ul ref={candidates} aria-labelledby={statusId} className="grid items-start gap-x-6 lg:grid-cols-2">
          {result.editions.map((edition, index) => {
            const { isbn } = result;
            const label = edition.label || m.subject_value_unlabelled({}, options);
            const copiesHref = `/${locale}/library/copies?subjectId=${encodeURIComponent(edition.id)}`;
            const entry = result.editions.length > 1 ? m.gapnewcomer_entry({ number: index + 1 }, options) : '';
            const title = (
              <a
                className="underline underline-offset-4 wrap-anywhere"
                href={subjectHref(edition, locale).href}
                aria-label={entry ? `${label} · ${entry}` : undefined}
                data-isbn-action="edition"
                onClick={(event) => remember(event, { isbn, action: 'edition', editionId: edition.id })}
              >
                <bdi>{label}</bdi>
              </a>
            );
            const copy = (
              <a
                className="ui-touch-target inline-flex items-center text-sm underline underline-offset-4"
                href={guest ? websiteSignInHref(copiesHref) : copiesHref}
                data-isbn-action="copy"
                onClick={(event) => remember(event, { isbn, action: 'copy', editionId: edition.id })}
                aria-label={[m.library_copy_add({}, options), label, entry].filter(Boolean).join(' · ')}
              >
                {m.library_copy_add({}, options)}
              </a>
            );
            return entry ? (
              <IsbnEditionRow
                key={edition.id}
                visit={{ locale, isbn, title, copy }}
                edition={edition}
                number={index + 1}
                retry={retry}
              />
            ) : (
              <li
                key={edition.id}
                data-isbn-edition={edition.id}
                className="flex flex-wrap items-center justify-between gap-x-4 lg:col-span-2"
              >
                <div className="min-w-0 font-semibold">
                  {title}
                  {(edition.format || edition.language) && (
                    <p className="text-sm font-normal text-muted-foreground">
                      {[edition.format, edition.language].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                {copy}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
  return { query, edit, submit, results };
}
