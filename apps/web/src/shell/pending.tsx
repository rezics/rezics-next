import { useRouter, useRouterState } from '@tanstack/react-router';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { m } from '../paraglide/messages.js';
import { PageHeading } from './page-heading';
import { pendingRouteRetries } from './dependency-recovery/retry-owner';

export type PendingLayout = 'page' | 'feed' | 'detail' | 'form';

/** Explicit rebuilt route IDs. Unknown routes retain neutral page loading. */
const layouts: Readonly<Record<string, PendingLayout>> = {
  '/': 'feed',
  '/search': 'feed',
  '/books': 'feed',
  '/feeds': 'feed',
  '/feeds_/$feedId': 'feed',
  '/drafts': 'feed',
  '/inbox': 'feed',
  '/discussions': 'feed',
  '/templates/': 'feed',
  '/templates/$id': 'detail',
  '/library/': 'feed',
  '/collections/': 'feed',
  '/collections/mine': 'feed',
  '/subjects/$id_/$slug': 'detail',
  '/subjects/$id_/$slug_/$view': 'detail',
  '/threads/$id_/$slug': 'detail',
  '/subjects/$id': 'detail',
  '/offers/$id': 'detail',
  '/threads/$id': 'detail',
  '/threads/$id/$slug': 'detail',
  '/collections/$id': 'feed',
  '/catalogue/': 'feed',
  '/catalogue/new': 'form',
  '/contexts/new': 'form',
  '/my/contexts/new': 'form',
  '/my/zones/new': 'form',
  '/knowledge/new': 'form',
  '/realms/new': 'form',
  '/atlases/new': 'form',
  '/discussions_/new/$placeId': 'form',
  '/collections/new': 'form',
  '/subjects/$id_/publish/$placeId/$kind': 'form',
};

export function pendingLayout(matches: readonly { routeId: string }[]): PendingLayout {
  for (let index = matches.length - 1; index >= 0; index--) {
    const match = matches[index]!;
    const layout = layouts[match.routeId];
    if (layout === 'page' || layout === 'feed' || layout === 'detail' || layout === 'form') return layout;
  }
  return 'page';
}

const block = 'rounded-lg bg-muted motion-safe:animate-pulse motion-reduce:animate-none';

/** A fixed decorative shape, independent of underlying result size or retired loader data. */
export function RouteLoading({ layout = 'page' }: { layout?: PendingLayout | undefined }) {
  useLoadingFeedback(true, 'cover');
  const label =
    layout === 'feed'
      ? m.route_loading_feed()
      : layout === 'detail'
        ? m.route_loading_detail()
        : layout === 'form'
          ? m.route_loading_form()
          : m.route_loading_page();
  return (
    <section
      role="region"
      aria-busy="true"
      aria-label={label}
      data-route-pending={layout}
      className="mx-auto w-full min-w-0 space-y-4"
    >
      <div role="status">
        <PageHeading className="text-2xl sm:text-3xl">{label}</PageHeading>
      </div>
      <div aria-hidden="true" className="space-y-6" data-slot="route-skeleton">
        <div data-skeleton-block className={`${block} h-5 w-2/3 max-w-96`} />
        {layout === 'feed' ? (
          <ul className="max-w-3xl divide-y divide-border">
            {[0, 1, 2, 3].map((row) => (
              <li key={row} data-skeleton-block className="flex items-center gap-4 py-3 sm:py-4">
                <div className={`${block} h-20 w-16 shrink-0 md:w-20`} />
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className={`${block} h-4 w-3/4`} />
                  <div className={`${block} h-3 w-full`} />
                </div>
              </li>
            ))}
          </ul>
        ) : layout === 'detail' ? (
          <div className="grid gap-6 sm:grid-cols-[minmax(7rem,1fr)_3fr]">
            <div data-skeleton-block className={`${block} aspect-3/4 w-28 sm:w-full sm:max-w-52`} />
            <div className="space-y-4 py-2">
              {[0, 1, 2, 3].map((row) => (
                <div key={row} data-skeleton-block className={`${block} h-5 ${row === 3 ? 'w-2/3' : 'w-full'}`} />
              ))}
              <div data-skeleton-block className={`${block} mt-8 h-32 w-full`} />
            </div>
          </div>
        ) : layout === 'form' ? (
          <div className="max-w-2xl space-y-6">
            {[0, 1, 2].map((row) => (
              <div key={row} className="space-y-2">
                <div data-skeleton-block className={`${block} h-4 w-24`} />
                <div data-skeleton-block className={`${block} ${row === 2 ? 'h-32' : 'h-7'} w-full`} />
              </div>
            ))}
            <div data-skeleton-block className={`${block} h-7 w-32`} />
          </div>
        ) : (
          <div className="max-w-3xl space-y-4">
            <div data-skeleton-block className={`${block} h-5 w-full`} />
            <div data-skeleton-block className={`${block} h-5 w-4/5`} />
            <div data-skeleton-block className={`${block} mt-8 h-48 w-full`} />
          </div>
        )}
      </div>
    </section>
  );
}

function RouterPendingPage({ layout }: { layout?: PendingLayout | undefined }) {
  const router = useRouter();
  const pending = useRouterState({
    select: (state) => {
      const retry = pendingRouteRetries.get(router);
      return retry?.current() ? retry.content : (layout ?? pendingLayout(state.matches));
    },
    structuralSharing: false,
  });
  useLoadingFeedback(typeof pending !== 'string');
  return typeof pending === 'string' ? <RouteLoading layout={pending} /> : pending;
}

export function PendingPage({ layout }: { layout?: PendingLayout | undefined } = {}) {
  const router = useRouter({ warn: false });
  return router ? <RouterPendingPage layout={layout} /> : <RouteLoading layout={layout} />;
}
