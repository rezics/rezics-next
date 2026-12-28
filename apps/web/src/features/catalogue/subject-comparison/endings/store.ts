import { useBlocker } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { SyncCapacityError, syncChanged } from '../../../../account-sync';
import { useLocaleDeparture } from '../../../../router-departure';
import { subjectId, type ComparisonSearch } from '../address';
import { readEntry } from '../lookup';
import type { ComparisonRecord } from '../model';
import { useReadingSuspension } from '../picker';
import type { Labels } from './copy';
import { limits, newCandidate, newShelf, readShelf, type Candidate, type Shelf } from './model';
import { endingArea, reconcileShelf, shelfKey, writeShelf } from './sync';

type State = {
  initial: Shelf;
  draft: Shelf;
  raw: string | null;
  seeded?: boolean;
  invalid?: boolean;
  previous?: Shelf | undefined;
};
type Titles = Record<string, ComparisonRecord | null>;

function open(key: string, search: ComparisonSearch, t: Labels) {
  let draft = newShelf();
  let raw: string | null = null;
  let error = '';
  let invalid = false;
  try {
    raw = localStorage.getItem(key);
    if (raw !== null) draft = readShelf(raw);
  } catch {
    error = t.storage;
    invalid = raw !== null;
  }
  const count = draft.titles.length;
  for (const id of [search.left, search.right]) {
    if (!id || draft.titles.some((item) => item.id === id)) continue;
    if (draft.titles.length === limits.titles) error ||= t.capacity;
    else draft.titles.push(newCandidate(id, draft.titles));
  }
  return { state: { initial: draft, draft, raw, invalid, seeded: count !== draft.titles.length }, error };
}

export function useShelf(owner: string | null, search: ComparisonSearch, t: Labels, current: () => boolean) {
  const key = shelfKey(owner);
  const [state, setState] = useState<State>();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [collision, setCollision] = useState<string | null>();
  const [generation, restart] = useReducer((n) => n + 1, 0);
  const [observation, refresh] = useReducer((n) => n + 1, 0);
  const modified = state?.draft !== state?.initial;
  const dirty = modified || !!state?.seeded;
  const warn = modified || editing;
  const live = useRef(state);
  useLayoutEffect(() => {
    live.current = editing ? undefined : state;
    return () => {
      live.current = undefined;
    };
  }, [state, editing]);

  function reopen() {
    if (!current()) return;
    const next = open(key, search, t);
    if (state && next.error === t.storage) return setError(t.storage);
    setState(next.state);
    setEditing(false);
    setCollision(undefined);
    setError(next.error);
    restart();
  }
  // Each remote batch and storage event reopens only a clean shelf. Keep the editor and its undo point intact.
  const observe = useEffectEvent(() => {
    if (saving || !current()) return;
    if (!state) return reopen();
    try {
      const raw = localStorage.getItem(key);
      if (raw === state.raw) {
        if (collision !== undefined || error === t.changed) {
          setCollision(undefined);
          setError('');
        }
        return;
      }
      if (warn || state.previous) {
        if (collision !== raw && error !== t.capacity && error !== t.storage) {
          setCollision(undefined);
          setError(t.changed);
        }
      } else reopen();
    } catch {
      setError(t.storage);
    }
  });
  useEffect(() => {
    observe();
  }, [key, observation, saving, warn]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === key || event.key === null) refresh();
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [key]);
  const leavingLocale = useLocaleDeparture();
  const blocker = useBlocker({
    withResolver: true,
    enableBeforeUnload: warn,
    shouldBlockFn: ({ next, current: from }) => {
      if (!current() || !warn) return false;
      const to = next.search as ComparisonSearch;
      if (
        !leavingLocale() &&
        next.pathname === from.pathname &&
        to.story &&
        to.left === search.left &&
        to.right === search.right
      )
        return false;
      return true;
    },
  });
  function change(next: Shelf) {
    if (!current() || !state) return;
    setCollision(undefined);
    if (error === t.capacity) setError('');
    if (error === t.conflict) setError(t.changed);
    setState({ ...state, previous: state.draft, draft: next });
  }
  function put(row: Candidate) {
    if (!state) return;
    const { draft } = state;
    const index = draft.titles.findIndex((item) => item.id === row.id);
    if (index === -1 && draft.titles.length >= limits.titles) return setError(t.capacity);
    const titles = [...draft.titles];
    titles[index === -1 ? titles.length : index] = row;
    change({ ...draft, titles });
  }
  async function save(clear = false, replace = false) {
    if (!current() || !state || saving || editing) return;
    const snapshot = state;
    function commit() {
      if (!current() || live.current !== snapshot) return false;
      const latest = localStorage.getItem(key);
      const changed = latest !== snapshot.raw;
      if ((changed && clear) || (replace && latest !== collision)) {
        setCollision(undefined);
        setError(t.changed);
        return false;
      }
      const draft = clear
        ? newShelf()
        : changed
          ? reconcileShelf(snapshot.raw, snapshot.draft, latest, replace)
          : readShelf(JSON.stringify(snapshot.draft));
      if (!draft) {
        setCollision(latest);
        setError(t.conflict);
        return false;
      }
      const raw = clear ? null : JSON.stringify(draft);
      if (raw && raw.length > limits.shelf) throw new SyncCapacityError();
      if (!writeShelf(key, raw)) {
        setError(t.changed);
        return false;
      }
      setState({ initial: draft, draft, raw });
      setCollision(undefined);
      if (changed || clear) restart();
      setError('');
      return true;
    }
    setSaving(true);
    try {
      const saved = owner && navigator.locks ? await navigator.locks.request(key, commit) : commit();
      if (saved && owner && subjectId.test(owner)) syncChanged(owner, endingArea);
    } catch (error) {
      setError(error instanceof SyncCapacityError ? t.capacity : t.storage);
    } finally {
      setSaving(false);
    }
  }
  return {
    state,
    generation,
    saving,
    refresh,
    reopen,
    conflict: collision !== undefined,
    error,
    dirty,
    change,
    put,
    setEditing,
    save,
    blocker,
    undo: () => {
      if (state?.previous && current()) {
        setCollision(undefined);
        if (error === t.conflict) setError(t.changed);
        setState({ ...state, draft: state.previous, previous: undefined });
      }
    },
  };
}

