import type { MouseEventHandler } from 'react';
import { ArrowLeftIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ShellPathLink } from '../shell/path-link';
import { shelfHref, type ShelfSearch } from './shelf/shelf-params';

export const personalToolLink =
  'ui-control inline-flex items-center gap-2 rounded-sm text-sm font-medium hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** The Library root is always a valid way out, even on a direct visit with no history. */
export function PersonalToolReturn({
  locale = getLocale(),
  view,
  onClick,
}: {
  locale?: string;
  view?: ShelfSearch;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}) {
  const href = view ? shelfHref(locale, { ...view, layoutExplicit: true, sizeExplicit: true }) : `/${locale}/library`;
  return (
    <ShellPathLink
      href={href}
      path={view ? '/library' : undefined}
      search={view}
      onClick={onClick}
      className={`${personalToolLink} text-muted-foreground hover:text-foreground`}
    >
      <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
      {m.nav_library()}
    </ShellPathLink>
  );
}
