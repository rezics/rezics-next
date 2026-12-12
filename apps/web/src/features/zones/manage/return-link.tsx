import { ArrowLeft } from 'lucide-react';
import { ShellPathLink } from '../../../shell/path-link';
import { m } from '../../../paraglide/messages.js';
import { zonePaths } from './model';

export function MyZonesLink({ locale, returnTo }: { locale: string; returnTo?: string }) {
  return (
    <ShellPathLink
      path={returnTo ? undefined : '/my/zones'}
      href={returnTo ?? zonePaths(locale).list}
      className="inline-flex ui-control max-w-full items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
      {m.zones_owner_title({}, { locale: locale as never })}
    </ShellPathLink>
  );
}
