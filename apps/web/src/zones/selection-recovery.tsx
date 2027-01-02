import { useLocation, type ErrorComponentProps } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { websiteSignInHref } from '../session/return-target';
import { m } from '../paraglide/messages.js';
import { ClosedErrorPage } from '../shell/closed';
import { RouteState, routeStateControl } from '../shell/route-state';
import { disclosedZoneListReturn, zoneLocationSearch } from './visit';
import { useZoneReaderCurrent } from './use-zone-withdrawal';
import { useDocumentWithdrawal } from '../shell/use-document-withdrawal';
import { zoneRouteHeading } from './route-heading';

// An empty query keeps the requested path without identifying a missing Zone or guessing a route.
export function selectionRecovery(selected: boolean) {
  return selected ? (
    <a href="?" data-slot="button" className={cn(buttonVariants({ variant: 'outline' }), routeStateControl)}>
      {m.book_filter_reset_view()}
    </a>
  ) : null;
}

function useSelectionRecovery() {
  return selectionRecovery(useLocation({ select: (location) => !!zoneLocationSearch(location.search).selection }));
}

export function ZoneDirectoryRecovery() {
  return (
    <a
      href={`/${getLocale()}/zones?view=all`}
      className="ui-touch-target inline-flex min-h-11 items-center rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
    >
      {m.zone_directory_heading()}
    </a>
  );
}

// Initial reads throw to the router. A continuation instead renders inside ZoneReadBoundary.
export function ZoneRouteNotFound() {
  const { state } = useSession();
  const href = useLocation({ select: (location) => location.publicHref });
  const reset = useSelectionRecovery();
  return (
    <RouteState
      kind="missing"
      recovery={reset ?? <ZoneDirectoryRecovery />}
      {...(state === 'signed-out' && !reset
        ? { message: m.zone_reader_missing(), signInHref: websiteSignInHref(href) }
        : {})}
    />
  );
}

// An initial 404 renders outside ZoneSubjectRoute. Continuations already share its withdrawal boundary.
export function InitialZoneSubjectMissing({ id, data }: { id: string; data?: unknown }) {
  const withdrawn = useDocumentWithdrawal(data && typeof data === 'object' ? data : undefined);
  return withdrawn ? <RouteState kind="missing" /> : <ZoneSubjectMissing id={id} data={data} />;
}

/** A missing subject never supplies the title, membership or a replacement work. */
export function ZoneSubjectMissing({ id, data }: { id: string; data?: unknown }) {
  const locale = getLocale();
  const search = useLocation({ select: (location) => location.searchStr });
  const current = useZoneReaderCurrent(data);
  const origin =
    current &&
    data &&
    typeof data === 'object' &&
    'id' in data &&
    data.id === id &&
    'locale' in data &&
    data.locale === locale &&
    'route' in data &&
    typeof data.route === 'string'
      ? disclosedZoneListReturn(search, locale, id, [{ route: data.route }])
      : undefined;
  return (
    <RouteState
      kind="missing"
      recovery={
        origin && (
          <a
            href={origin.href}
            data-slot="button"
            className={cn(buttonVariants({ variant: 'outline' }), routeStateControl)}
          >
            {m.zone_subject_return({ name: zoneRouteHeading(origin.route, locale) })}
          </a>
        )
      }
    />
  );
}

export function ZoneRouteError(props: ErrorComponentProps) {
  return <ClosedErrorPage {...props} genericRecovery={useSelectionRecovery()} />;
}
