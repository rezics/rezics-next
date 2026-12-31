import { useMemo, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { bindPrivateReaderRoute } from '../../moderation/private-reader-navigation';
import { createPrivateReaderLifetime, privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { useAdmittedPageTrail } from '../../search/use-admitted-page-trail';
import { markPublicationSignalReviewed } from '../../moderation/publication-signals/action';
import {
  publicationSignalsReadKey,
  publicationSignalsSearch,
  type SendPublicationSignalReview,
} from '../../moderation/publication-signals/model';
import { loadPublicationSignalsRoute } from '../../moderation/publication-signals/route-loader';
import { PublicationSignalsView } from '../../moderation/publication-signals/view';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { csrfHeaders } from '../../session/browser-state';

export const Route = createFileRoute('/moderation/publication-signals/$placeId')({
  beforeLoad: requireSignedIn,
  pendingMs: 0,
  pendingMinMs: 0,
  staleTime: 0,
  gcTime: 0,
  validateSearch: publicationSignalsSearch,
  loaderDeps: ({ search }) => search,
  loader: loadPublicationSignalsRoute,
  head: ({ match }) =>
    pageHead({ title: m.moderation_signals_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  pendingComponent: LoadingSignals,
  errorComponent: UnavailableSignals,
  component: PlacePublicationSignals,
});

function PlacePublicationSignals() {
  const read = Route.useLoaderData();
  const router = useRouter();
  const client = useQueryClient();
  const owner = useMemo(() => {
    if (router.isServer) return null;
    const matches = bindPrivateReaderRoute(router, read);
    return createPrivateReaderLifetime(client, read, publicationSignalsReadKey(read.input), {
      isCurrent: () => getLocale() === read.locale && matches(router.state.location),
      subscribe: (retire) => {
        const leave = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
          if (!matches(toLocation)) retire();
        });
        const reload = router.subscribe('onBeforeLoad', retire);
        return () => {
          leave();
          reload();
        };
      },
    });
  }, [router, client, read]);
  useSyncExternalStore(owner?.subscribe ?? subscribeIdle, owner?.snapshot ?? zero, zero);
  const current = () => !owner || owner.available();
  const page =
    owner && !owner.healthy()
      ? { state: 'denied' as const }
      : read.page.state === 'ready' && !current()
        ? { state: 'loading' as const }
        : read.page;
  const session = router.isServer ? undefined : privateReaderSessionSource(client);
  const trail = useAdmittedPageTrail(
    JSON.stringify([
      session?.id,
      session?.snapshot(),
      read.readerOrigin?.subject,
      read.locale,
      publicationSignalsReadKey({ ...read.input, cursor: undefined }),
    ]),
    read.input.cursor,
    page.state === 'ready' ? page.nextCursor : null,
    page.state === 'ready' ? 'ready' : page.state === 'loading' ? 'pending' : 'reset',
    'publication-signals',
  );
  return (
    <PublicationSignalsView
      key={read.readerBinding?.id}
      trail={trail}
      {...read.input}
      page={page}
      isCurrent={current}
      canCommand={owner?.canCommand}
      prepareReview={() => captureReviewSender(read.input.publicationKind)}
      onNavigate={(href) => void router.navigate({ href })}
      onRetry={() => {
        if (!owner || owner.canRecover()) void router.invalidate({ sync: true });
      }}
    />
  );
}

function captureReviewSender(publicationKind?: 'review'): SendPublicationSignalReview {
  const headers = new Headers(csrfHeaders());
  return (data) =>
    markPublicationSignalReviewed({ data: { ...data, ...(publicationKind ? { publicationKind } : {}) }, headers });
}

const subscribeIdle = () => () => {};
const zero = () => 0;

function LoadingSignals() {
  const { placeId } = Route.useParams();
  return <PublicationSignalsView placeId={placeId} page={{ state: 'loading' }} />;
}

function UnavailableSignals() {
  const { placeId } = Route.useParams();
  const router = useRouter();
  return (
    <PublicationSignalsView
      placeId={placeId}
      page={{ state: 'unavailable' }}
      onRetry={() => void router.invalidate({ sync: true })}
    />
  );
}
