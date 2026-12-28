import { notFound } from '@tanstack/react-router';
import { geoSearch, type GeoSearch } from './model';
import { geoSearchVisitFromAddress } from './search-handoff';

// Route validators are eager. Keep the private loaders and map components in their own chunks.
export { spatialAnnotationSearch } from '../../geo/spatial-model';
export { geoReviewSearch, type GeoReviewSearch } from './review-model';

export function geographySearch(raw: Record<string, unknown>): GeoSearch {
  if (raw.searchVisit !== undefined) {
    const visit = geoSearchVisitFromAddress(raw);
    if (!visit) throw notFound();
    return visit;
  }
  if (raw.mapCursor !== undefined) throw notFound();
  const search = geoSearch(raw);
  for (const key of ['subject', 'area', 'zone'] as const) {
    if (raw[key] !== undefined && !search[key]) throw notFound();
  }
  return search;
}
