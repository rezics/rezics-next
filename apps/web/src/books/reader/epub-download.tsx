import { Download, LoaderCircle } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { ReaderSessionSource } from '../../reader/lifetime';
import { downloadLocalBlob } from '../../shell/local-download';
import { hostedEpubMediaType } from './epub-format';

export function EpubDownload({
  href,
  locale,
  className,
  session,
}: {
  href: string;
  locale: Locale;
  className: string;
  session: ReaderSessionSource;
}) {
  const active = useRef<(() => void) | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'direct' | 'unavailable'>('idle');
  useLayoutEffect(() => {
    const cancel = () => {
      active.current?.();
    };
    const unsubscribe = session.subscribe(cancel);
    window.addEventListener('pagehide', cancel);
    return () => {
      unsubscribe();
      window.removeEventListener('pagehide', cancel);
      cancel();
    };
  }, [href, session]);

  function start(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || state === 'direct')
      return;
    if (active.current) {
      event.preventDefault();
      return;
    }
    const url = new URL(event.currentTarget.href);
    const generation = session.snapshot();
    let worker: Worker;
    try {
      worker = new Worker(new URL('./epub.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      return; // Keep the original link when dedicated workers are unavailable.
    }
    event.preventDefault();
    const timeout = window.setTimeout(() => finish(), 30_000);
    const stop = () => {
      window.clearTimeout(timeout);
      worker.terminate();
      active.current = null;
    };
    active.current = stop;
    setState('busy');
    function finish(buffer?: ArrayBuffer | 'unavailable') {
      if (active.current !== stop) return;
      stop();
      if (session.snapshot() !== generation) return;
      if (buffer === 'unavailable') {
        setState('unavailable');
        return;
      }
      if (buffer?.byteLength) {
        try {
          downloadLocalBlob(
            new Blob([buffer], { type: hostedEpubMediaType }),
            url.searchParams.get('release') + '.epub',
          );
          setState('idle');
          return;
        } catch {
          // Offer the direct attachment without automatically replaying a private request.
        }
      }
      setState('direct');
    }
    worker.onerror = worker.onmessageerror = () => finish();
    worker.onmessage = ({ data }) => finish(data === 'unavailable' || data instanceof ArrayBuffer ? data : undefined);
    try {
      worker.postMessage(url.href);
    } catch {
      finish();
    }
  }

  const busy = state === 'busy';
  const Icon = busy ? LoaderCircle : Download;
  return (
    <>
      <a className={className} href={href} download onClick={start} aria-busy={busy}>
        <Icon aria-hidden="true" className={busy ? 'size-4 shrink-0 animate-spin' : 'size-4 shrink-0'} />
        {busy ? m.book_reader_epub_preparing({}, { locale }) : m.book_reader_epub_export({}, { locale })}
      </a>
      {state === 'unavailable' ? (
        <span role="alert" className="text-sm">
          {m.book_reader_epub_unavailable({}, { locale })}
        </span>
      ) : null}
      {state === 'direct' ? (
        <span role="alert" className="text-sm">
          {m.book_reader_epub_failed({}, { locale })}
        </span>
      ) : null}
    </>
  );
}
