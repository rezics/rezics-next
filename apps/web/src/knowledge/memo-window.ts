import { useEffect, useRef, useState } from 'react';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readWithin } from '../kernel/read-deadline';
import type { MemoList, MemoPage, MemoTopic } from './memo';
import type { MemoPosition } from './memo-return';
import type { MemoOperations } from './memo-workspace';

type Window = {
  request: MemoPosition;
  revision: number;
  position: MemoPosition;
  examined: number;
  result: MemoPage | 'searching' | 'paused' | 'retry' | 'stale';
};

/** A displayed page can skip empty windows, never a match. Keep the exact window for edits and retries. */
export function useMemoWindow(
  request: MemoPosition,
  revision: number,
  operations: Pick<MemoOperations, 'current' | 'read'>,
  kind: MemoList['kind'],
  historyId: string | undefined,
  scan: boolean,
  topic?: MemoTopic,
  unavailable?: () => void,
) {
  const [loaded, setLoaded] = useState<Window>();
  const last = useRef<Window | undefined>(undefined);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const visit = new AbortController();
    controller.current = visit;
    const { alsoTag, ...filters } = request.filters;
    const required = kind === 'search' ? alsoTag?.toLowerCase() : undefined;
    const list: MemoList = historyId
      ? { kind: 'history', memoId: historyId }
      : kind === 'search'
        ? { kind, filters, ...(topic && { topic }) }
        : { kind: kind === 'trashed' ? 'trashed' : 'active' };
    let position = last.current?.request === request ? last.current.position : request;
    let examined = position.resume?.examined ?? 0;
    const current = () => !visit.signal.aborted && operations.current();
    function show(result: Window['result']) {
      const value = { request, revision, position, examined, result };
      last.current = value;
      setLoaded(value);
    }
    async function read() {
      const seen = new Set(request.trail.prior);
      const limit = scan ? 8 - (position.resume?.windows ?? 0) : 1;
      for (let step = 1; step <= limit && current(); step++) {
        if (scan) show('searching');
        if (step > 1) {
          await nextVisibleRead(visit.signal).catch(() => {});
          if (!current()) return;
        }
        const cursor = position.resume?.cursor ?? position.cursor;
        seen.add(cursor);
        const query = { ...list, ...(cursor ? { cursor } : {}) };
        const result = scan
          ? await readWithin((signal) => operations.read(query, signal), visit.signal, 20_000).catch(() => ({
              state: 'unavailable' as const,
            }))
          : await operations.read(query);
        if (!current()) return;
        if (topic && result.state === 'missing') unavailable?.();
        if (result.state !== 'page')
          return show(result.state === 'stale' || result.state === 'missing' ? 'stale' : 'retry');
        const page = result.page;
        if (!scan) return show(page);
        if (page.next && (!page.examined || seen.has(page.next))) return show('stale');
        examined += page.examined ?? 0;
        // Only admitted summaries reach this point. A full native page can still have zero matches.
        const items = required
          ? page.items.filter((item) => 'tags' in item && item.tags.some((tag) => tag.toLowerCase() === required))
          : page.items;
        if (items.length || !page.next || step === limit) return show({ ...page, items, examined });
        position = {
          ...request,
          resume: { cursor: page.next, examined, windows: (position.resume?.windows ?? 0) + 1 },
        };
      }
    }
    void read();
    return () => visit.abort();
  }, [request, revision, operations, kind, historyId, scan, topic, unavailable]);

  const active = loaded?.request === request && loaded.revision === revision ? loaded : undefined;
  function pause() {
    const pending = last.current;
    if (pending?.request !== request || pending.result !== 'searching' || !operations.current()) return;
    controller.current?.abort();
    setLoaded({ ...pending, result: 'paused' });
  }
  return { active, pause };
}
