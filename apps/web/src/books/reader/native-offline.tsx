import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { hostedBookHref, type HostedBookVisitInput } from './address';
import { HostedBookReader } from './hosted-book-reader';
import { createOfflineHostedBookSource, offlineBookHref, type OfflineHostedBook } from './offline-source';

type ExactChapter = {
  release: string;
  occurrence: string;
  bodyPost: string;
  bodyRevision: string;
  bodySha256: string;
  bodyLanguage?: string;
  view: 'chapter';
};

type NativeOfflineBookBridge = {
  readExactChapter(input: { href: string }): Promise<unknown>;
  listExactChapters?(): Promise<unknown>;
  storeExactChapter?(input: { href: string; manifest: unknown }): Promise<void>;
  removeExactChapter?(input: { href: string }): Promise<void>;
};

type NativeBookWindow = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: { RezicsOfflineBook?: NativeOfflineBookBridge };
  };
};

type OfflineVisit =
  | { state: 'offline-unavailable' }
  | { state: 'offline-ready'; book: OfflineHostedBook; remove?: () => Promise<void> };

type OfflineBookChange = { kind: 'saved' | 'removed'; href: string };
const offlineBookListeners = new Set<(change: OfflineBookChange) => void>();

export function subscribeOfflineBookChanges(listener: (change: OfflineBookChange) => void) {
  offlineBookListeners.add(listener);
  return () => {
    offlineBookListeners.delete(listener);
  };
}

export function notifyOfflineBookChange(change: OfflineBookChange) {
  offlineBookListeners.forEach((listener) => listener(change));
}

export function offlineChapterSelection(input: HostedBookVisitInput): ExactChapter | undefined {
  const { view, release, occurrence, bodyPost, bodyRevision, bodySha256, bodyLanguage } = input.search;
  if (
    (view !== undefined && view !== 'chapter') ||
    !release ||
    !occurrence ||
    !bodyPost ||
    !bodyRevision ||
    !bodySha256
  )
    return;
  return {
    view: 'chapter',
    release,
    occurrence,
    bodyPost,
    bodyRevision,
    bodySha256,
    ...(bodyLanguage ? { bodyLanguage } : {}),
  };
}

export function offlineChapterHref(input: HostedBookVisitInput): string | undefined {
  const selection = offlineChapterSelection(input);
  if (selection) return hostedBookHref(input.catalogueId, input.locale, selection);
}

export function bridgeForNativeHost(): NativeOfflineBookBridge | undefined {
  if (typeof window === 'undefined') return;
  const capacitor = (window as NativeBookWindow).Capacitor;
  if (capacitor?.isNativePlatform?.() !== true) return;
  const bridge = capacitor.Plugins?.RezicsOfflineBook;
  return typeof bridge?.readExactChapter === 'function' ? bridge : undefined;
}

/** Reopen the current exact route against the device source after a change in connectivity. */
export function useOfflineBookConnectivity(input: HostedBookVisitInput, reload: () => void) {
  const selected = offlineChapterSelection(input) !== undefined;
  useEffect(() => {
    if (!selected || !bridgeForNativeHost()) return;
    window.addEventListener('offline', reload);
    window.addEventListener('online', reload);
    return () => {
      window.removeEventListener('offline', reload);
      window.removeEventListener('online', reload);
    };
  }, [selected, reload]);
}

/** Consult an exact local download before making a live request, and only on the native host. */
export async function loadOfflineBookVisit(
  input: HostedBookVisitInput,
  signal: AbortSignal,
  bridge = bridgeForNativeHost(),
): Promise<OfflineVisit | undefined> {
  const href = offlineChapterHref(input);
  if (!bridge || !href) return;
  const unavailable = { state: 'offline-unavailable' } as const;
  try {
    signal.throwIfAborted();
    const observation = await readWithin(() => bridge.readExactChapter({ href }), signal, 5_000);
    signal.throwIfAborted();
    if (!observation || typeof observation !== 'object' || !('state' in observation)) return unavailable;
    if (observation.state === 'online') return;
    if (observation.state !== 'offline' || !('manifest' in observation)) return unavailable;
    const book = await createOfflineHostedBookSource(observation.manifest);
    signal.throwIfAborted();
    if (!book) return unavailable;
    if (offlineBookHref(book.address, book.locale) !== href) {
      book.retire();
      return unavailable;
    }
    return {
      state: 'offline-ready',
      book,
      ...(bridge.removeExactChapter ? { remove: () => bridge.removeExactChapter!({ href }) } : {}),
    };
  } catch (error) {
    if (signal.aborted) throw error;
    return unavailable;
  }
}

