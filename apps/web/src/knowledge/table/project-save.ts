import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { failure, type Failure, type Project, type Snapshot, type TableLibrary } from './project-library';

// Only one revision can be in flight. If the user keeps working, send the newest snapshot next.
export function useProjectSave(
  library: TableLibrary,
  initial: Project | undefined,
  current: Snapshot,
  rememberView: boolean,
) {
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState<Failure>();
  const [writing, setWriting] = useState(false);
  const flight = useRef<AbortController | null>(null);
  const { table, view, page } = current;
  const changed = !!saved && (table !== saved.table || (rememberView && (saved.view !== view || saved.page !== page)));
  const writable = library.can('revise');
  useLayoutEffect(
    () => () => {
      flight.current?.abort();
      flight.current = null;
    },
    [],
  );
  useEffect(() => {
    if (!saved || !changed || !writable || error || flight.current) return;
    const controller = new AbortController();
    flight.current = controller;
    setWriting(true);
    const { signal } = controller;
    void library.save(saved.entry.name, { table, view, page }, signal, saved.entry).then(
      (result) => {
        if (signal.aborted) return;
        flight.current = null;
        setWriting(false);
        setSaved(result);
      },
      (cause) => {
        if (signal.aborted) return;
        flight.current = null;
        setWriting(false);
        setError(failure(cause));
      },
    );
  }, [saved, changed, writable, error, library, table, view, page]);
  return {
    changed,
    saving: !error && writable && (changed || writing),
    error,
    retry: () => setError(undefined),
    writable,
  };
}
export type ProjectSave = ReturnType<typeof useProjectSave>;
