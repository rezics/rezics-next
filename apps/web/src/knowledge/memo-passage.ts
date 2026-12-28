import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect } from 'react';
import { browserObservation } from '../reader/lifetime';
import type { MemoReceipt } from './memo';

type Trip = {
  receipt: MemoReceipt;
  at: () => 'memo' | 'subject' | 'notebook' | undefined;
  choose: (subjectId: string) => void;
  back: () => void;
  close: () => void;
};

const trips = new WeakMap<AnyRouter, Trip>();

// Only these two deliberate pushes can carry a saved revision. Revisiting the same URL in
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
  const origin = history.location.state;
  if (!origin.__TSR_key) return;
  const keys = [origin.__TSR_key];
  const stages = ['memo', 'subject', 'notebook'] as const;
  let expected: string | undefined;
  function at() {
    const { state } = history.location;
    const step = state.__TSR_index - origin.__TSR_index;
    if (!keys[1]) return;
    if (trips.get(router) === trip && current() && state.__TSR_key && keys[step] === state.__TSR_key)
      return stages[step];
  }
  function push(search: string) {
    const href = `/${locale}/knowledge/new?${search}`;
    expected = href;
    void router.navigate({ href }).finally(() => {
      if (expected === href) close();
    });
  }
  function close() {
    if (trips.get(router) !== trip) return;
    trips.delete(router);
    stopRoute();
    stopSession();
    stopExposure();
    window.removeEventListener('pagehide', close);
  }
  const trip: Trip = {
    receipt: { memoId, revisionId, versionId },
    at,
    choose(subjectId) {
      if (at() === 'subject') push(new URLSearchParams({ subjectId }).toString());
    },
    back() {
      const stage = at();
      if (stage === 'subject') history.back();
      if (stage === 'notebook') history.go(-2);
    },
    close,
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
    const step = index - origin.__TSR_index;
    if (action.type === 'PUSH' && key && expected === location.href && (step === 1 || step === 2)) {
      keys[step] = key;
      expected = undefined;
    }
    if (!at()) close();
  });
  push('destination=notebook');
}

export function useMemoPassage() {
  const router = useRouter({ warn: false });
  const trip = router && trips.get(router);
  const stage = trip?.at();
  if (stage === 'subject' || stage === 'notebook') return trip;
}

export function useMemoWriting(locale: string, current: () => boolean, reopen: (memoId: string) => void) {
  const router = useRouter();
  const client = useQueryClient();
  useLayoutEffect(() => {
    const trip = trips.get(router);
    if (trip?.at() !== 'memo') return;
    let active = true;
    queueMicrotask(() => {
      if (!active || trip.at() !== 'memo' || !current()) return;
      trip.close();
      reopen(trip.receipt.memoId);
    });
    return () => {
      active = false;
    };
  }, [router, current, reopen]);
  return (memo: MemoReceipt) => start(router, client, locale, current, memo);
}
