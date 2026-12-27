import { normalizeBookIsbn } from '../../books/catalogue/isbn-intake';
import type { Locale } from '../../paraglide/runtime.js';
import { SourceValue } from './source-value';
import type { SourcesPageData, SourcesResult } from './subject-sources';
import { loadSubjectSources } from './subject-sources-actions';

const properties = new Set([
  'schema:exampleOfWork',
  'schema:datePublished',
  'schema:publisher',
  'schema:inLanguage',
  'wdt:P437',
  'schema:numberOfPages',
  'schema:gtin',
]);

export function currentIsbnEdition(reading: SourcesResult | undefined, editionId: string, isbn: string) {
  const page =
    reading?.kind === 'ready' &&
    reading.page.id === editionId &&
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
  return page;
}

export async function readIsbnEditionFacts(id: string, isbn: string, locale: Locale, signal: AbortSignal) {
  return currentIsbnEdition(await loadSubjectSources({ data: { id, locale }, signal }), id, isbn);
}

type FactsProps = { page: SourcesPageData; locale: Locale };

/** Keep the binding and date comparable even when the catalogue labels coincide. */
export function IsbnEditionDistinction({ page, locale }: FactsProps) {
  return (
    <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
      {page.fields
        .filter((field) => field.property === 'wdt:P437' || field.property === 'schema:datePublished')
        .flatMap((field) =>
          field.facts.map(({ snak }, index) => (
            <span key={field.property + index}>
              <SourceValue
                snak={snak}
                related={page.related}
                locale={locale}
                link={({ children }) => <>{children}</>}
              />
            </span>
          )),
        )}
    </span>
  );
}

export function IsbnEditionFacts({ page, locale, printingOnly }: FactsProps & { printingOnly?: boolean }) {
  return (
    <dl className="space-y-1 empty:hidden">
      {page.fields
        .filter(
          (field) => properties.has(field.property) && (!printingOnly || field.property !== 'schema:exampleOfWork'),
        )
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
  );
}
