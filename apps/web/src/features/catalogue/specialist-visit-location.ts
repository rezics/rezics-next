import { keepSearch } from '../../subject/subject-href';
import { specialistVisitHash } from './correction-field-address';

/** Local task focus stays in the browser. Forward the full visit to the canonical editor read. */
export function specialistVisitAddress(
  params: { id: string; slug: string },
  locale: string,
  location: { searchStr: string; hash: string },
) {
  return { ...params, locale, search: keepSearch('', location.searchStr, specialistVisitHash(location.hash)) };
}
