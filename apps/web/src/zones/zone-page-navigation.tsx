import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ArrowRight, House } from 'lucide-react';
import { CopyLink } from '../media/copy-link';
import { m } from '../paraglide/messages.js';
import type { ZonePublic } from './appearance';
import { zoneRouteHref } from './destinations';
import { zoneLabel } from './zone-identity';
import { zonePathLabel } from './zone-title';

const pageLink =
  'ui-touch-target flex min-h-11 min-w-0 items-center gap-2 rounded-sm py-2 font-medium wrap-anywhere underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

/** A page turn follows the published order, independent of nesting in the masthead menu. */
export function ZonePageNavigation({
  zone,
  route,
  locale,
  compact,
  selectedHref,
  pageTurns = true,
}: {
  zone: ZonePublic;
  route: string;
  locale: string;
  compact: boolean;
  selectedHref?: string;
  pageTurns?: boolean;
}) {
  const pages = zone.navigation;
  const index = pages.findIndex((page) => page.route === route);
  if (index < 0) return null;
  const previous = pages[index - 1];
  const next = pages[index + 1];
  const href = (target: string) => zoneRouteHref(locale, zone.id, target);
  const address = selectedHref ?? href(route);
  const copy = zone.visibility === 'public' && <CopyLink key={address} href={address} />;
  if (!pageTurns || pages.length === 1) return copy ? <div className="mt-6 border-t pt-4">{copy}</div> : null;
  const name = zoneLabel(zone, locale);
  const home = route && pages.some((page) => page.route === '') && (
    <a
      href={href('')}
      rel={previous?.route === '' ? 'prev' : next?.route === '' ? 'next' : undefined}
      className={pageLink + ' text-sm text-muted-foreground'}
    >
      <House aria-hidden className="size-4 shrink-0" />
      <span>
        {m.zone_home()}{' '}
        {name && (
          <span lang={name.lang} className="block text-base text-foreground">
            {name.text}
          </span>
        )}
      </span>
    </a>
  );
  if (compact && !route && next)
    return (
      <nav aria-label={m.zone_navigation()} className="mt-2 flex max-w-2xl flex-wrap items-start gap-3">
        <a
          href={href(next.route)}
          rel="next"
          className={buttonVariants({ className: 'ui-control h-auto max-w-full whitespace-normal wrap-anywhere' })}
        >
          {zonePathLabel(next.route, locale)}
          <ArrowRight aria-hidden className="shrink-0 rtl:rotate-180" />
        </a>
        {copy}
      </nav>
    );
  return (
    <nav aria-label={compact ? m.zone_navigation() : m.arc_reader_pages()} className="mt-6 border-t py-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {home}
        {copy}
      </div>
      <div className="grid min-w-0 grid-cols-[1fr_auto_1fr] items-center gap-x-2">
        {previous?.route && (
          <a
            href={href(previous.route)}
            rel="prev"
            className={pageLink + ' col-start-1 row-start-1 justify-self-start'}
          >
            <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
            <span>
              <span className="block text-sm font-normal text-muted-foreground">{m.av_previous_page()}</span>
              {zonePathLabel(previous.route, locale)}
            </span>
          </a>
        )}
        {pages.length > 2 && (
          <span className="col-start-2 row-start-1 max-w-32 py-2 text-center text-sm tabular-nums text-muted-foreground">
            {m.library_window_of({ page: index + 1, pages: pages.length })}
          </span>
        )}
        {next?.route && (
          <a
            href={href(next.route)}
            rel="next"
            className={pageLink + ' col-start-3 row-start-1 justify-self-end text-end'}
          >
            <span>
              <span className="block text-sm font-normal text-muted-foreground">{m.av_next_page()}</span>
              {zonePathLabel(next.route, locale)}
            </span>
            <ArrowRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
          </a>
        )}
      </div>
    </nav>
  );
}
