import { useBlocker } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocaleDeparture } from '../../../../router-departure';
import type { ComparisonSearch } from '../address';
import { readEntry } from '../lookup';
import type { ComparisonRecord } from '../model';
import { useReadingSuspension } from '../picker';
import type { Labels } from './copy';
import { limits, newShelf, readShelf, type Candidate, type Shelf } from './model';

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
    else draft.titles.push({ id, active: 0, editions: [] });
  }
  return { state: { initial: draft, draft, raw, invalid, seeded: count !== draft.titles.length }, error };
}

export function useShelf(owner: string | null, search: ComparisonSearch, t: Labels, current: () => boolean) {
  const key = 'rezics.endings.v1:' + (owner ?? 'guest');
  const [state, setState] = useState<State>();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const load = useEffectEvent(() => {
    const next = open(key, search, t);
    setState(next.state);
    setError(next.error);
  });
  useEffect(() => {
    load();
  }, [key]);
  const modified = state?.draft !== state?.initial;
  const dirty = modified || !!state?.seeded;
  const warn = modified || editing;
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
    if (error === t.capacity) setError('');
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
  function save(clear = false) {
    if (!current() || !state) return;
    try {
      if (localStorage.getItem(key) !== state.raw) return setError(t.stale);
      if (clear) {
        localStorage.removeItem(key);
        const draft = newShelf();
        setState({ initial: draft, draft, raw: null });
      } else {
        const draft = readShelf(JSON.stringify(state.draft));
        const raw = JSON.stringify(draft);
        localStorage.setItem(key, raw);
        if (localStorage.getItem(key) !== raw) return setError(t.stale);
        setState({ initial: draft, draft, raw });
      }
      setError('');
    } catch {
      setError(t.storage);
    }
  }
  return {
    state,
    error,
    dirty,
    change,
    put,
    setEditing,
    save,
    blocker,
    undo: () => {
      if (state?.previous && current()) setState({ ...state, draft: state.previous, previous: undefined });
    },
  };
}

// Re-read each selected public identity before using the independently authored notes about it.
export function useTitles(titles: Candidate[], locale: string, current: () => boolean, conceal: () => void) {
  const [records, setRecords] = useState<Titles>({});
  const [paused, setPaused] = useState(false);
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
