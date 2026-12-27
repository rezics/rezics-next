import { pickText } from '@rezics/composition';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import type { ConditionMetadata } from './contracts/condition-metadata';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from './search-input/intake';
import { bookZeroResultsHref } from './book-zero-results';
import type { SearchLoaderDeps } from './search-params';

const hints = {
  'schema:Book': m.books_catalogue_work_hint,
  'schema:BookSeries': m.books_catalogue_series_hint,
  'bf:Instance': m.books_catalogue_edition_hint,
};

/** The parent admits one public catalogue Type leaf. Use only the committed text and languages. */
export function BookCatalogueNavigation({
  state,
  selection,
  metadata,
  locale,
  hrefFor,
}: {
  state: SearchLoaderDeps;
  selection: readonly string[];
  metadata: ConditionMetadata;
  locale: string;
  hrefFor: (state: SearchLoaderDeps) => string;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const first = { ...state, cursor: undefined };
  const alternatives = BOOK_CATALOGUE_TYPES.flatMap((type) => {
    const definition = metadata.types[type];
    if (!definition || (selection.length === 1 && selection.includes(type))) return [];
    const label = pickText(definition.labels ?? {}, locale);
    const href = hrefFor({ ...first, type, facets: {}, condition: undefined, filter: undefined });
    if (!label.text || href.length > SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT) return [];
    return [{ type, href, label }];
  });
  const family = BOOK_CATALOGUE_TYPES.every((type) => metadata.types[type]) && bookZeroResultsHref(first, hrefFor);
  if (!alternatives.length && !family) return null;
  const change = m.rw_catalogue_change({}, options);
  const link = 'ui-touch-target flex min-h-11 min-w-0 flex-col justify-center rounded-md px-2 py-1 hover:bg-muted';
  const title = 'font-medium text-destination underline decoration-destination/50 underline-offset-4';
  return (
    <NativeDisclosure
      label={change}
      className="open:basis-full"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}
    >
      <nav aria-label={change} className="grid gap-1 sm:grid-cols-3">
        {alternatives.map(({ type, href, label }) => (
          <a key={type} href={href} className={link}>
            <span className={title} lang={label.lang ?? undefined}>
              {label.text}
            </span>
            <span className="text-muted-foreground">{hints[type]({}, options)}</span>
          </a>
        ))}
        {family && (
          <a href={family} className={link}>
            <span className={title}>{m.search_empty_book_family({}, options)}</span>
          </a>
        )}
      </nav>
    </NativeDisclosure>
  );
}
