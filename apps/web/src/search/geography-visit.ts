import type { SearchLoaderDeps } from './search-params';
import { realmSearchRequest } from './search-request';

/** Replay the committed geographic criteria with Geography's own continuation. */
export function geographyVisitRequest(visit: SearchLoaderDeps, cursor: string | undefined, languages: string[]) {
  if (!visit.geo) return;
  return { ...realmSearchRequest({ ...visit, cursor }, languages), geo: visit.geo };
}
