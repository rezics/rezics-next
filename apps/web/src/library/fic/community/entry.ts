import type { FicDisclosure } from '@rezics/operations/fic-post';
import { useEffect, useRef, useState } from 'react';
import { getLocale } from '../../../paraglide/runtime.js';
import { csrfHeaders } from '../../../session/browser-state';
import { readFicEntry, type Entry } from './actions';

export function useEntry(
  { viewer, isCurrent, postId }: { viewer: string; isCurrent: () => boolean; postId: string },
  retired = false,
  onClear?: () => void,
  initialCard = true,
) {
  const locale = getLocale();
  const [entry, setEntry] = useState<Entry>();
  const [error, setError] = useState<'changed' | 'unavailable'>();
  const retire = useRef(onClear);
  retire.current = onClear;
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const current = useRef(isCurrent);
  current.current = isCurrent;
  const [version, reload] = useState(0);
  function refresh() {
    clear();
    reload((value) => value + 1);
  }
  function clear() {
    controller.current?.abort();
    setEntry(undefined);
    retire.current?.();
    setError(undefined);
    setBusy(false);
  }

  async function read(query: FicDisclosure) {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    const live = () => !request.signal.aborted && current.current();
    if (!live()) return;
    setBusy(true);
    setError(undefined);
    const result = await readFicEntry({
      data: { viewer, locale, postId, query },
      headers: csrfHeaders(),
      signal: request.signal,
    }).catch(() => null);
    if (!live()) return;
    setBusy(false);
    if (!result) {
      setEntry(undefined);
      setError(query.view === 'card' ? 'unavailable' : 'changed');
      return;
    }
    if (query.view === 'remark') {
      // A later message has its own disclosure and can only join the exact open version.
      if (
        !entry?.post.words ||
        entry.post.revisionId !== result.post.revisionId ||
        !result.post.remark ||
        entry.post.remarkAfter !== result.post.remark.after
      ) {
        setEntry(undefined);
        setError('changed');
        return;
      }
      setEntry({ ...entry, group: result.group, post: { ...entry.post, remark: result.post.remark } });
    } else setEntry(result);
  }

  function cover() {
    // Leave a reader's private form mounted while immediately dropping both disclosures.
    setEntry((before) => {
      if (!before) return;
      const { words: _words, remark: _remark, remarkAfter: _after, ...post } = before.post;
      return { ...before, post, subjects: [], recipient: null, parentChanged: false };
    });
    void read({ view: 'card' });
  }

  useEffect(() => {
    if (retired) return;
    function update() {
      clear();
      if (initialCard && document.visibilityState !== 'hidden') void read({ view: 'card' });
    }
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', update);
    return () => {
      controller.current?.abort();
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', update);
    };
  }, [viewer, locale, postId, version, retired, initialCard]);
  return { entry, error, busy, clear, refresh, read, cover };
}
