import { ArrowLeft } from 'lucide-react';
import type { MouseEventHandler } from 'react';
import { m } from '../../paraglide/messages.js';
import { ShellPathLink } from '../../shell/path-link';

export function ContextReturnLink({
  locale,
  subject,
  slug,
  back,
}: {
  locale: string;
  subject?: string;
  slug?: string;
  back?: { href: string; onClick: MouseEventHandler<HTMLAnchorElement>; label?: string };
}) {
  const options = { locale: locale as never };
  const path =
    subject && slug && slug !== '.' && slug !== '..'
      ? (`/subjects/${encodeURIComponent(subject)}/${encodeURIComponent(slug)}` as const)
      : '/my/contexts';
  return (
    <ShellPathLink
      {...(back ? { href: back.href, onClick: back.onClick } : { path, href: `/${locale}${path}` })}
      className="inline-flex ui-touch-target min-h-9 max-w-full items-center gap-2 text-sm font-medium text-muted-foreground [overflow-wrap:anywhere] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
      {back
        ? (back.label ?? m.wikicontextnav_return({}, options))
        : path === '/my/contexts'
          ? m.ctxw_title({}, options)
          : m.sources_back({}, options)}
    </ShellPathLink>
  );
}
