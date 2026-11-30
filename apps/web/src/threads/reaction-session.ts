import type { QueryClient } from '@tanstack/react-query';
import type { useSession } from '../session/query';
import { browserObservation, sessionQueryKey } from '../reader/lifetime/index';

type Session = ReturnType<typeof useSession>;

function watchSession(client: QueryClient) {
  const state = () => client.getQueryState<Session>(sessionQueryKey);
  const listeners = new Set<() => void>();
  const observation = browserObservation(client);
  let stop: (() => void) | undefined;
  const initial = state();
  let status = initial?.status;
  let sessionState = initial?.data?.state;
  let subject = initial?.data?.subject ?? null;
  let csrfToken = initial?.data?.csrfToken ?? null;
  let revision = 0;
  let publishedRevision = revision;

  function reconcile(replaced = false) {
    const next = state();
    if (
      replaced ||
      status !== next?.status ||
      sessionState !== next?.data?.state ||
      subject !== (next?.data?.subject ?? null) ||
      csrfToken !== (next?.data?.csrfToken ?? null)
    ) {
      revision++;
      status = next?.status;
      sessionState = next?.data?.state;
      subject = next?.data?.subject ?? null;
      csrfToken = next?.data?.csrfToken ?? null;
    }
    return revision;
  }

  return {
    read: () => state()?.data,
    healthy: () => state()?.status === 'success',
    snapshot: () => reconcile(),
    subscribe(listener: () => void) {
      let active = true;
      const notify = () => {
        if (active) listener();
      };
      listeners.add(notify);
      stop ??= observation.subscribeCache((event) => {
        if (event.query.queryKey.length !== 1 || event.query.queryKey[0] !== sessionQueryKey[0]) return;
        const action = event.type === 'updated' ? event.action.type : undefined;
        if (event.type !== 'added' && event.type !== 'removed' && action !== 'success' && action !== 'error') return;
        // A successful replacement retires an action even if structural sharing kept the same data.
        reconcile(action === 'success');
        // A synchronous guard may already have sampled this transition before the cache callback.
        if (revision === publishedRevision) return;
        publishedRevision = revision;
        for (const publish of listeners) observation.publish(publish);
      });
      return () => {
        active = false;
        listeners.delete(notify);
        if (!listeners.size) {
          stop?.();
          stop = undefined;
          publishedRevision = revision;
        }
      };
    },
  };
}

const watched = new WeakMap<QueryClient, ReturnType<typeof watchSession>>();
const zero = () => 0;
const absent = {
  read: () => undefined,
  healthy: () => false,
  snapshot: zero,
  serverSnapshot: zero,
  subscribe: (_notify: () => void) => () => {},
};

/** All mounted reaction controls observe one session transition. Each new control starts at its own revision zero. */
export function observeReactionSession(client: QueryClient | undefined) {
  if (!client) return absent;
  let source = watched.get(client);
  if (!source) {
    source = watchSession(client);
    watched.set(client, source);
  }
  const baseline = source.snapshot();
  const current = source;
  return {
    read: current.read,
    healthy: current.healthy,
    snapshot: () => current.snapshot() - baseline,
    serverSnapshot: zero,
    subscribe: current.subscribe,
  };
}
