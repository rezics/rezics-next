import { useId, type SyntheticEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { realmCatalogueEntry } from './realm-catalogue-entry';

const actionClass = 'h-auto min-h-11 max-w-full whitespace-normal sm:justify-start';

/** Entry only: Search owns results, supported populations, preparation, facets and ranking. */
export function RealmCatalogueNavigation({
  realm,
  locale,
  isCurrent,
}: {
  realm: { id: string; name: string } | null;
  locale: Locale;
  isCurrent: () => boolean;
}) {
  const id = useId();
  const entry = realmCatalogueEntry(realm?.id, locale);
  const options = { locale };
  const heading = `${id}-heading`;
  const context = `${id}-context`;
  const ratings = `${id}-ratings`;
  const guard = (event: SyntheticEvent) => {
    if (!isCurrent()) event.preventDefault();
  };
  return (
    <section
      aria-labelledby={heading}
      aria-describedby={context}
      className="min-w-0 space-y-5 text-foreground [overflow-wrap:anywhere]"
      data-slot="realm-catalogue-navigation"
    >
      <header className="min-w-0 space-y-2">
        <h2 id={heading} className="text-2xl font-semibold">
          {m.realm_catalogue_heading({}, options)}
        </h2>
        <p id={context} className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {entry && realm
            ? m.realm_catalogue_context({ realm: realm.name }, options)
            : m.realm_catalogue_unavailable({}, options)}
        </p>
      </header>
      {entry && realm ? (
        <>
          <a
            href={entry.browseHref}
            aria-describedby={context}
            className={cn(buttonVariants(), actionClass, 'w-full sm:w-auto')}
            onClick={guard}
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
              href={entry.browseHref}
              aria-describedby={ratings}
              className={cn(buttonVariants({ variant: 'link' }), actionClass)}
              onClick={guard}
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
