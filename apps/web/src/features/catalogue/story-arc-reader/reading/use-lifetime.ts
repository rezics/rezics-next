import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { browserObservation } from '../../../../session';
import { addressLease } from '../../../../session';

/** Domain identity stays in this mount; the installed browser store owns cache observation. */
export function useArcLifetime(input: {
  source: object | string;
  descriptor: string;
  reader: string | null;
  settings: string | null;
}) {
  const client = useContext(QueryClientContext);
  const observation = useMemo(() => {
    const store = client ? browserObservation(client) : undefined;
    let revision = 0;
    let previous = '';
    const snapshot = () => {
      const session = client?.getQueryState(['session']);
      const exposure = client?.getQueryState(['exposure', 'viewer']);
      const reader = store?.getSnapshot();
      const scopedExposure =
        reader?.state === 'signed-in'
          ? client?.getQueryState(['exposure', 'viewer', reader.observation.subject, reader.observation.id])
          : undefined;
      const next = JSON.stringify([
        session?.status,
        session?.fetchStatus,
        session?.isInvalidated,
        session?.dataUpdateCount,
        session?.errorUpdateCount,
        exposure?.status,
        exposure?.dataUpdateCount,
        exposure?.errorUpdateCount,
        scopedExposure?.status,
        scopedExposure?.dataUpdateCount,
        scopedExposure?.errorUpdateCount,
        scopedExposure?.isInvalidated,
        store?.getSnapshot(),
      ]);
      if (next !== previous) {
        previous = next;
        revision++;
      }
      return revision;
    };
    const subscribe = (notify: () => void) => {
      if (!store) return () => {};
      let active = true;
      const publish = () => {
        if (active) notify();
      };
      // Record every authority transition immediately, publish to React outside cache creation.
      const stop = store.subscribeCache(({ query }) => {
        const [kind, scope] = query.queryKey;
        if (kind !== 'session' && !(kind === 'exposure' && scope === 'viewer')) return;
        const before = revision;
        if (snapshot() !== before) store.publish(publish);
      });
      return () => {
        active = false;
        stop();
      };
    };
    return { store, snapshot, subscribe, server: () => 0 };
  }, [client]);
  const revision = useSyncExternalStore(observation.subscribe, observation.snapshot, observation.server);
  const mounted = useRef(false);
  const makeBinding = (generation: number) => {
    const state = observation.store?.getSnapshot();
    const admitted =
      input.reader === null || (state?.state === 'signed-in' && state.observation.subject === input.reader);
    const lease = addressLease(() => admitted && observation.snapshot() === revision);
    const ready = !observation.store || state?.state === 'signed-in' || state?.state === 'signed-out';
    return { ...input, observation, revision, lease, generation, ready, retired: ready && !admitted };
  };
  const [binding, setBinding] = useState(() => makeBinding(0));
  if (binding.source !== input.source) {
    binding.lease.retire();
    setBinding(makeBinding(binding.generation + 1));
  } else if (!binding.ready && binding.revision !== revision) {
    binding.lease.retire();
    setBinding(makeBinding(binding.generation));
  } else if (
    !binding.retired &&
    (binding.descriptor !== input.descriptor ||
      binding.reader !== input.reader ||
      (binding.settings !== null && binding.settings !== input.settings) ||
      binding.observation !== observation ||
      binding.revision !== revision)
  ) {
    binding.lease.retire();
    setBinding({ ...binding, retired: true, generation: binding.generation + 1 });
  } else if (!binding.retired && binding.settings === null && input.settings !== null) {
    // Display preparation has no native operand: retain the lease, pending reads and mounted windows.
    setBinding({ ...binding, settings: input.settings });
  }
  useLayoutEffect(() => {
    mounted.current = true;
    const depart = () => {
      binding.lease.retire();
      setBinding((value) => ({ ...value, retired: true, generation: value.generation + 1 }));
    };
    window.addEventListener('pagehide', depart);
    window.addEventListener('popstate', depart);
    return () => {
      mounted.current = false;
      binding.lease.retire();
      window.removeEventListener('pagehide', depart);
      window.removeEventListener('popstate', depart);
    };
  }, [binding.lease]);
  // Do not probe a lease during render before the mount's layout effect admits it.
  return {
    available: binding.ready && !binding.retired,
    key: String(binding.generation),
    current: () => mounted.current && binding.lease.current(),
  };
}
