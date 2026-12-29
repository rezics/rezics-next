import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { catalogueIsbn } from '../books/catalogue/isbn-intake';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { bookCharacters } from '../subject/book-count-properties';
import { bookConditions, bookCriteriaType, isBookCountRange } from './book-criteria-model';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from './search-input/intake';
import { usesQueryTextOperators } from './query-text-operators';
import { hasResultSearchIntent } from './search-intent';
import { bookCatalogueSelection } from './search-request';
import type { SearchLoaderDeps } from './search-params';

const bookTypes = new Set<string>(BOOK_CATALOGUE_TYPES);

// The header enables operator parsing by default, including for ordinary titles and hyphenated ISBNs.
function simpleFirstQuery(state: SearchLoaderDeps) {
  return (
    !state.invalidInput &&
    !(state.syntax && usesQueryTextOperators(state.query)) &&
    !state.resourceScope &&
    !state.ratingPopulation &&
    state.cursor === undefined
  );
}

/** Offer a separate exact lookup beside a plain Book or unscoped title, including successful searches. */
export function originalOpeningTitle(state: SearchLoaderDeps) {
  const title = state.query.trim();
  if (!simpleFirstQuery(state) || !title || [...title].length > 256 || catalogueIsbn(title)) return;
  if (
    bookCatalogueSelection(state)?.includes('schema:Book') ||
    !hasResultSearchIntent({ ...state, query: '', languages: undefined })
  )
    return title;
}

// A separate public Edition lookup can take a whole ISBN, never a scoped query or a refinement.
export function bookIsbnLookupHref(state: SearchLoaderDeps, locale: string) {
  if (!simpleFirstQuery(state)) return;
  const isbn = catalogueIsbn(state.query);
  if (!isbn) return;
  if (!bookCatalogueSelection(state) && hasResultSearchIntent({ ...state, query: '', languages: undefined })) return;
  return `/${locale}/books?isbn=${isbn}`;
}

function familyHref(state: SearchLoaderDeps, hrefForState: (state: SearchLoaderDeps) => string) {
  const href = hrefForState({
    ...state,
    type: undefined,
    facets: { ...state.facets, type: [...BOOK_CATALOGUE_TYPES] },
  });
  return href.length <= SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT ? href : undefined;
}

/** Offer an explicit catalogue search for an ordinary first query. Never widen a restricted request. */
export function bookClosedSearchHref(state: SearchLoaderDeps, hrefForState: (state: SearchLoaderDeps) => string) {
  if (
    !state.query.trim() ||
    !simpleFirstQuery(state) ||
    hasResultSearchIntent({ ...state, query: '', languages: undefined })
  )
    return;
  return familyHref(state, hrefForState);
}

/** Replace the exact Type selector with the released Book family, keeping every other selector. */
export function bookZeroResultsHref(state: SearchLoaderDeps, hrefForState: (state: SearchLoaderDeps) => string) {
  if (!state.query.trim() || state.cursor !== undefined) return;
  // An existing refined query keeps its other clauses. A portable Type-only link can also
  // broaden, replacing its one selector rather than intersecting it with the family.
  const selection = bookCatalogueSelection(state);
  if (selection?.length === bookTypes.size) return;
  if (!selection && (!state.type || !bookTypes.has(state.type) || state.facets.type?.length)) return;
  return familyHref(selection ? { ...state, condition: undefined, filter: undefined } : state, hrefForState);
}

/** Remove only the editable character group. A later empty window is not an empty search. */
export function bookWithoutCharactersHref(state: SearchLoaderDeps, hrefForState: (state: SearchLoaderDeps) => string) {
  if (!simpleFirstQuery(state) || state.filter || bookCriteriaType(state) !== 'schema:Book') return;
  const choice = bookConditions(state.condition, { lengths: true });
  const { [bookCharacters]: range, ...ranges } = state.ranges ?? {};
  if (choice.advancedLength || (range && choice.bands)) return;
  const next = choice.bands
    ? { ...state, condition: choice.withBands([]) }
    : range && isBookCountRange(range)
      ? { ...state, ranges }
      : undefined;
  if (!next) return;
  const href = hrefForState(next);
  return href.length <= SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT ? href : undefined;
}

export function BookRecoveryAction({
  href,
  locale,
  onNavigate,
  removeCharacters,
}: {
  href: string;
  locale: string;
  onNavigate?: ((href: string) => void) | undefined;
  removeCharacters: boolean;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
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
      {removeCharacters ? m.search_book_remove_characters({}, options) : m.search_empty_book_family({}, options)}
    </a>
  );
}
