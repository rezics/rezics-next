import { useMemo, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { bindPrivateReaderRoute, privateReaderRouteCoordinates } from '../../moderation/private-reader-navigation';
import { createPrivateReaderLifetime } from '../../moderation/private-reader-lifetime';
import { markBoardPublicationSignalReviewed } from '../../moderation/publication-signals/action';
import {
  publicationSignalsReadKey,
  publicationSignalsSearch,
  type SendPublicationSignalReview,
} from '../../moderation/publication-signals/model';
import { preparePublicationSignalsRead } from '../../moderation/publication-signals/read';
import { PublicationSignalsView } from '../../moderation/publication-signals/view';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { csrfHeaders } from '../../threads/composer';

export const Route = createFileRoute('/audiences/$id_/moderation_/signals')({
  beforeLoad: requireSignedIn,
  pendingMs: 0,
  pendingMinMs: 0,
  staleTime: 0,
  gcTime: 0,
  validateSearch: publicationSignalsSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ params, deps, context, location, abortController }) => {
    const input = { boardId: params.id, ...deps };
    const read = await preparePublicationSignalsRead(context.queryClient, input, abortController.signal);
    return { ...read, input, locale: getLocale(), readNavigation: privateReaderRouteCoordinates(location) };
  },
  head: ({ match }) =>
    pageHead({ title: m.moderation_signals_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  pendingComponent: LoadingSignals,
  errorComponent: UnavailableSignals,
  component: BoardPublicationSignals,
});

function BoardPublicationSignals() {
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
  return (
    <PublicationSignalsView
      key={read.readerBinding?.id}
      {...read.input}
      page={page}
      isCurrent={current}
      canCommand={owner?.canCommand}
      prepareReview={captureReviewSender}
      onNavigate={(href) => void router.navigate({ href })}
      onRetry={() => {
        if (!owner || owner.canRecover()) void router.invalidate({ sync: true });
      }}
    />
  );
}

function captureReviewSender(): SendPublicationSignalReview {
  const headers = new Headers(csrfHeaders());
  return (data) => markBoardPublicationSignalReviewed({ data, headers });
}

const subscribeIdle = () => () => {};
const zero = () => 0;

function LoadingSignals() {
  const { id } = Route.useParams();
  return <PublicationSignalsView boardId={id} page={{ state: 'loading' }} />;
}

function UnavailableSignals() {
  const { id } = Route.useParams();
  const router = useRouter();
  return (
    <PublicationSignalsView
      boardId={id}
      page={{ state: 'unavailable' }}
      onRetry={() => void router.invalidate({ sync: true })}
    />
  );
}
