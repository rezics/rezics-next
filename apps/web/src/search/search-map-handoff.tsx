import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useGeoAdmission } from '../features/geography/admission';
import { geoSearchVisitHref } from '../features/geography/search-handoff';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import type { SearchLoaderDeps } from './search-params';
import { searchSessionOwner } from './search-session-owner';

/** The destination opens the committed Search criteria through its own current admission. */
export function SearchMapHandoff({
  state,
  locale,
  reader,
  isCurrent,
  onNavigate,
}: {
  state: SearchLoaderDeps;
  locale: string;
  reader: string | null;
  isCurrent(): boolean;
  onNavigate?: ((href: string) => void) | undefined;
}) {
  const admission = useGeoAdmission();
  if (admission.state !== 'ready' || reader !== searchSessionOwner({ state: 'signed-in', subject: admission.subject }))
    return null;
  const href = geoSearchVisitHref(state, locale);
  if (!href) return null;
  return (
    <a
      href={href}
      className={buttonVariants({ variant: 'outline', className: 'ui-touch-target h-auto min-h-9 whitespace-normal' })}
      onClick={(event) => {
        if (!isCurrent() || !admission.isCurrent()) {
          event.preventDefault();
          return;
        }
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
      {m.search_open_geo_results({}, { locale: locales.find((value) => value === locale) ?? 'en' })}
    </a>
  );
}
