import { useId, type MouseEvent, type SyntheticEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { searchOverlayHref } from '../search/search-overlay-address';
import type { RealmCatalogueEntry } from './realm-catalogue-entry';
import { realmCatalogueOverlayHost } from './realm-community/views';

const actionClass = 'h-auto min-h-11 max-w-full whitespace-normal sm:justify-start';

/** Entry only: Search owns results, supported populations, preparation, facets and ranking. */
export function RealmCatalogueNavigation({
  entry,
  headingId,
  locale,
  hostHref,
  isCurrent,
}: {
  entry: RealmCatalogueEntry | null;
  headingId?: string;
  locale: Locale;
  hostHref: string;
  isCurrent: () => boolean;
}) {
  const id = useId();
  const navigate = useNavigate();
  const browseHref = entry
    ? searchOverlayHref(realmCatalogueOverlayHost(hostHref), new URLSearchParams({ filter: entry.filter }))
    : undefined;
  const options = { locale };
  const heading = headingId ?? `${id}-heading`;
  const guard = (event: SyntheticEvent) => {
    if (!isCurrent()) event.preventDefault();
  };
  const openCatalogue = (event: MouseEvent<HTMLAnchorElement>) => {
    guard(event);
    if (
      event.defaultPrevented ||
      !browseHref ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    void navigate({ href: browseHref, resetScroll: false, hashScrollIntoView: false });
  };
  return (
    <section
      aria-labelledby={heading}
      className="flex min-w-0 flex-wrap items-center justify-between gap-3 text-foreground [overflow-wrap:anywhere]"
      data-slot="realm-catalogue-navigation"
    >
      <h2
        id={heading}
        tabIndex={headingId ? -1 : undefined}
        className="scroll-mt-6 text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        {m.realm_catalogue_heading({}, options)}
      </h2>
      {browseHref ? (
        <a
          href={browseHref}
          className={cn(buttonVariants(), actionClass, 'w-full sm:w-auto')}
          onClick={openCatalogue}
          onAuxClick={guard}
          onContextMenu={guard}
        >
          <span>{m.realm_catalogue_browse({}, options)}</span>
          <ArrowRight aria-hidden="true" className="shrink-0 rtl:rotate-180" />
        </a>
      ) : (
        <p className="max-w-prose text-sm text-muted-foreground">{m.realm_catalogue_unavailable({}, options)}</p>
      )}
    </section>
  );
}
