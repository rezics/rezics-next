import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftIcon, ArrowRightIcon, ExternalLinkIcon, SearchIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import {
  BOOK_ISBN_INPUT_LIMIT,
  catalogueIsbn,
  lookUpBookIsbn,
  type BookIsbnLookup,
} from '../../books/catalogue/isbn-intake';
import { readBookIsbn } from '../../books/catalogue/server';
import { catalogueEntries } from '../../features/catalogue/catalogue-entry';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { PageHeading } from '../../shell/page-heading';
import type { CopiesOrigin, CopyForm } from '../copies-page';
import { Editions, type Receipt } from './edition';
import { useIsbnCamera } from './camera';

type Visit = { isbn: string; result?: BookIsbnLookup; offset?: number };
type Recent = { isbn: string; receipt?: Receipt };

export default function ShelfScan({
  origin,
  Editor,
  onDone,
}: {
  origin: CopiesOrigin;
  Editor: typeof CopyForm;
  onDone(changed: boolean): void;
}) {
  const { isCurrent } = origin;
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [visit, setVisit] = useState<Visit>();
  const [recent, setRecent] = useState<Recent[]>([]);
  const saved = useRef(false);
  const camera = useIsbnCamera(
    () => isCurrent('copy.list'),
    (isbn) => {
      setText(isbn);
      setVisit(undefined);
    },
  );
  const locale = getLocale();
  const result = visit?.result;
  const invalid = result?.state === 'invalid';
  useLayoutEffect(() => {
    field.current?.focus();
  }, []);
  useLayoutEffect(() => {
    if (camera.captured) field.current?.focus();
  }, [camera.captured]);
  useEffect(() => {
    if (!visit || visit.result || !isCurrent('copy.list')) return;
    const controller = new AbortController();
    void lookUpBookIsbn(visit.isbn, readBookIsbn, locale, controller.signal)
      .then((answer) => {
        if (!controller.signal.aborted && isCurrent('copy.list'))
          setVisit((current) => (current === visit ? { ...visit, result: answer } : current));
      })
      .catch(() => {
        if (!controller.signal.aborted && isCurrent('copy.list'))
          setVisit((current) => (current === visit ? { ...visit, result: { state: 'unavailable' } } : current));
      });
    return () => controller.abort();
  }, [visit, isCurrent, locale]);
  function check(value: string) {
    if (!isCurrent('copy.list')) return;
    camera.stop();
    const isbn = value.length <= BOOK_ISBN_INPUT_LIMIT && catalogueIsbn(value);
    setText(isbn || value);
    setVisit(isbn ? { isbn } : { isbn: '', result: { state: 'invalid' } });
    field.current?.focus();
    requestAnimationFrame(() => {
      const input = field.current;
      if (input && document.activeElement === input && input.value === (isbn || value)) input.select();
    });
  }
  function next(receipt?: Receipt) {
    if (!isCurrent('copy.list')) return;
    camera.stop();
    if (receipt) saved.current = true;
    if (visit?.isbn)
      setRecent((previous) => [{ isbn: visit.isbn, ...(receipt ? { receipt } : {}) }, ...previous].slice(0, 12));
    setText('');
    setVisit(undefined);
    field.current?.focus();
    field.current?.scrollIntoView({ block: 'nearest' });
  }
  const choices = result?.state === 'ambiguous' ? result.editions : result?.state === 'unique' ? [result.edition] : [];
  const offset = visit?.offset ?? 0;
  const incomplete = result?.state === 'ambiguous' && !result.complete;
  const failed = result?.state === 'unavailable' || incomplete;
  const contribution =
    visit && result?.state === 'unknown' ? catalogueEntries.publication({ locale, isbn: visit.isbn }) : null;

  const recentEditions = recent.flatMap((item) => (item.receipt?.editionId ? [item.receipt.editionId] : []));
  const recentIds = recent.flatMap((item) => (item.receipt ? [item.receipt.id] : []));
  return (
    <div className="max-w-4xl space-y-3 wrap-anywhere sm:space-y-5">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-3 sm:block sm:space-y-5">
        <Button
          variant="link"
          size="sm"
          className="ui-control-sm px-0"
          onClick={() => isCurrent('copy.list') && onDone(saved.current)}
        >
          <ArrowLeftIcon aria-hidden="true" />
          {m.library_copy_heading()}
        </Button>
        <PageHeading className="text-2xl sm:text-4xl">{m.library_scan_check()}</PageHeading>
      </header>
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          check(text);
        }}
      >
        <label htmlFor={id} className="text-sm text-muted-foreground">
          {m.library_scan_input()}
        </label>
        <div className="flex gap-2">
          <Input
            id={id}
            ref={field}
            value={text}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 tabular-nums"
            dir="ltr"
            enterKeyHint="search"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? id + '-error' : undefined}
            onFocus={camera.stopIfActive}
            onPaste={(event) => {
              camera.stop();
              const pasted = event.clipboardData.getData('text/plain');
              if (pasted.length > BOOK_ISBN_INPUT_LIMIT || /[\r\n]/.test(pasted.trim())) {
                event.preventDefault();
                setText('');
                setVisit({ isbn: '', result: { state: 'invalid' } });
              }
            }}
            onChange={(event) => {
              camera.stop();
              setText(event.target.value);
              setVisit(undefined);
            }}
          />
          <Button className="ui-control" type="submit" disabled={!text.trim()}>
            <SearchIcon aria-hidden="true" />
            {m.library_scan_lookup()}
          </Button>
        </div>
        {invalid && (
          <p id={id + '-error'} role="alert" className="text-sm text-destructive">
            {m.cite_intake_isbn()}
          </p>
        )}
        {camera.control}
      </form>
      {visit && !invalid ? (
        <div className="space-y-3" onFocusCapture={camera.stopIfActive} onPointerDownCapture={camera.stopIfActive}>
          <div className="flex items-center justify-between gap-x-3 border-t pt-2">
            <span role="status" className="text-sm font-medium">
              {!result
                ? m.library_copy_lookup_loading()
                : failed
                  ? m.subject_compare_incomplete()
                  : result.state === 'unknown'
                    ? m.cite_intake_none()
                    : choices.length > 1
                      ? m.library_scan_choose()
                      : m.content_edition_heading()}
            </span>
            <Button variant="outline" className="ui-control" onClick={() => next()}>
              {m.library_scan_next()} <ArrowRightIcon aria-hidden="true" />
            </Button>
          </div>
          {contribution && (
            <div className="flex flex-wrap items-center gap-x-4 text-sm">
              <p className="text-pretty text-muted-foreground">{m.library_scan_missing_hint()}</p>
              <a
                href={contribution.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 max-w-full items-center gap-1 font-medium underline underline-offset-4"
              >
                {contribution.label}
                <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="sr-only">{m.books_catalogue_new_tab()}</span>
              </a>
            </div>
          )}
          {failed && (
            <Button variant="outline" className="ui-control" onClick={() => check(visit.isbn)}>
              {m.subject_view_retry()}
            </Button>
          )}
          {!failed && choices.length > 2 && (
            <div className="flex flex-wrap gap-2">
              <Button
                className="ui-control"
                variant="outline"
                disabled={!offset}
                onClick={() => isCurrent('copy.list') && setVisit({ ...visit, offset: offset - 2 })}
              >
                {m.library_continue_previous_window()}
              </Button>
              <Button
                className="ui-control"
                variant="outline"
                disabled={offset + 2 >= choices.length}
                onClick={() => isCurrent('copy.list') && setVisit({ ...visit, offset: offset + 2 })}
              >
                {m.library_next_page()}
              </Button>
            </div>
          )}
          {!failed && choices.length > 0 && (
            <Editions
              key={offset}
              isbn={visit.isbn}
              choices={choices}
              offset={offset}
              origin={origin}
              Editor={Editor}
              onSaved={next}
              retry={() => check(visit.isbn)}
            />
          )}
        </div>
      ) : null}
      <span className="sr-only" role="status">
        {!text && recent[0]?.receipt ? m.library_copy_exact_saved() : null}
      </span>
      {recent.length > 0 && (
        <section className="space-y-2 border-t pt-4 text-sm">
          <h2 className="font-semibold">{m.library_scan_recent()}</h2>
          <ul className="divide-y">
            {recent.map(({ isbn, receipt }, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1">
                <Button
                  size="sm"
                  variant="link"
                  className="ui-control-sm px-0 tabular-nums"
                  onClick={() => check(isbn)}
                >
                  {isbn}
                </Button>
                <span className="text-muted-foreground">
                  {receipt ? m.library_copy_exact_saved() : m.library_scan_skipped()}
                </span>
                {receipt && (
                  <>
                    <bdi>{receipt.title || m.library_scan_changed()}</bdi>
                    {receipt.editionId && (
                      <span>
                        {m.content_edition_heading()}{' '}
                        <ResourceIdentifier
                          value={receipt.editionId}
                          peers={recentEditions}
                          label={m.content_edition_heading()}
                        />
                      </span>
                    )}
                    <span>
                      {m.library_loans_copy_id()}{' '}
                      <ResourceIdentifier value={receipt.id} peers={recentIds} label={m.library_loans_copy_id()} />
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
