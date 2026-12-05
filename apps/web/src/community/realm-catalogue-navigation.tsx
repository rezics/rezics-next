import { useId, type MouseEvent, type SyntheticEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { searchOverlayHref } from '../search/search-overlay-address';
import { realmCatalogueEntry } from './realm-catalogue-entry';
import { realmCatalogueOverlayHost } from './realm-community/views';

const actionClass = 'h-auto min-h-11 max-w-full whitespace-normal sm:justify-start';

/** Entry only: Search owns results, supported populations, preparation, facets and ranking. */
export function RealmCatalogueNavigation({
  realm,
  headingId,
  locale,
  hostHref,
  isCurrent,
}: {
  realm: { id: string; name: string } | null;
  headingId?: string;
  locale: Locale;
  hostHref: string;
  isCurrent: () => boolean;
}) {
  const id = useId();
  const navigate = useNavigate();
  const entry = realmCatalogueEntry(realm?.id, locale);
  const browseHref = entry
    ? searchOverlayHref(realmCatalogueOverlayHost(hostHref), new URLSearchParams({ filter: entry.filter }))
    : undefined;
  const options = { locale };
  const heading = headingId ?? `${id}-heading`;
  const context = `${id}-context`;
  const ratings = `${id}-ratings`;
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
      aria-describedby={context}
      className="min-w-0 space-y-5 text-foreground [overflow-wrap:anywhere]"
      data-slot="realm-catalogue-navigation"
    >
      <header className="min-w-0 space-y-2">
        <h2
          id={heading}
          tabIndex={headingId ? -1 : undefined}
          className="scroll-mt-6 text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {m.realm_catalogue_heading({}, options)}
        </h2>
        <p id={context} className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {entry && realm
            ? m.realm_catalogue_context({ realm: realm.name }, options)
            : m.realm_catalogue_unavailable({}, options)}
        </p>
      </header>
      {browseHref && realm ? (
        <>
          <a
            href={browseHref}
            aria-describedby={context}
            className={cn(buttonVariants(), actionClass, 'w-full sm:w-auto')}
            onClick={openCatalogue}
            onAuxClick={guard}
            onContextMenu={guard}
          >
            <span>{m.realm_catalogue_browse({}, options)}</span>
            <ArrowRight aria-hidden="true" className="shrink-0" />
          </a>
          <div className="min-w-0 space-y-2 border-s border-border ps-4">
            <h3 className="font-semibold">{m.realm_catalogue_ratings_heading({}, options)}</h3>
            <p id={ratings} className="max-w-prose text-sm leading-relaxed text-muted-foreground">
              {m.realm_catalogue_ratings_context({}, options)}
            </p>
            <a
              href={browseHref}
              aria-describedby={ratings}
              className={cn(buttonVariants({ variant: 'link' }), actionClass)}
              onClick={openCatalogue}
              onAuxClick={guard}
              onContextMenu={guard}
            >
              {m.realm_catalogue_ratings_entry({}, options)}
              <ArrowRight aria-hidden="true" className="shrink-0" />
            </a>
          </div>
        </>
      ) : null}
    </section>
  );
}
