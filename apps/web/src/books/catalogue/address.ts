import {
  discoverySearchHref,
  discoverySearchParams,
  searchUrlIntake,
  type SearchLoaderDeps,
} from '../../search/search-params';
import type { BookCatalogueChoice, BookCatalogueType } from './model';

/** The directory may only browse a single released Type. A title starts a separate Search visit. */
function belongsToCatalogue(request: SearchLoaderDeps, choices: readonly BookCatalogueChoice[]) {
  return (
    !request.query &&
    !request.kinds?.length &&
    !request.resourceScope &&
    choices.some((choice) => choice.type === request.type && choice.state === 'ready')
  );
}

export function bookCatalogueRequest(search: Record<string, unknown>, choices: readonly BookCatalogueChoice[]) {
  if (search.view !== 'catalogue' || search.isbn !== undefined) return;
  const intake = searchUrlIntake({ ...search, type: search.type ?? 'schema:Book' });
  return intake.kind === 'ready' && belongsToCatalogue(intake.request, choices) ? intake.request : undefined;
}

function catalogueAddress(locale: string, request: SearchLoaderDeps) {
  return `/${locale}/books?view=catalogue&${discoverySearchParams(request)}`;
}

export function bookCatalogueHref(locale: string, request: SearchLoaderDeps, choices: readonly BookCatalogueChoice[]) {
  return belongsToCatalogue(request, choices)
    ? catalogueAddress(locale, request)
    : discoverySearchHref(locale, request);
}

/** Filters and continuation tokens belong to a Type. Keep only the requested label languages across Types. */
export function bookTypeHref(locale: string, type: BookCatalogueType, current?: SearchLoaderDeps) {
  return catalogueAddress(
    locale,
    current?.type === type
      ? current
      : {
          query: '',
          type,
          facets: {},
          cursor: undefined,
          sort: undefined,
          languages: current?.languages,
        },
  );
}