/** Download only the independently offered exact chapter, on explicit action in the native host. */
export function NativeBookDownload({ href, locale }: { href: string; locale: Locale }) {
  const [status, setStatus] = useState<'offered' | 'saving' | 'saved' | 'error'>();
  const lifetime = useRef<AbortSignal | null>(null);
  const offer = '/api/book-offline-offer?' + new URLSearchParams({ href });
  useEffect(() => {
    if (typeof bridgeForNativeHost()?.storeExactChapter !== 'function') return;
    const controller = new AbortController();
    lifetime.current = controller.signal;
    const stop = subscribeOfflineBookChanges((change) => {
      if (change.kind === 'removed' && change.href === href)
        setStatus((current) => (current === 'saved' ? 'offered' : current));
    });
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]);
    void fetch(offer, { method: 'HEAD', credentials: 'omit', redirect: 'error', signal })
      .then((response) => {
        if (response.status === 204 && !signal.aborted) setStatus('offered');
      })
      .catch(() => {});
    return () => {
      controller.abort();
      stop();
    };
  }, [href, offer]);
  if (!status) return null;

  async function download() {
    const bridge = bridgeForNativeHost();
    const current = lifetime.current;
    if (!bridge?.storeExactChapter || !current || current.aborted || status === 'saving' || status === 'saved') return;
    setStatus('saving');
    const signal = AbortSignal.any([current, AbortSignal.timeout(15_000)]);
    try {
      const response = await fetch(offer, { credentials: 'omit', redirect: 'error', signal });
      if (!response.ok) throw new Error('Offline chapter is unavailable');
      const manifest: unknown = await response.json();
      const book = await createOfflineHostedBookSource(manifest);
      if (!book) throw new Error('Offline chapter is invalid');
      const exact = offlineBookHref(book.address, book.locale) === href;
      book.retire();
      signal.throwIfAborted();
      if (!exact) throw new Error('Offline chapter does not match the active reading');
      await bridge.storeExactChapter({ href, manifest });
      notifyOfflineBookChange({ kind: 'saved', href });
      if (!current.aborted) setStatus('saved');
    } catch {
      if (!current.aborted) setStatus('error');
    }
  }

  const options = { locale };
  return (
    <div className="mx-auto flex max-w-[52rem] flex-wrap items-center gap-2 px-4 pt-4 sm:px-8">
      {status !== 'saved' ? (
        <Button variant="outline" disabled={status === 'saving'} onClick={() => void download()}>
          {status === 'saving'
            ? m.book_reader_offline_saving({}, options)
            : m.book_reader_offline_download({}, options)}
        </Button>
      ) : (
        <p role="status">{m.book_reader_offline_saved({}, options)}</p>
      )}
      {status === 'error' ? <p role="status">{m.book_reader_unavailable({}, options)}</p> : null}
    </div>
  );
}

export function OfflineBookVisitView({
  visit,
  locale,
  reload,
}: {
  visit: OfflineVisit;
  locale: Locale;
  reload: () => void;
}) {
  type Status = 'removing' | 'removed' | 'error';
  const [removal, setRemoval] = useState<{ visit: OfflineVisit; status: Status }>();
  const status = removal?.visit === visit ? removal.status : undefined;
  const options = { locale };
  useEffect(() => {
    if (visit.state !== 'offline-ready') return;
    const { book } = visit;
    const href = offlineBookHref(book.address, book.locale);
    return subscribeOfflineBookChanges((change) => {
      if (change.kind !== 'removed' || change.href !== href) return;
      book.retire();
      setRemoval({ visit, status: 'removed' });
    });
  }, [visit]);
  if (visit.state === 'offline-unavailable' || status === 'removed')
    return (
      <section className="mx-auto grid max-w-3xl gap-4 px-4 py-8">
        <h1 className="text-2xl font-semibold">{m.book_reader_title({}, options)}</h1>
        <p role="status">{m.book_reader_offline_missing({}, options)}</p>
        <Button variant="outline" className="w-fit" onClick={reload}>
          {m.book_reader_retry({}, options)}
        </Button>
      </section>
    );
  const { book, remove } = visit;
  async function removeDownload() {
    if (!remove || status === 'removing') return;
    setRemoval({ visit, status: 'removing' });
    try {
      await remove();
      book.retire();
      setRemoval({ visit, status: 'removed' });
      notifyOfflineBookChange({ kind: 'removed', href: offlineBookHref(book.address, book.locale) });
    } catch {
      setRemoval({ visit, status: 'error' });
    }
  }
  return (
    <div data-slot="downloaded-book-chapter">
      {remove ? (
        <div className="mx-auto grid max-w-3xl gap-2 px-4 pt-4">
          <Button
            variant="outline"
            className="w-fit"
            disabled={status === 'removing'}
            onClick={() => void removeDownload()}
          >
            {m.book_reader_offline_remove({}, options)}
          </Button>
          {status === 'error' ? <p role="status">{m.book_reader_unavailable({}, options)}</p> : null}
        </div>
      ) : null}
      <HostedBookReader
        address={book.address}
        source={book.source}
        locale={book.locale}
        readingIdentity={book}
        credentialMode="offline-public"
        onReload={reload}
      />
    </div>
  );
}
