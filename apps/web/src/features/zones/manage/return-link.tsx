import { ArrowLeft } from 'lucide-react';
import { ShellPathLink } from '../../../shell/path-link';
import { m } from '../../../paraglide/messages.js';
import { listHref, zonePaths } from './model';

export function MyZonesLink({
  locale,
  returnTo,
  listCursor,
}: {
  locale: string;
  returnTo?: string;
  listCursor?: string;
}) {
  const search = listCursor ? { deleted: 'false', cursor: listCursor } : undefined;
  const href = listCursor ? listHref(locale, { deleted: false, cursor: listCursor }) : zonePaths(locale).list;
  return (
    <ShellPathLink
      path={returnTo ? undefined : '/my/zones'}
      search={search}
      href={returnTo ?? href}
      className="inline-flex ui-control max-w-full items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
      {m.zones_owner_title({}, { locale: locale as never })}
    </ShellPathLink>
  );
}
