import { FIC_PAGE_LIMIT, type FicItem } from '@rezics/operations/fic';
import { useEffect, useRef, useState } from 'react';
import { FicError, type FicShelf } from '../shelf';

const pageBudget = 25;

type Request<T> = {
  first?: string | undefined;
  initial: T;
  reduce: (previous: T, rows: FicItem[]) => T;
  enough?: (value: T) => boolean;
};
type Pass<T> = {
  shelf: FicShelf;
  request: Request<T>;
  value: T;
  scanned: number;
  cursor: string | undefined;
  status: 'running' | 'paused' | 'failed' | 'restart' | 'done';
};

// No whole-shelf cache. A cursor advances only after the page and its contribution are accepted together.
export function useScan<T>(shelf: FicShelf, request: Request<T> | undefined, visible = true) {
  const [progress, setProgress] = useState<Pass<T>>();
  const active = useRef(0);
  useEffect(() => {
    if (!request) {
      setProgress(undefined);
      return;
    }
    // An open version can retire and replace the shelf. Never scan the hidden page in the background.
    if (!visible) return;
    if (progress?.request === request && progress.shelf === shelf) {
      if (progress.status === 'running') void run(progress);
    } else {
      void run({ shelf, request, value: request.initial, scanned: 0, cursor: request.first, status: 'running' });
    }
    return () => {
      active.current++;
    };
  }, [shelf, request, visible]);

  async function run(start: Pass<T>) {
    const token = ++active.current;
    let pass: Pass<T> = { ...start, status: 'running' };
    const live = () => active.current === token && pass.shelf.isCurrent();
    if (!live()) return;
    setProgress(pass);
    const seen = new Set<string>();
    try {
      // One request at a time. Yield at the page budget, even when every page was empty.
      for (let i = 0; i < pageBudget; i++) {
        if (pass.cursor) seen.add(pass.cursor);
        const page = await pass.shelf.list({ limit: FIC_PAGE_LIMIT, ...(pass.cursor && { cursor: pass.cursor }) });
        if (!live()) return;
        if (page.next && seen.has(page.next)) throw new FicError('changed');
        const value = pass.request.reduce(pass.value, page.items);
        const done = !page.next || pass.request.enough?.(value);
        pass = {
          ...pass,
          value,
          cursor: page.next ?? undefined,
          scanned: pass.scanned + page.items.length,
          status: done ? 'done' : i + 1 === pageBudget ? 'paused' : 'running',
        };
        setProgress(pass);
        if (pass.status !== 'running') return;
      }
    } catch (error) {
      if (!live()) return;
      const restart =
        error instanceof FicError && (error.code === 'changed' || error.code === 'blocked' || error.code === 'invalid');
      setProgress({ ...pass, status: restart ? 'restart' : 'failed' });
    }
  }
  const pass =
    progress && progress.shelf === shelf && progress.request === request && shelf.isCurrent() ? progress : undefined;
  const pause = () => {
    if (pass?.status !== 'running') return;
    active.current++;
    setProgress({ ...pass, status: 'paused' });
  };
  const resume = () => {
    if (pass?.status === 'paused' || pass?.status === 'failed') void run(pass);
  };
  return { pass, pause, resume };
}