// Re-read each selected public identity before using the independently authored notes about it.
export function useTitles(titles: Candidate[], locale: string, current: () => boolean, conceal: () => void) {
  const [records, setRecords] = useState<Titles>({});
  const [paused, setPaused] = useState(() => typeof document !== 'undefined' && document.hidden);
  const reads = useRef(new Map<string, AbortController>()).current;
  function reset() {
    for (const controller of reads.values()) controller.abort();
    reads.clear();
    setRecords({});
    conceal();
  }
  useReadingSuspension(
    () => {
      reset();
      setPaused(true);
    },
    () => setPaused(false),
  );
  function retry(id: string) {
    if (paused || !current()) return;
    reads.get(id)?.abort();
    const request = new AbortController();
    reads.set(id, request);
    setRecords((old) => {
      const next = { ...old };
      delete next[id];
      return next;
    });
    void readEntry(id, locale, request.signal)
      .catch(() => null)
      .then((record) => {
        if (!request.signal.aborted && current())
          setRecords((old) => ({ ...old, [id]: record?.id === id ? record : null }));
      });
  }
  const sync = useEffectEvent(() => {
    const ids = new Set(titles.map((row) => row.id));
    for (const [id, controller] of reads) {
      if (ids.has(id)) continue;
      controller.abort();
      reads.delete(id);
      setRecords((old) => {
        const next = { ...old };
        delete next[id];
        return next;
      });
    }
    if (!paused) for (const id of ids) if (!reads.has(id)) retry(id);
  });
  const selection = titles.map((row) => row.id).join('.');
  useEffect(() => {
    sync();
  }, [selection, paused]);
  useEffect(
    () => () => {
      for (const controller of reads.values()) controller.abort();
      reads.clear();
    },
    [reads],
  );
  return { records, paused, retry };
}
