import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useEffectEvent, useLayoutEffect, useSyncExternalStore } from 'react';
import { browserObservation } from '../reader/lifetime';
import type { MemoReceipt } from './memo';

type Trip = {
  receipt: MemoReceipt;
  at: () => 'memo' | 'notebook' | undefined;
  back: () => void;
  close: () => void;
  subscribe: (listener: () => void) => () => void;
};

const trips = new WeakMap<AnyRouter, Trip>();
const inactive = () => undefined;
const unsubscribed = () => inactive;

// Only this deliberate push can carry a saved revision. Revisiting the same URL in
// another entry is a blank start. The reader's own return coordinate still owns list position.
function start(
  router: AnyRouter,
  client: QueryClient,
  locale: string,
  current: () => boolean,
  { memoId, revisionId, versionId }: MemoReceipt,
) {
  if (!current()) return;
  trips.get(router)?.close();
  const { history } = router;
  const { __TSR_key: source, __TSR_index: origin } = history.location.state;
  if (!source) return;
  const listeners = new Set<() => void>();
  const keys = [source];
  const stages = ['memo', 'notebook'] as const;
  const href = `/${locale}/knowledge/new?destination=notebook`;
  function at() {
    const { state } = history.location;
    const step = state.__TSR_index - origin;
    if (!keys[1]) return;
    if (trips.get(router) === trip && current() && state.__TSR_key && keys[step] === state.__TSR_key)
      return stages[step];
  }
  function close() {
    if (trips.get(router) !== trip) return;
    trips.delete(router);
    stopRoute();
    stopSession();
    stopExposure();
    window.removeEventListener('pagehide', close);
    for (const listener of listeners) lifetime.publish(listener);
    listeners.clear();
  }
  const trip: Trip = {
    receipt: { memoId, revisionId, versionId },
    at,
    back() {
      if (at() === 'notebook') history.back();
    },
    close,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  trips.set(router, trip);
  const lifetime = browserObservation(client);
  const stopSession = lifetime.subscribeRetirement(close);
  const stopExposure = lifetime.subscribeCache(({ query }) => {
    if (query.queryKey[0] === 'exposure' && !current()) close();
  });
  window.addEventListener('pagehide', close);
  const stopRoute = history.subscribe(({ location, action }) => {
    const { __TSR_key: key, __TSR_index: index } = location.state;
    const step = index - origin;
    if (action.type === 'PUSH' && key && !keys[1] && href === location.href && step === 1) {
      keys[step] = key;
    }
    if (!at()) close();
  });
  void router.navigate({ href }).finally(() => {
    if (!keys[1]) close();
  });
}

export function useMemoPassage() {
  const router = useRouter({ warn: false });
  const trip = router && trips.get(router);
  const stage = useSyncExternalStore(trip?.subscribe ?? unsubscribed, trip?.at ?? inactive, inactive);
  if (stage === 'notebook') return trip;
}

export function useMemoWriting(locale: string, current: () => boolean, reopen: (memoId: string) => void) {
  const router = useRouter();
  const client = useQueryClient();
  const onReturn = useEffectEvent(reopen);
  useLayoutEffect(() => {
    const trip = trips.get(router);
    if (trip?.at() !== 'memo') return;
    let active = true;
    queueMicrotask(() => {
      if (!active || trip.at() !== 'memo' || !current()) return;
      trip.close();
      onReturn(trip.receipt.memoId);
    });
    return () => {
      active = false;
    };
  }, [router, current]);
  return (memo: MemoReceipt) => start(router, client, locale, current, memo);
}
