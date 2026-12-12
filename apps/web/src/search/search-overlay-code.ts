import { parseSearch } from '../router-search';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT, searchUrlIntake } from './search-input/intake';
import { searchOverlayAt } from './search-overlay-address';

export const loadSearchResultsView = () => import('./search').then(({ SearchPage }) => ({ default: SearchPage }));
export const loadSearchOverlay = () =>
  import('./search-overlay').then(({ SearchOverlay }) => ({ default: SearchOverlay }));

/** Only the code for a submitted visit can start together. The mounted overlay
 * still admits the actual address and session before starting any read. */
export function prepareSubmittedSearch(href: string, overlay = loadSearchOverlay, results = loadSearchResultsView) {
  if (href.length > SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT) return;
  const address = searchOverlayAt(href);
  if (!address) return;
  const intake = searchUrlIntake(parseSearch(address.search), address.search, href);
  if (intake.kind !== 'ready') return;
  // Leave error recovery to each mounted lazy boundary. A cancelled visit must
  // neither retain a rejected promise nor raise an unhandled rejection.
  void Promise.allSettled([overlay(), results()]);
}
