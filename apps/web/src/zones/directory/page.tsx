import type { ZoneDirectoryPage as DirectoryPage } from '@rezics/client';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import type { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { ZoneDirectoryCard } from './card';

export function ZoneDirectoryPage({
  page,
  locale,
  cursor,
}: {
  page: DirectoryPage;
  locale: ReturnType<typeof getLocale>;
  cursor?: string;
}) {
  const messages = { locale };
  return (
    <section className="mx-auto w-full min-w-0 max-w-5xl flex flex-col gap-6 pb-8" data-slot="zone-directory">
      <header className="border-b border-border/70 pb-4">
        <PageHeading>{m.zone_directory_heading({}, messages)}</PageHeading>
      </header>
      {page.zones.length ? (
        <ul aria-label={m.zone_directory_heading({}, messages)} className="grid gap-4 sm:grid-cols-2">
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
        <nav aria-label={m.zone_directory_heading({}, messages)} className="flex flex-wrap gap-2">
          {cursor ? <ZoneDirectoryFirstPage locale={locale} /> : null}
          {page.next ? (
            <Link
              to="/zones"
              search={{ cursor: page.next }}
              preload={false}
              className={buttonVariants({ variant: 'outline' })}
            >
              {m.zone_directory_next_page({}, messages)}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}

export function ZoneDirectoryFirstPage({ locale }: { locale: ReturnType<typeof getLocale> }) {
  return (
    <Link to="/zones" search={{}} preload={false} className={buttonVariants({ variant: 'outline' })}>
      {m.zone_directory_first_page({}, { locale })}
    </Link>
  );
}
