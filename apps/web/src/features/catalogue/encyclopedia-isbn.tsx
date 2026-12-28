import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import type { ReadBookIsbn } from '../../books/catalogue/isbn-intake';
import { readBookIsbn } from '../../books/catalogue/server';
import { m } from '../../paraglide/messages.js';
import { catalogueEntries } from './catalogue-entry';
import { taskLink } from './encyclopedia-tasks';
import { IsbnEditionRow, type IsbnComparisonVisit } from './isbn-edition-row';

export function IsbnComparison(visit: IsbnComparisonVisit) {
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
        <a className={taskLink} href={publication.href} target="_blank" rel="noopener noreferrer">
          {publication.label}
          <span className="sr-only"> {m.catalogue_context_new_tab({}, o)}</span>
        </a>
      )}
    </section>
  );
}
