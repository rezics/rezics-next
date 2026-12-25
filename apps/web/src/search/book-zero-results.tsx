import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { normalizeBookIsbn } from '../books/catalogue/isbn-intake';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from './search-input/intake';
import { hasResultSearchIntent } from './search-intent';
import { bookCatalogueSelection } from './search-request';
import type { SearchLoaderDeps } from './search-params';

const bookTypes = new Set<string>(BOOK_CATALOGUE_TYPES);

// A separate public Edition lookup can take a whole ISBN, never a scoped query or a refinement.
export function bookIsbnLookupHref(state: SearchLoaderDeps, locale: string) {
  if (state.invalidInput || state.syntax || state.resourceScope || state.ratingPopulation || state.cursor !== undefined)
    return;
  const isbn = normalizeBookIsbn(state.query);
  if (!isbn) return;
  if (!bookCatalogueSelection(state) && hasResultSearchIntent({ ...state, query: '', languages: undefined })) return;
  return `/${locale}/books?isbn=${isbn}`;
}

/** Replace the exact Type selector with the released Book family, keeping every other selector. */
export function bookZeroResultsHref(state: SearchLoaderDeps, hrefForState: (state: SearchLoaderDeps) => string) {
  if (!state.query.trim() || state.cursor !== undefined) return;
  // An existing refined query keeps its other clauses. A portable Type-only link can also
  // broaden, replacing its one selector rather than intersecting it with the family.
  const selection = bookCatalogueSelection(state);
  if (selection?.length === bookTypes.size) return;
  if (!selection && (!state.type || !bookTypes.has(state.type) || state.facets.type?.length)) return;
  const href = hrefForState({
    ...state,
    type: undefined,
    ...(selection ? { condition: undefined, filter: undefined } : {}),
    facets: { ...state.facets, type: [...BOOK_CATALOGUE_TYPES] },
  });
  return href.length <= SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT ? href : undefined;
}

export function BookZeroResults({
  href,
  locale,
  onNavigate,
}: {
  href: string;
  locale: string;
  onNavigate?: ((href: string) => void) | undefined;
}) {
  return (
    <a
      className={cn(
        buttonVariants({ variant: 'outline' }),
        'ui-touch-target h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere',
      )}
      href={href}
      onClick={(event) => {
        if (
          !onNavigate ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onNavigate(href);
      }}
    >
      {m.search_empty_book_family({}, { locale: locales.find((value) => value === locale) ?? 'en' })}
    </a>
  );
}
