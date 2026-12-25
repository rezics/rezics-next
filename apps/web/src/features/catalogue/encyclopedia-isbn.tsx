import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { normalizeBookIsbn, type IsbnEdition, type ReadBookIsbn } from '../../books/catalogue/isbn-intake';
import { readBookIsbn } from '../../books/catalogue/server';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { websiteSignInHref } from '../../session/return-target';
import { subjectHref } from '../../subject/subject-href';
import { catalogueEntries } from './catalogue-entry';
import { taskLink } from './encyclopedia-tasks';
import { SourceValue } from './source-value';
import type { SourcesResult } from './subject-sources';
import { loadSubjectSources, readCurrentSubjectSources } from './subject-sources-actions';

type Visit = {
  isbn: string;
  locale: Locale;
  reader: string | null;
  guest: boolean;
  csrf: string;
  current(): boolean;
};
const open = { target: '_blank', rel: 'noopener noreferrer', className: taskLink };
const properties = new Set([
  'schema:exampleOfWork',
  'schema:datePublished',
  'schema:publisher',
  'schema:inLanguage',
  'wdt:P437',
  'schema:numberOfPages',
  'schema:gtin',
]);

type BookChoice = {
  locale: Locale;
  isbn: string;
  title: ReactNode;
  copy: ReactNode;
};

/** Books compares the same public facts, with its own reading and copy destinations. */
export function IsbnEditionRow({
  edition,
  number,
  visit,
  retry,
}: {
  edition: IsbnEdition;
  number: number;
  visit: Visit | BookChoice;
  retry: () => void;
}) {
  const { locale, isbn } = visit;
  const choice = 'copy' in visit ? visit : undefined;
  const editor = 'reader' in visit ? visit : undefined;
  const current = editor?.current;
  const reader = editor?.reader;
  const csrf = editor?.csrf ?? '';
  const o = { locale };
  const id = useId();
  const [show, setShow] = useState(false);
  const [reading, setReading] = useState<SourcesResult>();
  useEffect(() => {
    if (!show || current?.() === false) return;
    const operation = new AbortController();
    const reading = reader
      ? readCurrentSubjectSources({
          data: { id: edition.id, locale, expectedReader: reader },
          headers: { 'X-CSRF-Token': csrf },
          signal: operation.signal,
        })
      : loadSubjectSources({ data: { id: edition.id, locale }, signal: operation.signal });
    void reading
      .catch((): SourcesResult => ({ kind: 'unavailable' }))
      .then((result) => {
        if (!operation.signal.aborted && current?.() !== false) setReading(result);
      });
    return () => operation.abort();
  }, [show, edition.id, locale, reader, csrf, current]);
  const page =
    reading?.kind === 'ready' &&
    reading.page.id === edition.id &&
    reading.page.context?.population.kind === 'global' &&
    reading.page.fields.some(
      (field) =>
        field.property === 'schema:isbn' &&
        field.facts.some(
          ({ snak }) =>
            snak.value.type === 'value' &&
            typeof snak.value.content === 'string' &&
            normalizeBookIsbn(snak.value.content) === isbn,
        ),
    )
      ? reading.page
      : null;
  const viewer = page?.viewer;
  const guest = editor?.guest;
  const failed = reading && !page;
  const allowed =
    viewer?.state === 'signed-in' &&
    viewer.actions.state === 'available' &&
    viewer.actions.actions.some(
      (item) => item.action === 'statement:propose' && item.operations.includes('subject.propose'),
    );
  const title = page?.title.text || edition.label || m.subject_value_unlabelled({}, o);
  const label = m.gapnewcomer_entry({ number }, o);
  const tab = (
    <span className="sr-only">
      {' '}
      {label} · {m.catalogue_context_new_tab({}, o)}
    </span>
  );
  const edit = page && page.href + '/edit';
  return (
    <li data-isbn-edition={edition.id} className="min-w-0 space-y-2 border-t py-3 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center gap-x-3">
        <span className="text-muted-foreground">{label}</span>
        {!failed && (
          <h3 className="me-auto text-base font-semibold">
            {choice?.title ?? (
              <a {...open} href={page?.href ?? subjectHref(edition, locale).href}>
                <bdi>{title}</bdi>
                {tab}
              </a>
            )}
          </h3>
        )}
        <Button
          className="ui-control-sm"
          variant="outline"
          size="sm"
          type="button"
          aria-expanded={failed ? undefined : show}
          aria-controls={id}
          onClick={() => {
            if (failed) return retry();
            setShow(!show);
            setReading(undefined);
          }}
        >
          {failed ? m.sources_retry({}, o) : m.changes_current({}, o)}
          <span className="sr-only"> {label}</span>
        </Button>
      </div>
      <div id={id} className="space-y-2" hidden={!show}>
        {show &&
          (!reading ? (
            <p role="status">{m.library_copy_lookup_loading({}, o)}</p>
          ) : !page ? (
            <p role="status">{reading.kind === 'ready' ? m.changes_conflict({}, o) : m.sources_unavailable({}, o)}</p>
          ) : (
            <>
              <dl className="space-y-1 empty:hidden">
                {page.fields
                  .filter((field) => properties.has(field.property))
                  .map((field) => (
                    <div key={field.property} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3">
                      <dt className="text-muted-foreground" lang={field.label.lang}>
                        {field.label.text}
                      </dt>
                      <dd>
                        {field.facts.map((fact, index) => (
                          <div key={fact.statement ?? index}>
                            <SourceValue snak={fact.snak} related={page.related} locale={locale} />
                          </div>
                        ))}
                      </dd>
                    </div>
                  ))}
              </dl>
              {editor && (
                <div className="flex flex-wrap items-center gap-x-4">
                  <a {...open} href={page.sourcesHref}>
                    {m.wikientry_sources({}, o)}
                    {tab}
                  </a>
                  {!guest && !allowed && (
                    <span className="text-muted-foreground">
                      {viewer?.actions.state === 'available'
                        ? m.sources_correction_denied({}, o)
                        : m.sources_actions_unavailable({}, o)}
                    </span>
                  )}
                  {edit && (guest || allowed) && (
                    <a {...open} href={guest ? websiteSignInHref(edit) : edit}>
                      {m.correction_title({}, o)}
                      {tab}
                    </a>
                  )}
                </div>
              )}
            </>
          ))}
      </div>
      {!failed && choice?.copy}
    </li>
  );
}

