import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Download, DownloadCloud } from 'lucide-react';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import {
  bridgeForNativeHost,
  type NativeOfflineBookBridge,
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
  const lifetime = useRef<{ bridge: NativeOfflineBookBridge; signal: AbortSignal } | null>(null);
  const transfer = useRef<symbol | null>(null);
  const offer = '/api/book-offline-offer?' + new URLSearchParams({ href });
  useEffect(() => {
    const bridge = bridgeForNativeHost();
    if (!bridge?.downloadExactChapter && !bridge?.storeExactChapter) return;
    const controller = new AbortController();
    lifetime.current = { bridge, signal: controller.signal };
    const stopScope = watchDownloadScope(bridge, () => {
      controller.abort();
      transfer.current = null;
      setSaved(undefined);
      setStatus(undefined);
      setOffered(false);
      setScope((current) => current + 1);
    });
    const stop = subscribeOfflineBookChanges((change) => {
      if (controller.signal.aborted || bridgeForNativeHost() !== bridge) return;
      if (change.kind === 'listed') {
        if (transfer.current) return;
        const present = change.inventory.some((chapter) => chapter.href === href);
        setSaved(present);
        if (present) setStatus(undefined);
      } else if (change.href === href) {
        transfer.current = null;
        setStatus(undefined);
        setSaved(change.kind === 'saved');
      }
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
      transfer.current = null;
      stop();
      stopScope?.();
    };
  }, [href, offer, scope]);
  if (!saved && (!offered || saved === undefined)) return null;

  async function download() {
    const current = lifetime.current;
    if (!current || current.signal.aborted || transfer.current || saved || !offered) return;
    const { bridge } = current;
    if (bridgeForNativeHost() !== bridge) return;
    const ticket = Symbol();
    transfer.current = ticket;
    const active = () => !current.signal.aborted && transfer.current === ticket && bridgeForNativeHost() === bridge;
    let dispatched = false;
    setStatus('saving');
    const signal = AbortSignal.any([current.signal, AbortSignal.timeout(15_000)]);
    try {
      if (bridge.downloadExactChapter) {
        dispatched = true;
        await bridge.downloadExactChapter({ href });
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
        if (!active()) return;
        dispatched = true;
        await bridge.storeExactChapter({ href, manifest });
      } else throw new Error('Offline chapter download is unavailable');
      if (active()) notifyOfflineBookChange({ kind: 'saved', href });
    } catch {
      if (!active()) return;
      const list = bridge.listExactChapters;
      if (dispatched && list) {
        // A lost reply can follow a committed copy. Use the host's exact inventory once, never repeat the transfer.
        const inventory = await readWithin(() => list.call(bridge), current.signal, 5_000)
          .then(readDownloadedChapters)
          .catch(() => undefined);
        if (!active()) return;
        if (inventory?.some((chapter) => chapter.href === href)) {
          notifyOfflineBookChange({ kind: 'saved', href, inventory });
          return;
        }
      }
      transfer.current = null;
      setStatus('error');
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
