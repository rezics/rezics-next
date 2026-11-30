import type { ZoneDirectoryPage as DirectoryPage } from '@rezics/client';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { ZoneDirectoryCard } from './card';

export function ZoneDirectoryPage({
  page,
  locale,
  cursor,
  zoneId,
  heading,
}: {
  page: DirectoryPage;
  locale: ReturnType<typeof getLocale>;
  cursor?: string;
  zoneId?: string;
  heading?: string;
}) {
  const messages = { locale };
  const title = heading ?? m.zone_directory_heading({}, messages);
  return (
    <section className="mx-auto w-full min-w-0 max-w-5xl flex flex-col gap-6 pb-8" data-slot="zone-directory">
      <header className="border-b border-border/70 pb-4">
        <PageHeading>{title}</PageHeading>
      </header>
      {page.zones.length ? (
        <ul aria-label={title} className="grid gap-4 sm:grid-cols-2">
          {page.zones.map((zone) => (
            <li key={zone.id} className="min-w-0">
              <ZoneDirectoryCard zone={zone} locale={locale} />
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {page.next || cursor ? m.zone_directory_empty_page({}, messages) : m.zone_directory_empty({}, messages)}
        </p>
      )}
      {cursor || page.next ? (
        <nav aria-label={title} className="flex flex-wrap gap-2">
          {cursor ? <ZoneDirectoryFirstPage locale={locale} {...(zoneId ? { zoneId } : {})} /> : null}
          {page.next ? (
            <DirectoryPageLink {...(zoneId ? { zoneId } : {})} cursor={page.next}>
              {m.zone_directory_next_page({}, messages)}
            </DirectoryPageLink>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}

function DirectoryPageLink({ zoneId, cursor, children }: { zoneId?: string; cursor?: string; children: ReactNode }) {
  const className = buttonVariants({ variant: 'outline' });
  return zoneId ? (
    <Link
      to="/zones/$id"
      params={{ id: zoneId }}
      search={cursor ? { directoryCursor: cursor } : {}}
      preload={false}
      className={className}
    >
      {children}
    </Link>
  ) : (
    <Link to="/zones" search={cursor ? { cursor } : {}} preload={false} className={className}>
      {children}
    </Link>
  );
}

export function ZoneDirectoryFirstPage({ locale, zoneId }: { locale: ReturnType<typeof getLocale>; zoneId?: string }) {
  return (
    <DirectoryPageLink {...(zoneId ? { zoneId } : {})}>{m.zone_directory_first_page({}, { locale })}</DirectoryPageLink>
  );
}
