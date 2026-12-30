import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';

/** Device-specific reading controls are independent of the account's typography. */
export type ReadingLayout = {
  mode: 'scroll' | 'paged';
  columns: 1 | 2;
  margins: 'small' | 'medium' | 'large';
  theme: 'follow' | 'light' | 'warm' | 'dark';
  ink: 'default' | 'soft';
  weight: 'regular' | 'medium' | 'bold';
  progress: boolean;
  motion: boolean;
};

export const defaultReadingLayout: ReadingLayout = {
  mode: 'scroll',
  columns: 1,
  margins: 'medium',
  theme: 'follow',
  ink: 'default',
  weight: 'regular',
  progress: true,
  motion: true,
};

// Embedded previews may own their initial settings without reading or overwriting the browser's choices.
export const ReadingLayoutContext = createContext<Partial<ReadingLayout> | undefined>(undefined);

const flowKey = 'rezics.book-reader.flow.v1';

function readLayout(raw: string | null): ReadingLayout {
  if (!raw || raw.length > 512) return defaultReadingLayout;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return defaultReadingLayout;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return defaultReadingLayout;
  const row = data as Record<string, unknown>;
  if (row.version !== 1) return defaultReadingLayout;
  return {
    mode: row.mode === 'paged' ? 'paged' : 'scroll',
    columns: row.columns === 2 ? 2 : 1,
    margins: row.margins === 'small' || row.margins === 'large' ? row.margins : 'medium',
    theme: row.theme === 'light' || row.theme === 'warm' || row.theme === 'dark' ? row.theme : 'follow',
    ink: row.ink === 'soft' ? 'soft' : 'default',
    weight: row.weight === 'medium' || row.weight === 'bold' ? row.weight : 'regular',
    progress: row.progress !== false,
    motion: row.motion !== false,
  };
}

export function useBrowserLayout<T extends object>(
  key: string,
  defaults: T,
  parse: (raw: string | null) => T,
  initial?: Partial<T>,
) {
  const [display, update] = useState<T>(() => ({ ...defaults, ...initial }));
  const [storageAvailable, reportStorage] = useState(true);
  const current = useRef(display);
  const isolated = initial !== undefined;

  useLayoutEffect(() => {
    if (isolated) return;
    function load(event?: StorageEvent) {
      if (event?.key && event.key !== key) return;
      try {
        current.current = parse(window.localStorage.getItem(key));
        update(current.current);
        reportStorage(true);
      } catch {
        reportStorage(false);
      }
    }
    load();
    window.addEventListener('storage', load);
    return () => window.removeEventListener('storage', load);
  }, [isolated, key, parse]);

  function change(patch: Partial<T>) {
    current.current = { ...current.current, ...patch };
    update(current.current);
    if (isolated) return;
    try {
      window.localStorage.setItem(key, JSON.stringify({ version: 1, ...current.current }));
      reportStorage(true);
    } catch {
      reportStorage(false);
    }
  }

  return { display, change, storageAvailable };
}

export function useReadingLayout() {
  const initial = useContext(ReadingLayoutContext);
  const { display, change, storageAvailable } = useBrowserLayout(flowKey, defaultReadingLayout, readLayout, initial);
  return { layout: display, setLayout: change, layoutStorageAvailable: storageAvailable };
}
