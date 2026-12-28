import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Download, DownloadCloud } from 'lucide-react';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import {
  bridgeForNativeHost,
  notifyOfflineBookChange,
  readDownloadedChapters,
  subscribeOfflineBookChanges,
  watchDownloadScope,
} from './download-host';
import { createOfflineHostedBookSource } from './offline-source';

/** Download only the independently offered exact chapter, on explicit action in the native host. */
export function NativeBookDownload({ href, locale }: { href: string; locale: Locale }) {
  const [status, setStatus] = useState<'saving' | 'error'>();
  const [saved, setSaved] = useState<boolean>();
  const [offered, setOffered] = useState(false);
  const [scope, setScope] = useState(0);
  const lifetime = useRef<AbortSignal | null>(null);
  const offer = '/api/book-offline-offer?' + new URLSearchParams({ href });
  useEffect(() => {
    const bridge = bridgeForNativeHost();
    if (!bridge?.downloadExactChapter && !bridge?.storeExactChapter) return;
    const controller = new AbortController();
    lifetime.current = controller.signal;
    const stopScope = watchDownloadScope(bridge, () => {
      controller.abort();
      setSaved(undefined);
      setStatus(undefined);
      setOffered(false);
      setScope((current) => current + 1);
    });
    const stop = subscribeOfflineBookChanges((change) => {
      if (change.href === href) setSaved(change.kind === 'saved');
    });
    const list = bridge.listExactChapters?.bind(bridge);
    if (list) {
      const found = (matches: boolean) => {
        if (!controller.signal.aborted) setSaved((current) => current ?? matches);
      };
      void readWithin(list, controller.signal, 5_000)
        .then((value) => found(readDownloadedChapters(value)?.some((chapter) => chapter.href === href) ?? false))
        .catch(() => found(false));
    } else {
      setSaved(false);
    }
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]);
    void fetch(offer, { method: 'HEAD', credentials: 'omit', redirect: 'error', signal })
      .then((response) => {
        if (response.status === 204 && !signal.aborted) setOffered(true);
      })
      .catch(() => {});
    return () => {
      controller.abort();
      stop();
      stopScope?.();
    };
  }, [href, offer, scope]);
  if (!saved && (!offered || saved === undefined)) return null;

  async function download() {
    const bridge = bridgeForNativeHost();
    const current = lifetime.current;
    if (!bridge || !current || current.aborted || status === 'saving' || saved || !offered) return;
    setStatus('saving');
    const signal = AbortSignal.any([current, AbortSignal.timeout(15_000)]);
    try {
      if (bridge.downloadExactChapter) {
        await bridge.downloadExactChapter({ href });
        if (current.aborted) return;
      } else if (bridge.storeExactChapter) {
        const response = await fetch(offer, { credentials: 'omit', redirect: 'error', signal });
        if (!response.ok) throw new Error('Offline chapter is unavailable');
        const manifest: unknown = await response.json();
        const book = await createOfflineHostedBookSource(manifest);
        if (!book) throw new Error('Offline chapter is invalid');
        const exact = book.download.href === href;
        book.retire();
        signal.throwIfAborted();
        if (!exact) throw new Error('Offline chapter does not match the active reading');
        await bridge.storeExactChapter({ href, manifest });
      } else throw new Error('Offline chapter download is unavailable');
      notifyOfflineBookChange({ kind: 'saved', href });
      if (!current.aborted) setStatus(undefined);
    } catch {
      if (!current.aborted) setStatus('error');
    }
  }

  const options = { locale };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm wrap-anywhere">
      {!saved ? (
        <Button
          variant="ghost"
          className="ui-control gap-2 px-2 text-start"
          disabled={status === 'saving'}
          onClick={() => void download()}
        >
          <Download aria-hidden="true" className="size-4 shrink-0" />
          {status === 'saving'
            ? m.book_reader_offline_saving({}, options)
            : m.book_reader_offline_download({}, options)}
        </Button>
      ) : (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <DownloadCloud aria-hidden="true" className="size-4 shrink-0" />
          {m.book_reader_offline_saved({}, options)}
        </p>
      )}
      {!saved && status === 'error' ? <p role="status">{m.book_reader_unavailable({}, options)}</p> : null}
    </div>
  );
}
