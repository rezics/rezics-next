import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  failure,
  type Failure,
  type Location,
  type Project,
  type Snapshot,
  type TableLibrary,
} from './project-library';

function useAccountReturn(account: boolean) {
  const [offline, setOffline] = useState(false);
  const [generation, setGeneration] = useState(0);
  useLayoutEffect(() => {
    if (!account) return;
    setOffline(navigator.onLine === false);
    const disconnected = () => setOffline(true);
    const returned = () => {
      if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
      setOffline(false);
      setGeneration((n) => n + 1);
    };
    window.addEventListener('offline', disconnected);
    window.addEventListener('online', returned);
    document.addEventListener('visibilitychange', returned);
    return () => {
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('online', returned);
      document.removeEventListener('visibilitychange', returned);
    };
  }, [account]);
  return { offline: account && offline, generation };
}

// Only one revision can be in flight. If the user keeps working, send the newest snapshot next.
export function useProjectSave(
  library: TableLibrary,
  initial: Project | undefined,
  current: Snapshot,
  location: Location,
  refreshing: boolean,
) {
  const account = location === 'account';
  const { offline, generation } = useAccountReturn(account);
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState<Failure>();
  const [writing, setWriting] = useState(false);
  const flight = useRef<AbortController | null>(null);
  const attempted = useRef<Snapshot | undefined>(undefined);
  const checked = useRef(0);
  const [remote, setRemote] = useState<'changed' | 'removed'>();
  const { table, view, page } = current;
  const changed = !!saved && (table !== saved.table || (!account && (saved.view !== view || saved.page !== page)));
  const writable = !remote && library.can('revise');
  useLayoutEffect(
    () => () => {
      flight.current?.abort();
      flight.current = null;
    },
    [],
  );
  useEffect(() => {
    if (!saved || !changed || !writable || offline || error || flight.current) return;
    const controller = new AbortController();
    flight.current = controller;
    setWriting(true);
    const { signal } = controller;
    void library.save(saved.entry.name, { table, view, page }, signal, saved).then(
      (result) => {
        if (signal.aborted) return;
        flight.current = null;
        setWriting(false);
        attempted.current = undefined;
        setSaved(result);
      },
      (cause) => {
        if (signal.aborted) return;
        flight.current = null;
        setWriting(false);
        const reason = failure(cause);
        if (reason === 'uncertain') attempted.current = { table, view, page };
        setError(reason);
      },
    );
  }, [saved, changed, writable, offline, error, library, table, view, page]);

  // Only check this open account table on return. No polling, and no replacement of
  // an in-progress record, filters, a checked selection or the user's undo history.
  useEffect(() => {
    if (!account || !saved || offline || refreshing || writing || flight.current || remote) return;
    if (checked.current === generation) return;
    if (error === 'unavailable' && writable) {
      // Preparation failed before delivery. Send the latest applied table against the same saved head.
      checked.current = generation;
      setError(undefined);
      return;
    }
    if (error && error !== 'uncertain') return;
    const controller = new AbortController();
    const { signal } = controller;
    void library.open(saved.entry, signal).then(
      (latest) => {
        if (signal.aborted || flight.current) return;
        checked.current = generation;
        if (latest.entry.version === saved.entry.version) return;
        // A lost response can be confirmed by the exact intended content. A different
        // revision is never permission to replay the write against a new head.
        const sent = attempted.current;
        if (
          sent &&
          latest.entry.name === saved.entry.name &&
          JSON.stringify(sent.table) === JSON.stringify(latest.table)
        ) {
          attempted.current = undefined;
          setSaved({ ...sent, entry: latest.entry });
          setError(undefined);
        } else setRemote('changed');
      },
      (cause) => {
        if (signal.aborted || flight.current) return;
        checked.current = generation;
        if (failure(cause) === 'removed') setRemote('removed');
      },
    );
    return () => controller.abort();
  }, [account, saved, library, generation, offline, refreshing, error, writable, writing, remote]);
  return {
    changed,
    generation,
    offline,
    saving: writing || (!offline && !error && writable && changed),
    error: remote ?? error,
    remote,
    retry: () => setError(undefined),
    writable,
  };
}
export type ProjectSave = ReturnType<typeof useProjectSave>;
