import { ArrowDownUp } from 'lucide-react';
import { ListToolbar } from '@rezics/ui/toolbar';
import { keepSearch } from '../../../subject/subject-href';
import { isLocale, type Locale } from '../../../paraglide/runtime.js';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useLayoutEffect } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { m } from '../../../paraglide/messages.js';
import type {
  ContributionControlsInput,
  ContributionCoordinate,
  ContributionWindowAction,
  ContributionWindowOwner,
} from '../../../features/pages/account-profile-port';
import { ContributionLink, useContributionWindowRoute } from './route';
import {
  beginContributionWindowMove,
  consumeContributionWindowFocus,
  contributionWindowSnapshot,
  retryContributionWindow,
} from './state';

const controlSize = 'ui-control-sm';
const controlClass = cn(buttonVariants({ variant: 'outline', size: 'sm' }), controlSize);

function rawQueryWithoutCursor(search: string): string[] {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  if (!raw) return [];
  return raw.split('&').filter((part) => !new URLSearchParams(part).has('cursor'));
}

export function contributionWindowHref(input: {
  pathname: string;
  search: string;
  hash: string;
  cursor: ContributionCoordinate;
}): string {
  const retained = rawQueryWithoutCursor(input.search);
  if (input.cursor !== null) retained.push(`cursor=${encodeURIComponent(input.cursor)}`);
  return keepSearch(input.pathname, retained.join('&'), input.hash);
}

function linkAction(
  action: Exclude<ContributionWindowAction, 'retry'>,
  owner: ContributionWindowOwner,
  cursor: ContributionCoordinate,
  currentHref: string,
  target: ContributionCoordinate,
  targetHref: string,
  source: HTMLElement,
  event: ReactMouseEvent<HTMLAnchorElement>,
) {
  beginContributionWindowMove({
    owner,
    cursor,
    currentHref,
    target,
    targetHref,
    action,
    event,
    source,
  });
}

export function ContributionWindowControls({
  owner: source,
  cursor,
  next,
  outcome,
  failure,
  title,
  region,
}: ContributionControlsInput) {
  const route = useContributionWindowRoute();
  const owner = { ...source, oldest: new URLSearchParams(route?.search).get('order') === 'oldest' };
  const href = route ? keepSearch(route.pathname, route.search, route.hash) : '';
  const destination = (target: ContributionCoordinate) =>
    route ? contributionWindowHref({ ...route, cursor: target }) : '';
  const snapshot =
    route && owner.published
      ? contributionWindowSnapshot({ owner, cursor, href, outcome })
      : { predecessors: [], current: cursor, pending: null, focusReady: false };
  const hasPrevious = snapshot.predecessors.length > 0;
  const previous = hasPrevious ? snapshot.predecessors[snapshot.predecessors.length - 1]! : undefined;
  const firstAvailable =
    snapshot.current !== null || cursor !== null || (snapshot.pending !== null && snapshot.pending.target !== null);
  const retryAvailable = failure !== 'invalid-cursor' && (failure !== undefined || snapshot.pending?.failed === true);
  const showNavigation = hasPrevious || firstAvailable || (outcome === 'admitted' && next !== null) || retryAvailable;

  useLayoutEffect(() => {
    if (!snapshot.focusReady || !route) return;
    const target = consumeContributionWindowFocus({ owner, cursor, href, region: region.current });
    if (target) return;
  }, [cursor, href, owner, region, route, snapshot.focusReady]);

  if (!route || !owner.published || failure === 'denied' || !showNavigation) return null;

  const currentOptions: { locale: Locale } = { locale: isLocale(owner.locale) ? owner.locale : 'en' };
  const firstHref = destination(null);
  const previousHref = previous === undefined ? undefined : destination(previous);
  const nextHref = next === null ? undefined : destination(next);

  return (
    <nav aria-label={title} className="mt-4 flex flex-wrap gap-2" data-slot="contribution-window-navigation">
      {previous !== undefined && previousHref && (
        <ContributionLink
          data-slot="previous-page"
          data-window-action="previous"
          href={previousHref}
          className={controlClass}
          onClick={(event) =>
            linkAction('previous', owner, cursor, href, previous, previousHref, event.currentTarget, event)
          }
        >
          {m.public_account_previous_page({}, currentOptions)}
        </ContributionLink>
      )}
      {firstAvailable && (
        <ContributionLink
          data-slot="first-page"
          data-window-action="first"
          href={firstHref}
          className={controlClass}
          onClick={(event) => linkAction('first', owner, cursor, href, null, firstHref, event.currentTarget, event)}
        >
          {m.public_account_start_again({}, currentOptions)}
        </ContributionLink>
      )}
      {outcome === 'admitted' && next !== null && nextHref && (
        <ContributionLink
          data-slot="continuation"
          data-window-action="next"
          rel="next"
          href={nextHref}
          className={controlClass}
          onClick={(event) => linkAction('next', owner, cursor, href, next, nextHref, event.currentTarget, event)}
        >
          {m.threads_next_page({}, currentOptions)}
        </ContributionLink>
      )}
      {retryAvailable && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-slot="retry"
          className={controlSize}
          onClick={() => {
            retryContributionWindow({ owner, cursor, href });
            route.retry();
          }}
        >
          {m.public_account_retry({}, currentOptions)}
        </Button>
      )}
    </nav>
  );
}

export function ContributionOrder({ locale }: { locale: string }) {
  const route = useContributionWindowRoute();
  if (!route) return null;
  const retained = rawQueryWithoutCursor(route.search).filter((part) => !new URLSearchParams(part).has('order'));
  return (
    <AuthorOrder
      locale={locale}
      oldest={new URLSearchParams(route.search).get('order') === 'oldest'}
      destination={(oldest) =>
        keepSearch(route.pathname, [...retained, ...(oldest ? ['order=oldest'] : [])].join('&'), route.hash)
      }
    />
  );
}

export function AuthorOrder({
  locale,
  oldest,
  destination,
}: {
  locale: string;
  oldest: boolean;
  destination: (oldest: boolean) => string;
}) {
  const options = { locale: isLocale(locale) ? locale : 'en' };
  const label = m.profile_activity_created({}, options);
  return (
    <ListToolbar
      label={m.search_sort_label({}, options)}
      className="gap-x-2 text-sm"
      sort={
        <nav aria-label={label} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <ArrowDownUp aria-hidden className="size-4" />
            {label}
          </span>
          {[false, true].map((value) => (
            <ContributionLink
              key={String(value)}
              href={destination(value)}
              aria-current={value === oldest ? 'page' : undefined}
              className={buttonVariants({
                variant: value === oldest ? 'secondary' : 'ghost',
                size: 'sm',
                className: 'ui-control-sm',
              })}
            >
              {value ? m.library_sort_oldest({}, options) : m.library_sort_newest({}, options)}
            </ContributionLink>
          ))}
        </nav>
      }
    />
  );
}
