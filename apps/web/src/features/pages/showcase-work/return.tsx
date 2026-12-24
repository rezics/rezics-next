import { QueryClientContext } from '@tanstack/react-query';
import { useCallback, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { addressLease, browserObservation, type BrowserObservationSnapshot } from '../../../session';
import type { WorkFranchiseReturn } from '../../catalogue/work-franchise-reading/navigation';
import { workFranchiseReturn } from '../../catalogue/work-franchise-reading/navigation';
import { subjectVisitReturn, workFranchiseReturnHref, workFranchiseRestartHref } from '../subject-visit-navigation';

export type WorkReturnFocus = {
  control: 'browse' | 'evidence';
  current: () => boolean;
  complete: () => void;
};

const noObservation = () => undefined;
const noSubscription = () => () => {};

/** Outer visit composition only. Native admission, row order and continuation stay with the supplied reader. */
export function useWorkRegionReturn({
  sources,
  descriptor,
  reader,
  currentHref,
  fallbackHref,
  locale,
  spoiler,
  preferences,
  release,
  revision,
}: {
  sources: readonly unknown[];
  descriptor: string;
  reader: string | null;
  currentHref?: string | undefined;
  fallbackHref: string;
  locale: string;
  spoiler: number | undefined;
  preferences: string | undefined;
  release: string;
  revision: number;
}) {
  const client = useContext(QueryClientContext);
  const store = client ? browserObservation(client) : undefined;
  const origin = workFranchiseReturnHref(currentHref, fallbackHref, locale);
  const address = origin.split('#')[0]!;
  const identity = JSON.stringify([descriptor, address, locale, release, revision]);
  const previous = useRef<
    | {
        sources: readonly unknown[];
        identity: string;
        preferences: string | undefined;
        store: typeof store;
        observation: BrowserObservationSnapshot | undefined;
        serial: number;
        lease: ReturnType<typeof addressLease>;
      }
    | undefined
  >(undefined);
  const retiredSources = useRef(new WeakSet<object>());
  const source = sources.at(-1) ?? sources[0];
  const objectSource = source !== null && typeof source === 'object' ? source : undefined;
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!store) return noSubscription();
      // A session may resolve after subscription. Bind that first observation in-stack,
      // before React can coalesce it with a subsequent reader or credential change.
      const observe = () => {
        const binding = previous.current;
        if (!binding || binding.store !== store) return;
        const next = store.getSnapshot();
        if (binding.observation === next) return;
        if (binding.observation?.state === 'unknown' || binding.observation?.state === 'inactive')
          binding.observation = next;
        else binding.lease.retire();
      };
      const detach = store.subscribeRetirement(observe);
      observe();
      const stop = store.subscribe(notify);
      return () => {
        detach();
        stop();
      };
    },
    [store],
  );
  const observation = useSyncExternalStore(
    subscribe,
    store?.getSnapshot ?? noObservation,
    store?.getServerSnapshot ?? noObservation,
  );
  const old = previous.current;
  if (!old || old.sources.length !== sources.length || sources.some((source, index) => source !== old.sources[index])) {
    old?.lease.retire();
    const oldSource = old?.sources.at(-1) ?? old?.sources[0];
    if (oldSource !== null && typeof oldSource === 'object') retiredSources.current.add(oldSource);
    previous.current = {
      sources: [...sources],
      identity,
      preferences,
      store,
      observation,
      serial: (old?.serial ?? 0) + 1,
      lease: addressLease(() => {
        const current = store?.getSnapshot();
        if (current !== previous.current?.observation) return false;
        if (reader === null) return true;
        return current?.state === 'signed-in'
          ? current.observation.subject === reader
          : current?.state !== 'signed-out';
      }),
    };
  }
  const binding = previous.current!;
  // The first actual setting prepares this reading without replacing its source or callbacks.
  // Once bound, a different actual value retires it permanently, including A/B/A.
  if (binding.preferences === undefined) binding.preferences = preferences;
  if (
    (objectSource && retiredSources.current.has(objectSource)) ||
    binding.identity !== identity ||
    (preferences !== undefined && binding.preferences !== preferences) ||
    binding.store !== store ||
    binding.observation !== observation
  )
    binding.lease.retire();
  const current = () => binding.lease.current();
  const available = current();
  const [missing, setMissing] = useState(false);
  const visit = useRef({ href: currentHref, binding, consumed: !available });
  if (visit.current.href !== currentHref) {
    visit.current = { href: currentHref, binding, consumed: !available };
  } else if (visit.current.binding !== binding || !available) {
    // An address belongs to the reading on which it arrived, including an already retired reading.
    // Equal replacement can render current rows, but cannot inherit an unconsumed focus request.
    visit.current.consumed = true;
  }
  const accepted = subjectVisitReturn(currentHref, locale);
  const acceptedUrl = accepted ? new URL(accepted, 'https://rezics.invalid') : undefined;
  const selection =
    acceptedUrl?.pathname.split('/')[3] === new URL(origin, 'https://rezics.invalid').pathname.split('/')[3]
      ? workFranchiseReturn(acceptedUrl!.hash)
      : undefined;
  const expected =
    selection &&
    selection.spoiler === spoiler &&
    (selection.release === undefined || selection.release === release) &&
    (selection.revision === undefined || selection.revision === revision);
  const pending = available && spoiler !== undefined && !visit.current.consumed && selection !== undefined;
  const restored = useRef(false);
  restored.current = false;
  const heading = useRef<HTMLHeadingElement>(null);
  const focusFor = (stream: string, node: string, statement: string, holder: string): WorkReturnFocus | undefined => {
    if (
      !pending ||
      !expected ||
      !selection.statement ||
      selection.stream !== stream ||
      (selection.node !== undefined && selection.node !== node) ||
      selection.statement !== statement ||
      selection.holder !== holder
    )
      return;
    return {
      control: selection.focus ?? 'browse',
      current: () => mounted.current && previous.current === binding && current(),
      complete() {
        restored.current = true;
        visit.current.consumed = true;
      },
    };
  };
  const streamFocusFor = (stream: string, node: string) => (element: HTMLHeadingElement | null) => {
    if (
      element &&
      pending &&
      expected &&
      !selection.statement &&
      selection.stream === stream &&
      (selection.node === undefined || selection.node === node) &&
      current()
    ) {
      element.focus({ preventScroll: true });
      restored.current = true;
      visit.current.consumed = true;
    }
  };
  useLayoutEffect(() => {
    if (!pending) return;
    visit.current.consumed = true;
    if (!restored.current) {
      setMissing(true);
      heading.current?.focus({ preventScroll: true });
    } else setMissing(false);
  });
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const returnToFor = (selection: Omit<WorkFranchiseReturn, 'spoiler' | 'release' | 'revision'>) =>
    workFranchiseReturnHref(currentHref, fallbackHref, locale, {
      ...selection,
      spoiler: spoiler ?? 0,
      release,
      revision,
    });
  return {
    available,
    key: String(binding.serial),
    current,
    heading,
    missing,
    focusFor,
    streamFocusFor,
    returnToFor,
    restartHref: workFranchiseRestartHref(origin, locale),
  };
}
