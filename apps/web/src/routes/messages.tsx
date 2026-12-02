import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useMatch } from '@tanstack/react-router';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { preparePrivatePage } from '../kernel/client';
import {
  invalidateMessagingAdmission,
  useMessagingAdmission,
  useMessagingAdmissionRecheck,
} from '../messaging/admission';
import { messagingSearch } from '../messaging/model';
import { MessagingWorkspace } from '../messaging/page';
import { browserMessagingPort } from '../messaging/port';
import { browserMessagingDeliveryPort } from '../messaging/realtime-port';
import { MessagingStatus } from '../messaging/status';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, sessionQuery, useSession } from '../session';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/messages')({
  validateSearch: messagingSearch,
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  head: ({ match }) =>
    pageHead({ title: m.nav_messages(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: MessagesRoutePage,
});

function MessagesRoutePage() {
  const search = Route.useSearch();
  const conversationId = useMatch({ from: '/messages/$conversationId', shouldThrow: false })?.params.conversationId;
  const session = useSession();
  const client = useQueryClient();
  const lifetime = browserObservation(client);
  const snapshot = useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getServerSnapshot);
  const observer =
    snapshot.state === 'signed-in' && snapshot.observation.subject === session.subject
      ? snapshot.observation
      : undefined;
  const credential = session.state === 'signed-in' ? session.csrfToken : null;
  const admission = useMessagingAdmission();
  const [closedViewer, setClosedViewer] = useState<number | null>(null);
  useMessagingAdmissionRecheck(!!observer);

  const port = useMemo(
    () => (observer && credential ? browserMessagingPort(observer.subject, credential) : null),
    [credential, observer],
  );
  const deliveryPort = useMemo(
    () => (observer && credential ? browserMessagingDeliveryPort(observer.subject, credential) : null),
    [credential, observer],
  );
  const subscribeDeliveryRetirement = useCallback(
    (retire: () => void) => {
      const check = () => {
        if (lifetime.getSnapshot() !== snapshot) retire();
      };
      const unsubscribe = lifetime.subscribeRetirement(check);
      check();
      return unsubscribe;
    },
    [lifetime, snapshot],
  );

  const recheck = useCallback(async () => {
    if (!observer || lifetime.getSnapshot() !== snapshot) return;
    setClosedViewer(observer.id);
    await Promise.allSettled([
      invalidateMessagingAdmission(client, observer),
      client.refetchQueries({ queryKey: sessionQuery.queryKey, exact: true }, { cancelRefetch: false }),
    ]);
  }, [client, lifetime, observer, snapshot]);

  const closed = useCallback(() => void recheck(), [recheck]);

  async function retryAdmission() {
    await recheck();
    if (lifetime.getSnapshot() === snapshot) setClosedViewer(null);
  }

  if (!observer || !port || admission !== 'available' || observer.id === closedViewer) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
        <h1 className="text-2xl font-semibold">{m.nav_messages()}</h1>
        <MessagingStatus
          state={
            observer?.id === closedViewer || admission === 'denied'
              ? 'denied'
              : admission === 'unavailable'
                ? 'unavailable'
                : 'pending'
          }
          {...(observer && (observer.id === closedViewer || admission === 'unavailable')
            ? { retry: retryAdmission }
            : {})}
        />
      </div>
    );
  }

  return (
    <MessagingWorkspace
      key={observer.id}
      conversationId={conversationId}
      search={search}
      port={port}
      deliveryPort={deliveryPort}
      subscribeDeliveryRetirement={subscribeDeliveryRetirement}
      locale={getLocale()}
      closed={closed}
    />
  );
}
