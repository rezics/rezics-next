import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Download, DownloadCloud, RefreshCw, Trash2 } from 'lucide-react';
import * as v from 'valibot';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { parseSearch } from '../../router-search';
import { hostedBookHref, hostedBookVisitSchema, type HostedBookVisitInput } from './address';
import { deviceCheckpointResponseSchema, type CheckpointAddress, type DeviceCheckpoint } from './checkpoint-api';
import type { CheckpointPosition } from './checkpoint-position';
import { HostedBookReader } from './hosted-book-reader';
import { createOfflineHostedBookSource, offlineBookHref, type OfflineHostedBook } from './offline-source';
import type { BookPage } from './source';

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
  downloadExactChapter?(input: { href: string }): Promise<void>;
  storeExactChapter?(input: { href: string; manifest: unknown }): Promise<void>;
  removeExactChapter?(input: { href: string }): Promise<void>;
  onScopeChanged?(listener: () => void): () => void;
  retryOnline?(): Promise<void>;
  readExactPosition?(input: { href: string; viewer: string }): Promise<unknown>;
  removeExactPosition?(input: { href: string; viewer: string; revision: string }): Promise<unknown>;
  storeExactPosition?(input: {
    href: string;
    viewer: string;
    position: NonNullable<CheckpointAddress['documentPosition']>;
  }): Promise<unknown>;
};

