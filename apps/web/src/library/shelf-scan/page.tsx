import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftIcon, ArrowRightIcon, ScanBarcodeIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import {
  BOOK_ISBN_INPUT_LIMIT,
  catalogueIsbn,
  lookUpBookIsbn,
  type BookIsbnLookup,
} from '../../books/catalogue/isbn-intake';
import { readBookIsbn } from '../../books/catalogue/server';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { PageHeading } from '../../shell/page-heading';
import type { CopiesOrigin, CopyForm } from '../copies-page';
import { Edition, type Receipt } from './edition';

type Visit = { isbn: string; result?: BookIsbnLookup; selected?: string };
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
  const locale = getLocale();
  const result = visit?.result;
  const invalid = result?.state === 'invalid';
  useLayoutEffect(() => {
    field.current?.focus();
  }, []);
  useEffect(() => {
    if (!visit || visit.result || !isCurrent('copy.list')) return;
    const controller = new AbortController();
    void lookUpBookIsbn(visit.isbn, readBookIsbn, locale, controller.signal)
      .then((answer) => {
        if (!controller.signal.aborted && isCurrent('copy.list')) setVisit({ ...visit, result: answer });
      })
      .catch(() => {
        if (!controller.signal.aborted && isCurrent('copy.list'))
          setVisit({ ...visit, result: { state: 'unavailable' } });
      });
    return () => controller.abort();
  }, [visit, isCurrent, locale]);
  function check(value: string) {
    if (!isCurrent('copy.list')) return;
    const isbn = value.length <= BOOK_ISBN_INPUT_LIMIT && catalogueIsbn(value);
    setText(isbn || value);
    setVisit(isbn ? { isbn } : { isbn: '', result: { state: 'invalid' } });
    field.current?.focus();
    requestAnimationFrame(() => field.current?.select());
  }
  function next(receipt?: Receipt) {
    if (!isCurrent('copy.list')) return;
    if (receipt) saved.current = true;
    if (visit?.isbn)
      setRecent((previous) => [{ isbn: visit.isbn, ...(receipt ? { receipt } : {}) }, ...previous].slice(0, 12));
    setText('');
    setVisit(undefined);
    field.current?.focus();
    field.current?.scrollIntoView({ block: 'center' });
  }
  const choices = result?.state === 'ambiguous' ? result.editions : [];
  const edition = result?.state === 'unique' ? result.edition : choices.find((item) => item.id === visit?.selected);
  const incomplete = result?.state === 'ambiguous' && !result.complete;
  const failed = result?.state === 'unavailable' || incomplete;
  const latest = recent[0]?.receipt;
  return (
    <div className="max-w-4xl space-y-5 wrap-anywhere">
      <Button
        variant="link"
        size="sm"
        className="ui-control-sm px-0"
        onClick={() => isCurrent('copy.list') && onDone(saved.current)}
      >
        <ArrowLeftIcon aria-hidden="true" />
        {m.library_copy_heading()}
      </Button>
      <PageHeading>{m.library_scan_check()}</PageHeading>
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
            onChange={(event) => {
              setText(event.target.value);
              setVisit(undefined);
            }}
          />
          <Button className="ui-control" type="submit" disabled={!text.trim()}>
            <ScanBarcodeIcon aria-hidden="true" />
            {m.library_scan_lookup()}
          </Button>
        </div>
        {invalid && (
          <p id={id + '-error'} role="alert" className="text-sm text-destructive">
            {m.cite_intake_isbn()}
          </p>
        )}
      </form>
      {visit && !invalid ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 border-t pt-2">
            <span role="status" className="text-sm font-medium">
              {!result
                ? m.library_copy_lookup_loading()
                : failed
                  ? m.subject_compare_incomplete()
                  : result.state === 'unknown'
                    ? m.cite_intake_none()
                    : choices.length
                      ? m.library_scan_choose()
                      : m.content_edition_heading()}
            </span>
            <Button variant="outline" className="ui-control" onClick={() => next()}>
              {m.library_scan_next()} <ArrowRightIcon aria-hidden="true" />
            </Button>
          </div>
          {failed && (
            <Button variant="outline" className="ui-control" onClick={() => check(visit.isbn)}>
              {m.subject_view_retry()}
            </Button>
          )}
          {!failed && choices.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {choices.map((item, i) => (
                <li key={item.id} className="flex min-w-0 items-center gap-2">
                  <Button
                    variant={item.id === visit.selected ? 'secondary' : 'outline'}
                    className="ui-control h-auto min-w-0 grow justify-start whitespace-normal py-2 text-start"
                    aria-pressed={item.id === visit.selected}
                    onClick={() => isCurrent('copy.list') && setVisit({ ...visit, selected: item.id })}
                  >
                    <span className="text-muted-foreground">{i + 1}</span>
                    <bdi>{item.label || m.subject_value_unlabelled()}</bdi>
                  </Button>
                  <ResourceIdentifier
                    value={item.id}
                    peers={choices.map((item) => item.id)}
                    label={m.content_edition_heading()}
                  />
                </li>
              ))}
            </ul>
          )}
          {!failed && edition && (
            <Edition
              key={edition.id}
              isbn={visit.isbn}
              edition={edition}
              origin={origin}
              Editor={Editor}
              onSaved={next}
              retry={() => check(visit.isbn)}
            />
          )}
        </div>
      ) : null}
      <div role="status" className="empty:hidden">
        {!text && latest && (
          <p>
            {m.library_copy_exact_saved()} {latest.title || m.library_scan_changed()}{' '}
            <ResourceIdentifier value={latest.id} label={m.library_loans_copy_id()} />
          </p>
        )}
      </div>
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
                    <ResourceIdentifier value={receipt.id} label={m.library_loans_copy_id()} />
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
