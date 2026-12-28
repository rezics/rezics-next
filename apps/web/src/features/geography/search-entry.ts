import type { SearchLoaderDeps } from '../../search/search-params';
import { searchSessionOwner } from '../../search/search-session-owner';
import { useGeoAdmission } from './admission';
import { geoSearchVisitHref } from './search-handoff';

/** Offer a destination only to the reader who owns the committed Search page. */
export function useSearchMapLink(state: SearchLoaderDeps, locale: string, reader: string | null) {
  const admission = useGeoAdmission();
  if (admission.state !== 'ready' || reader !== searchSessionOwner({ state: 'signed-in', subject: admission.subject }))
    return;
  const href = geoSearchVisitHref(state, locale);
  if (href) return { href, isCurrent: admission.isCurrent };
}
