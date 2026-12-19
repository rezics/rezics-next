import { ShellPathLink } from '../shell/path-link';
import { ArrowLeft } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';

const returns = {
  accounts: { href: '/accounts', label: m.managed_title },
  staff: { href: '/platform/staff', label: m.staff_tools_title },
  home: { href: '/', label: m.nav_home },
} as const;

export function PlatformReturn({ to }: { to: keyof typeof returns }) {
  const { href, label } = returns[to];
  return (
    <ShellPathLink
      path={href}
      search={{}}
      href={localizeHref(href)}
      className="inline-flex ui-control items-center gap-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
      {label()}
    </ShellPathLink>
  );
}