export function IsbnComparison(visit: Visit) {
  const { isbn, locale, current } = visit;
  const o = { locale };
  const [result, setResult] = useState<Awaited<ReturnType<ReadBookIsbn>>>();
  const [attempt, retry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!current()) return;
    heading.current?.focus();
    if (!isbn) return;
    const operation = new AbortController();
    void readBookIsbn(isbn, locale, operation.signal)
      .catch(() => ({ state: 'unavailable' as const }))
      .then((next) => {
        if (!operation.signal.aborted && current()) setResult(next);
      });
    return () => operation.abort();
  }, [isbn, locale, current, attempt]);
  function reload() {
    setResult(undefined);
    retry((n) => n + 1);
  }
  const publication =
    result?.state === 'ready' && result.complete && !result.editions.length
      ? catalogueEntries.publication({ locale, isbn })
      : null;
  return (
    <section className="space-y-2">
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold focus-visible:outline-ring">
        ISBN <bdi dir="ltr">{isbn}</bdi>
      </h2>
      <p role="status" className="text-sm text-muted-foreground">
        {!isbn
          ? m.wikidesk_isbn_hint({}, o)
          : !result
            ? m.library_copy_lookup_loading({}, o)
            : result.state === 'unavailable'
              ? m.library_copy_lookup_unavailable({}, o)
              : !result.complete
                ? m.wikidesk_isbn_partial({}, o)
                : !result.editions.length
                  ? m.search_no_results({}, o)
                  : m.release_search_intro({}, o)}
      </p>
      {result?.state === 'ready' && result.editions.length > 0 && (
        <ol className="grid items-start gap-x-6 lg:grid-cols-2">
          {result.editions.map((edition, index) => (
            <IsbnEditionRow key={edition.id} edition={edition} number={index + 1} visit={visit} retry={reload} />
          ))}
        </ol>
      )}
      {result && (result.state !== 'ready' || !result.complete) && (
        <Button type="button" className="ui-control" variant="outline" onClick={reload}>
          {m.sources_retry({}, o)}
        </Button>
      )}
      {publication && (
        <a {...open} href={publication.href}>
          {publication.label}
          <span className="sr-only"> {m.catalogue_context_new_tab({}, o)}</span>
        </a>
      )}
    </section>
  );
}
