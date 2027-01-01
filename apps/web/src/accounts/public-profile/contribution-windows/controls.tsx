import { useSparseNavigation } from '../../../search/use-sparse-navigation';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { startTrail } from '../../../search/visited-pages';
import { useRouter } from '@tanstack/react-router';
import { keepSearch } from '../../../subject/subject-href';
import { isLocale, type Locale } from '../../../paraglide/runtime.js';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useLayoutEffect } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { ContributionControlsInput, ContributionCoordinate } from '../../../features/pages/account-profile-port';
import { AuthorOrder, ContributionLink } from './author-navigation';
import { useContributionWindowRoute } from './route';
import {
  replaceEmptyContribution,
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

export function ContributionWindowControls({
  owner: source,
  cursor,
  next,
  empty,
  outcome,
  failure,
  title,
  region,
}: ContributionControlsInput) {
  const router = useRouter({ warn: false });
  const route = useContributionWindowRoute();
  const owner = { ...source, oldest: new URLSearchParams(route?.search).get('order') === 'oldest' };
  const href = route ? keepSearch(route.pathname, route.search, route.hash) : '';
  const destination = (target: ContributionCoordinate) =>
    route ? contributionWindowHref({ ...route, cursor: target }) : '';
  const snapshot =
    route && owner.published
      ? contributionWindowSnapshot({ owner, cursor, href, outcome })
      : { trail: startTrail(cursor ?? undefined), current: cursor, pending: null, focusReady: false };
  const sparse = useSparseNavigation({
    turn: snapshot.sparse,
    cursor,
    next: empty && route && router && owner.published && outcome === 'admitted' ? next : null,
    prior: snapshot.trail.prior,
    replace: (target) => {
      if (!router || router.history.location.href !== href) return;
      const nextHref = destination(target);
      if (replaceEmptyContribution(owner, cursor, target, nextHref)) router.history.replace(nextHref);
    },
  });
  const hasPrevious = snapshot.trail.prior.length > 0;
  const previous = hasPrevious ? (snapshot.trail.prior.at(-1) ?? null) : undefined;
  const firstAvailable =
    snapshot.current !== null || cursor !== null || (snapshot.pending !== null && snapshot.pending.target !== null);
  const retryAvailable = failure !== 'invalid-cursor' && (failure !== undefined || snapshot.pending?.failed === true);
  const showNavigation = hasPrevious || firstAvailable || (outcome === 'admitted' && next !== null) || retryAvailable;

  useLayoutEffect(() => {
    if (sparse.pending || !snapshot.focusReady || !route) return;
    const target = consumeContributionWindowFocus({ owner, cursor, href, region: region.current });
    if (target) return;
  }, [cursor, href, owner, region, route, snapshot.focusReady, sparse.pending]);

  if (!route || !owner.published || failure === 'denied' || !showNavigation) return null;

  const currentOptions: { locale: Locale } = { locale: isLocale(owner.locale) ? owner.locale : 'en' };
  const firstHref = destination(null);
  const previousHref = previous === undefined ? undefined : destination(previous);
  if (outcome === 'admitted')
    return (
      <div data-slot="contribution-window-navigation">
        {empty && next && (
          <p role="status" className="text-sm text-muted-foreground">
            {sparse.pending
              ? m.public_account_preparing({}, currentOptions)
              : sparse.cycle
                ? m.public_account_cursor_expired({}, currentOptions)
                : m.home_feed_sparse({}, currentOptions)}
          </p>
        )}
        {!sparse.pending && (
          <VisitedPageNavigation
            locale={currentOptions.locale}
            section={title}
            current={cursor ?? undefined}
            trail={snapshot.trail}
            offered={sparse.cycle ? null : next}
            href={(target) => destination(target ?? null)}
            onMove={({ href: targetHref, trigger, keyboard }, target, action) => {
              if (!router) return false;
              beginContributionWindowMove({
                owner,
                cursor,
                currentHref: href,
                target: target ?? null,
                targetHref,
                action,
                keyboard,
                source: trigger,
              });
              router.history.push(targetHref);
            }}
          />
        )}
      </div>
    );

  return (
    <nav aria-label={title} className="mt-4 flex flex-wrap gap-2" data-slot="contribution-window-navigation">
      {previous !== undefined && previousHref && (
        <ContributionLink
          data-slot="previous-page"
          data-window-action="previous"
          href={previousHref}
          className={controlClass}
          onClick={(event) =>
            beginContributionWindowMove({
              owner,
              cursor,
              currentHref: href,
              target: previous,
              targetHref: previousHref,
              action: 'previous',
              keyboard: !event.detail,
              source: event.currentTarget,
            })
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
          onClick={(event) =>
            beginContributionWindowMove({
              owner,
              cursor,
              currentHref: href,
              target: null,
              targetHref: firstHref,
              action: 'first',
              keyboard: !event.detail,
              source: event.currentTarget,
            })
          }
        >
          {m.public_account_start_again({}, currentOptions)}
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
