import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/load-subject';
import { BOOK_ISBN_INPUT_LIMIT, lookUpBookIsbn, type BookIsbnLookup, type ReadBookIsbn } from './isbn-intake';

export function BookIsbnIntake({ locale, read }: { locale: Locale; read: ReadBookIsbn }) {
  const inputId = useId();
  const statusId = useId();
  const [input, setInput] = useState('');
  const [result, setResult] = useState<BookIsbnLookup | { state: 'idle' | 'pending' }>({ state: 'idle' });
  const active = useRef<AbortController | null>(null);
  const options = { locale };

  useEffect(
    () => () => {
      active.current?.abort();
    },
    [locale, read],
  );

  async function submit() {
    active.current?.abort();
    const operation = new AbortController();
    active.current = operation;
    setResult({ state: 'pending' });
    const next = await lookUpBookIsbn(input, read, locale, operation.signal).catch(() => undefined);
    if (!next || operation.signal.aborted || active.current !== operation) return;
    active.current = null;
    if (next.state === 'unique') {
      window.location.assign(subjectHref(next.edition, locale).href);
      return;
    }
    setResult(next);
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
            : result.state === 'ambiguous'
              ? m.release_search_intro({}, options)
              : '';

  return (
    <div data-slot="book-isbn-intake" className="space-y-2">
      <form
        className="flex flex-wrap items-end gap-3"
        aria-busy={result.state === 'pending'}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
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
              setInput(event.currentTarget.value);
              setResult({ state: 'idle' });
            }}
          />
        </Field>
        <Button type="submit" variant="outline" disabled={result.state === 'pending'}>
          {m.nav_search({}, options)}
        </Button>
      </form>
      <p id={statusId} role="status" className="text-sm">
        {status}
      </p>
      {result.state === 'ambiguous' && (
        <ul aria-labelledby={statusId} className="divide-y">
          {result.editions.map((edition) => {
            const label = edition.label || m.subject_value_unlabelled({}, options);
            const copiesHref = `/${locale}/library/copies?subjectId=${encodeURIComponent(edition.id)}`;
            return (
              <li key={edition.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0">
                  <a className="underline underline-offset-4" href={subjectHref(edition, locale).href}>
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
