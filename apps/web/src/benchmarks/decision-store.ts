import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { syncChanged, useSyncEnabled } from '../account-sync';
import { m } from '../paraglide/messages.js';
import { decode, pairKey, persist, storageKey, type Sheet } from './decision-data';
import { decisionSync } from './decision-sync';

type State = { raw: string | null; sheets: Sheet[]; invalid?: boolean };

export function useDecisionStore(accountId: string | null) {
  const key = storageKey(accountId);
  const adapter = useMemo(() => decisionSync(accountId), [accountId]);
  const enabled = useSyncEnabled(adapter?.owner, 'benchmarks');
  const [state, setState] = useState<State>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  const lastRead = useRef<string | null | undefined>(undefined);
  const holds = useRef(0);
  const pending = useRef(false);

  const load = useCallback(() => {
    if (!mounted.current) return;
    pending.current = false;
    setError('');
    try {
      const raw = localStorage.getItem(key);
      lastRead.current = raw;
      if (raw === null) setState({ raw, sheets: [] });
      else {
        try {
          setState({ raw, sheets: decode(raw) });
        } catch {
          setState({ raw, sheets: [], invalid: true });
        }
      }
      // A received sheet can reuse the same report IDs with different evidence or targets.
      setRevision((value) => value + 1);
    } catch {
      setError(m.benchmark_sheet_storage());
    }
  }, [key]);

  const refresh = useCallback(() => {
    try {
      // The storage event and sync completion can describe the same write.
      if (lastRead.current === localStorage.getItem(key)) return;
    } catch {
      setError(m.benchmark_sheet_storage());
      return;
    }
    if (!holds.current) return load();
    pending.current = true;
    setError(m.benchmark_sheet_stale());
  }, [key, load]);

  // Keep the working copy and its original compare-and-set boundary until the editor closes.
  const hold = useCallback(() => {
    holds.current++;
    return () => {
      holds.current--;
      if (!holds.current && pending.current) load();
    };
  }, [load]);

  // The workspace is keyed by the session and address.
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    load();
    function changed(event: StorageEvent) {
      if (event.key === key || event.key === null) refresh();
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [key, load, refresh]);

  const sheets = state?.sheets ?? [];
  const sheet = sheets[0];
  async function write(next: Sheet[], signal?: AbortSignal) {
    if (!state) return false;
    const expected = state.raw;
    function commit() {
      if (!mounted.current || signal?.aborted) return false;
      if (localStorage.getItem(key) !== expected) {
        setError(m.benchmark_sheet_stale());
        return false;
      }
      const updated = persist(key, next);
      lastRead.current = updated.raw;
      setState(updated);
      setError('');
      return true;
    }
    try {
      const saved = navigator.locks ? await navigator.locks.request(key, commit) : commit();
      if (saved && adapter) syncChanged(adapter.owner, adapter.area);
      return saved;
    } catch {
      setError(m.benchmark_sheet_storage());
      return false;
    }
  }
  function current() {
    try {
      return !!state && localStorage.getItem(key) === state.raw;
    } catch {
      return false;
    }
  }
  function save(active: Sheet, signal?: AbortSignal) {
    return write([active, ...sheets.filter((s) => pairKey(s.pair) !== pairKey(active.pair))], signal);
  }
  function remove() {
    return write(sheets.slice(1));
  }
  return { state, sheets, sheet, error, save, remove, load, current, adapter, enabled, refresh, revision, hold };
}

export type DecisionStore = ReturnType<typeof useDecisionStore>;

export function useSheetReview({ hold }: DecisionStore, open: boolean) {
  useLayoutEffect(() => {
    if (open) return hold();
  }, [hold, open]);
}
