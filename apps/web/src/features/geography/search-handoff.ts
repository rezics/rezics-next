import { parseSearch, stringifySearch } from '../../router-search';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from '../../search/search-input/intake';
import { discoverySearchParams, searchUrlIntake, type SearchLoaderDeps } from '../../search/search-params';
import { geoAddress, geoSearch, type GeoSearch } from './model';

function portable(state: SearchLoaderDeps): string | undefined {
  if (
    !state.geo ||
    state.invalidInput ||
    state.ratingPopulation ||
    state.sort === 'rating' ||
    state.resourceScope?.kind === 'realm'
  )
    return;
  // The source continuation belongs to Search's viewer and presentation.
  const query = discoverySearchParams({ ...state, cursor: undefined }).toString();
  return query.length <= SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT ? query : undefined;
}

export function geoSearchVisitHref(state: SearchLoaderDeps, locale: string): string | undefined {
  const searchVisit = portable(state);
  return searchVisit ? geoAddress({ searchVisit }, locale) : undefined;
}

export function readGeoSearchVisit(value: unknown): SearchLoaderDeps | undefined {
  if (typeof value !== 'string' || !value || value.length > SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT) return;
  const intake = searchUrlIntake(parseSearch(value), value);
  if (intake.kind !== 'ready' || portable(intake.request) !== value) return;
  return intake.request;
}

/** Search owns its URL fields. Geography contributes camera, selection and an independent continuation. */
export function geoSearchVisitFromAddress(raw: Record<string, unknown>): GeoSearch | undefined {
  const { searchVisit, lon, lat, z, selected, mapCursor, ...searchFields } = raw;
  if (
    searchVisit !== '1' ||
    ['area', 'bounds', 'cursor', 'layer', 'subject', 'zone'].some((key) => Object.hasOwn(searchFields, key))
  )
    return;
  const query = stringifySearch(searchFields);
  const intake = searchUrlIntake(searchFields, query);
  if (intake.kind !== 'ready') return;
  const canonical = portable(intake.request);
  if (!canonical) return;
  const view = geoSearch({ searchVisit: canonical, lon, lat, z, selected, cursor: mapCursor });
  return mapCursor === undefined || view.cursor ? view : undefined;
}