type NativeBookWindow = Window & {
  RezicsDesktopOfflineBook?: NativeOfflineBookBridge;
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

const downloadedChapterSchema = v.strictObject({
  href: v.pipe(v.string(), v.maxLength(1024)),
  publicationTitle: v.pipe(v.string(), v.minLength(1), v.maxLength(512)),
  chapterTitle: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
});
const downloadedChaptersSchema = v.strictObject({
  chapters: v.pipe(v.array(downloadedChapterSchema), v.maxLength(8)),
});
export type DownloadedChapter = v.InferOutput<typeof downloadedChapterSchema>;

function isExactDownloadHref(href: string) {
  const query = href.indexOf('?');
  if (query < 0) return false;
  const path = /^\/([^/]+)\/books\/([^/]+)\/read$/.exec(href.slice(0, query));
  if (!path) return false;
  const visit = v.safeParse(hostedBookVisitSchema, {
    locale: path[1],
    catalogueId: path[2],
    search: parseSearch(href.slice(query)),
  });
  return visit.success && offlineChapterHref(visit.output) === href;
}

export function readDownloadedChapters(value: unknown): DownloadedChapter[] | undefined {
  const result = v.safeParse(downloadedChaptersSchema, value, { abortEarly: true, abortPipeEarly: true });
  if (!result.success) return;
  const { chapters } = result.output;
  const addresses = new Set<string>();
  for (const { href } of chapters) {
    if (addresses.has(href) || !isExactDownloadHref(href)) return;
    addresses.add(href);
  }
  return chapters;
}

export function bridgeForNativeHost(): NativeOfflineBookBridge | undefined {
  if (typeof window === 'undefined') return;
  const host = window as NativeBookWindow;
  const desktop = host.RezicsDesktopOfflineBook;
  if (typeof desktop?.readExactChapter === 'function') return desktop;
  const capacitor = host.Capacitor;
  if (capacitor?.isNativePlatform?.() !== true) return;
  const bridge = capacitor.Plugins?.RezicsOfflineBook;
  return typeof bridge?.readExactChapter === 'function' ? bridge : undefined;
}

export type DeviceCheckpointObservation =
  | { state: 'ready'; position: DeviceCheckpoint | null; discard?: (signal: AbortSignal) => Promise<boolean> }
  | { state: 'unavailable' };

/** A device position is scoped by the same viewer and exact download as the native write. */
export async function readDeviceCheckpoint(
  href: string | undefined,
  viewer: string,
  signal: AbortSignal,
): Promise<DeviceCheckpointObservation> {
  const bridge = bridgeForNativeHost();
  if (!href || !bridge?.readExactPosition) return { state: 'ready', position: null };
  try {
    const value = await readWithin(() => bridge.readExactPosition!({ href, viewer }), signal, 5_000);
    signal.throwIfAborted();
    const parsed = v.safeParse(deviceCheckpointResponseSchema, value);
    if (!parsed.success) return { state: 'unavailable' };
    const position = parsed.output.position;
    const remove = bridge.removeExactPosition?.bind(bridge);
    if (!position || !remove) return { state: 'ready', position };
    return {
      state: 'ready',
      position,
      discard: async (signal) => {
        const result = await readWithin(() => remove({ href, viewer, revision: position.revision }), signal, 5_000);
        return !!result && typeof result === 'object' && 'removed' in result && result.removed === true;
      },
    };
  } catch (error) {
    if (signal.aborted) throw error;
    return { state: 'unavailable' };
  }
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
    const stopScope = bridge.onScopeChanged?.(() => {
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
        const exact = offlineBookHref(book.address, book.locale) === href;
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
          className="h-auto min-h-11 max-w-full gap-2 px-2 text-start whitespace-normal wrap-anywhere sm:min-h-9"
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
  const session = readerSessionSource(useContext(QueryClientContext));
  const sessionRevision = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const observed = session.read();
  const viewer = observed?.state === 'signed-in' ? observed.subject : null;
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
      <div className="mx-auto flex min-w-0 max-w-3xl flex-wrap items-center gap-2 border-b py-2 text-sm wrap-anywhere">
        <p className="me-auto flex items-center gap-2 font-medium">
          <Download aria-hidden="true" className="size-4 shrink-0" />
          {m.book_reader_offline_saved({}, options)}
        </p>
        <Button
          variant="ghost"
          className="h-auto min-h-11 max-w-full gap-2 whitespace-normal sm:min-h-9"
          disabled={status === 'removing'}
          onClick={reload}
        >
          <RefreshCw aria-hidden="true" className="size-4 shrink-0" />
          {m.book_reader_retry({}, options)}
        </Button>
        {remove ? (
          <Button
            variant="ghost"
            className="h-auto min-h-11 max-w-full gap-2 whitespace-normal text-muted-foreground sm:min-h-9"
            disabled={status === 'removing'}
            onClick={() => void removeDownload()}
          >
            <Trash2 aria-hidden="true" className="size-4 shrink-0" />
            {m.book_reader_offline_remove({}, options)}
          </Button>
        ) : null}
        {status === 'error' ? <p role="status">{m.book_reader_unavailable({}, options)}</p> : null}
      </div>
      <HostedBookReader
        address={book.address}
        source={book.source}
        locale={book.locale}
        readingIdentity={book}
        credentialMode="offline-public"
        onReload={reload}
        {...(viewer && bridgeForNativeHost()?.storeExactPosition
          ? {
              renderCheckpoint: (_page: BookPage, isCurrent: () => boolean, position: CheckpointPosition) => (
                <OfflineDeviceCheckpoint
                  key={sessionRevision}
                  href={offlineBookHref(book.address, book.locale)}
                  viewer={viewer}
                  locale={locale}
                  position={position}
                  isCurrent={() =>
                    isCurrent() && session.snapshot() === sessionRevision && session.read()?.subject === viewer
                  }
                />
              ),
            }
          : {})}
      />
    </div>
  );
}

function OfflineDeviceCheckpoint({
  href,
  viewer,
  locale,
  position,
  isCurrent,
}: {
  href: string;
  viewer: string;
  locale: Locale;
  position: CheckpointPosition;
  isCurrent: () => boolean;
}) {
  const controls = useRef<HTMLElement>(null);
  const request = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<'saving' | 'saved' | 'unavailable'>();
  const options = { locale };

  useEffect(() => {
    setStatus(undefined);
    return () => request.current?.abort();
  }, [href, viewer, position]);

  async function save() {
    const bridge = bridgeForNativeHost();
    if (!bridge?.storeExactPosition || !isCurrent() || request.current) return;
    const captured = position.capture(controls.current);
    if (!captured || !position.hasAnchor(captured)) {
      setStatus('unavailable');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setStatus('saving');
    try {
      const result = await readWithin(
        () => bridge.storeExactPosition!({ href, viewer, position: captured }),
        controller.signal,
        5_000,
      );
      const parsed = v.safeParse(deviceCheckpointResponseSchema, result);
      const saved = parsed.success ? parsed.output.position : null;
      if (isCurrent() && !controller.signal.aborted) {
        setStatus(saved?.blockId === captured.blockId && saved.offset === captured.offset ? 'saved' : 'unavailable');
      }
    } catch {
      if (isCurrent() && !controller.signal.aborted) setStatus('unavailable');
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  return (
    <section
      ref={controls}
      aria-label={m.editor_preferences_device({}, options)}
      className="flex min-w-0 flex-wrap items-center gap-2"
    >
      <span className="text-sm font-medium">{m.editor_preferences_device({}, options)}</span>
      <Button variant="outline" disabled={status === 'saving'} onClick={() => void save()}>
        {m.book_reader_checkpoint_save({}, options)}
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {status === 'saving'
          ? m.book_reader_checkpoint_saving({}, options)
          : status === 'saved'
            ? m.book_reader_checkpoint_saved({}, options)
            : status === 'unavailable'
              ? m.book_reader_checkpoint_unavailable({}, options)
              : null}
      </p>
    </section>
  );
}
