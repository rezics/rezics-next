import { Link } from '@tanstack/react-router';
import { ArrowRight, Compass, Grid2X2, UsersRound } from 'lucide-react';
import type { ReactElement } from 'react';
import { FeaturedCarousel } from './featured-carousel';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

type Destination = {
  kind: 'zones' | 'realms';
  locale: Locale;
  zoneId?: string | undefined;
};

function BrowseLink({ kind, locale, zoneId, catalogue = false }: Destination & { catalogue?: boolean }) {
  const options = { locale };
  const label = catalogue
    ? kind === 'zones'
      ? m.rw_zones_all({}, options)
      : m.realm_directory_all({}, options)
    : m.rw_shell_discover({}, options);
  const search = catalogue ? { view: 'all' as const } : {};
  const props = {
    search,
    preload: false as const,
    className: catalogue
      ? 'group flex min-h-14 items-center gap-3 py-2 text-xl font-bold tracking-tight hover:underline'
      : 'inline-flex ui-touch-target min-h-9 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground',
    children: catalogue ? (
      <>
        {label}
        <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
      </>
    ) : (
      <>
        <Compass aria-hidden className="size-4" />
        {label}
      </>
    ),
  };
  if (zoneId) return <Link to="/zones/$id" params={{ id: zoneId }} {...props} />;
  return kind === 'zones' ? <Link to="/zones" {...props} /> : <Link to="/realms/directory" {...props} />;
}

export function DiscoveryHomeLink(props: Destination) {
  return <BrowseLink {...props} />;
}

/** Give the first few results more room. Preserve native order and expose each return target exactly once. */
export function DiscoverySpotlight({ items, ...destination }: Destination & { items: ReactElement[] }) {
  const { kind, locale } = destination;
  const zones = kind === 'zones';
  const Icon = zones ? Grid2X2 : UsersRound;
  const count = Math.min(4, Math.ceil(items.length / 3));
  const featured = items.slice(0, count).map((item) => (
    <ul
      key={item.key}
      className="min-w-0 [&_[data-content-item-slot=title]]:text-2xl [&_[data-content-item-slot=title]]:font-bold [&_[data-content-item-slot=title]]:tracking-tight"
    >
      {item}
    </ul>
  ));
  const more = items.slice(count);
  const options = { locale };
  const relatedClass = 'inline-flex ui-touch-target min-h-9 items-center gap-2 text-sm font-medium hover:underline';
  return (
    <div data-slot="discovery-spotlight" className="@container min-w-0 space-y-6 wrap-anywhere">
      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(14rem,1fr)]">
        <div
          className={`flex min-w-0 flex-col justify-center rounded-2xl px-4 py-6 @xl:px-7 @xl:py-8 ${
            zones ? 'bg-sky-100/70 dark:bg-sky-950/60' : 'bg-emerald-100/65 dark:bg-emerald-950/60'
          }`}
        >
          <FeaturedCarousel
            label={m.rw_shell_discover({}, options)}
            locale={locale}
            cards={featured}
            positionLabel={m.library_workspace_position}
            previous={m.board_directory_previous({}, options)}
            next={m.board_directory_next({}, options)}
          />
        </div>
        <nav className="flex min-w-0 flex-col items-start justify-center rounded-2xl bg-muted px-6 py-4">
          <Icon aria-hidden className="size-8 text-muted-foreground" strokeWidth={1.5} />
          <BrowseLink {...destination} catalogue />
          {zones ? (
            <Link to="/realms/directory" search={{}} preload={false} className={relatedClass}>
              <UsersRound aria-hidden className="size-4" />
              {m.following_kind_realm({}, options)}
            </Link>
          ) : (
            <Link to="/zones" search={{}} preload={false} className={relatedClass}>
              <Grid2X2 aria-hidden className="size-4" />
              {m.following_kind_zone({}, options)}
            </Link>
          )}
        </nav>
      </div>
      {more.length > 0 && (
        <ul className="grid gap-x-8 @3xl:grid-cols-2 [&>li]:min-w-0 [&>li]:border-t [&>li]:border-border/80">{more}</ul>
      )}
    </div>
  );
}
