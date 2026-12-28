import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { useAtlasSession } from './reader-session';
import { cloudGeneration, useExplorationCloud } from './cloud';
import { ProgressStore } from './progress-store';

let active: { identity: string; store: ProgressStore } | null = null;

function browserStore(identity: string, reader: string | null) {
  if (active?.identity === identity && active.store.account === reader) return active.store;
  let storage: Storage | null = null;
  try {
    storage = reader ? window.localStorage : window.sessionStorage;
  } catch {
    // A privacy setting can block even obtaining the storage object.
  }
  active = { identity, store: new ProgressStore(reader, storage) };
  return active.store;
}

const pending = () => null;
const inert = () => () => {};

export function useProgressSession(enabled = true) {
  const { identity, reader, ready, writable } = useAtlasSession();
  const cloud = useExplorationCloud();
  const store = useMemo(
    () => (enabled && ready && typeof window !== 'undefined' ? browserStore(identity, reader) : null),
    [enabled, ready, identity, reader],
  );
  const state = useSyncExternalStore<ReturnType<ProgressStore['snapshot']> | null>(
    store?.subscribe ?? inert,
    store?.snapshot ?? pending,
    pending,
  );
  useLayoutEffect(
    () =>
      store?.connect({
        async read() {
          const result = await cloud.read();
          return result && { ...result, writable: writable && result.writable };
        },
        write: cloud.write,
        generation: cloudGeneration,
      }),
    [store, cloud, writable],
  );
  return store && state ? { store, identity, ...state } : null;
}

export type ProgressSession = NonNullable<ReturnType<typeof useProgressSession>>;
