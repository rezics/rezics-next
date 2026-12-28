import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useSearchMapLink } from '../features/geography/search-entry';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import type { SearchLoaderDeps } from './search-params';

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
  const link = useSearchMapLink(state, locale, reader);
  if (!link) return null;
  return (
    <a
      href={link.href}
      className={buttonVariants({ variant: 'outline', className: 'ui-touch-target h-auto min-h-9 whitespace-normal' })}
      onClick={(event) => {
        if (!isCurrent() || !link.isCurrent()) {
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
        onNavigate(link.href);
      }}
    >
      {m.search_open_geo_results({}, { locale: locales.find((value) => value === locale) ?? 'en' })}
    </a>
  );
}
