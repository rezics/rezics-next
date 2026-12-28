import { useContext, useEffect, useRef, useState, useSyncExternalStore, type Ref } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Download, DownloadCloud, Ellipsis, RefreshCw } from 'lucide-react';
import * as v from 'valibot';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { exactChapter, hostedBookHref, type HostedBookVisitInput } from './address';
import { deviceCheckpointResponseSchema, type DeviceCheckpoint } from './checkpoint-api';
import type { CheckpointPosition } from './checkpoint-position';
import { DownloadActions } from './download-actions';
import {
  bridgeForNativeHost,
  notifyOfflineBookChange,
  readDownloadedChapters,
  subscribeOfflineBookChanges,
  watchDownloadScope,
  type NativeOfflineBookBridge,
} from './download-host';
import { BookReaderSurface } from './book-reader-surface';
import { createOfflineHostedBookSource, offlineBookHref, type OfflineHostedBook } from './offline-source';
import type { BookPage } from './source';

type OfflineVisit =
  | { state: 'offline-unavailable' }
  | { state: 'offline-ready'; book: OfflineHostedBook; bridge?: NativeOfflineBookBridge };

export function offlineChapterSelection(input: HostedBookVisitInput) {
  if (input.search.bodyDocument !== input.catalogueId) return exactChapter(input.search)?.search;
}

export function offlineChapterHref(input: HostedBookVisitInput): string | undefined {
  const selection = offlineChapterSelection(input);
  if (selection) return hostedBookHref(input.catalogueId, input.locale, selection);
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
      bridge,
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

type ReloadReading = () => void | Promise<'opening' | 'offline' | 'unavailable'>;

function RetryReading({
  locale,
  reload,
  control,
}: {
  locale: Locale;
  reload: ReloadReading;
  control?: Ref<HTMLButtonElement>;
}) {
  const [status, setStatus] = useState<'opening' | 'offline' | 'unavailable'>();
  const options = { locale };
  const opening = status === 'opening';
  function retry() {
    if (opening) return;
    const request = reload();
    if (!request) return;
    setStatus('opening');
    void request.then(setStatus, () => setStatus('unavailable'));
  }
  return (
    <>
      <Button
        ref={control}
        variant={control ? 'outline' : 'ghost'}
        className={control ? 'ui-control w-fit' : 'ui-control gap-2'}
        aria-disabled={opening}
        onClick={retry}
      >
        {!control && <RefreshCw aria-hidden="true" className="size-4 shrink-0" />}
        {m.book_reader_retry({}, options)}
      </Button>
      {status && (
        <p role="status" className="w-full text-sm text-muted-foreground">
          {opening
            ? m.book_reader_loading({}, options)
            : status === 'offline'
              ? m.book_reader_offline_reconnect({}, options)
              : m.book_reader_offline_retry_failed({}, options)}
        </p>
      )}
    </>
  );
}

export function OfflineBookVisitView({
  visit,
  locale,
  reload,
}: {
  visit: OfflineVisit;
  locale: Locale;
  reload: ReloadReading;
}) {
  const [menu, setMenu] = useState<OfflineVisit>();
  const actions = menu === visit;
  const session = readerSessionSource(useContext(QueryClientContext));
  const sessionRevision = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const observed = session.read();
  const viewer = observed?.state === 'signed-in' ? observed.subject : null;
  const [retired, setRetired] = useState<OfflineVisit>();
  const [removing, setRemoving] = useState(false);
  const focusRetry = useRef(false);
  const retry = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (retired === visit && focusRetry.current) retry.current?.focus();
    focusRetry.current = false;
  }, [retired, visit]);
  const options = { locale };
  useEffect(() => {
    if (visit.state !== 'offline-ready') return;
    const { book } = visit;
    const href = offlineBookHref(book.address, book.locale);
    const retire = () => {
      book.retire();
      setRetired(visit);
    };
    const stop = subscribeOfflineBookChanges((change) => {
      if (change.kind === 'removed' && change.href === href) retire();
    });
    const stopScope = visit.bridge && watchDownloadScope(visit.bridge, retire);
    return () => {
      stop();
      stopScope?.();
    };
  }, [visit]);
  if (visit.state === 'offline-unavailable' || retired === visit)
    return (
      <section className="mx-auto grid max-w-3xl gap-4 py-8">
        <h1 className="font-work-title text-2xl font-semibold">{m.book_reader_title({}, options)}</h1>
        <p role="status">{m.book_reader_offline_missing({}, options)}</p>
        <RetryReading control={retry} locale={locale} reload={reload} />
      </section>
    );
  const { book, bridge } = visit;
  return (
    <div
      data-slot="downloaded-book-chapter"
      className="flex min-h-dvh flex-col [&>[data-slot=hosted-book-reader]]:min-h-0 [&>[data-slot=hosted-book-reader]]:flex-1"
    >
      <div className="mx-auto w-full max-w-3xl border-b px-5 pt-[env(safe-area-inset-top)] text-sm wrap-anywhere">
        <div className="flex items-center justify-between gap-2">
          <p className="text-muted-foreground">{m.book_reader_offline_saved({}, options)}</p>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-11 shrink-0"
            aria-label={m.library_copy_more_actions({}, options)}
            aria-expanded={actions}
            disabled={removing}
            onClick={() => setMenu(actions ? undefined : visit)}
          >
            <Ellipsis aria-hidden="true" />
          </Button>
        </div>
        {actions && (
          <div className="flex flex-wrap items-center justify-end gap-2 pb-2">
            {bridge?.removeExactChapter && bridge.listExactChapters ? (
              <DownloadActions
                key={book.download.href}
                bridge={bridge}
                chapter={book.download}
                locale={locale}
                onBusy={setRemoving}
                onFocusAfterRemoval={() => {
                  focusRetry.current = true;
                }}
              >
                <RetryReading locale={locale} reload={reload} />
              </DownloadActions>
            ) : (
              <RetryReading locale={locale} reload={reload} />
            )}
          </div>
        )}
      </div>
      <BookReaderSurface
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
                  key={JSON.stringify([sessionRevision, viewer, offlineBookHref(book.address, book.locale)])}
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
  const [status, setStatus] = useState<'saving' | 'saved' | 'unavailable' | 'missing'>();
  const [observation, setObservation] = useState<DeviceCheckpointObservation>();
  const [attempt, setAttempt] = useState(0);
  const options = { locale };

  // Only this admitted chapter can resolve the viewer's saved block. Never move on a late read.
  useEffect(() => {
    setStatus(undefined);
    setObservation(undefined);
    if (!isCurrent()) return;
    const controller = new AbortController();
    void readDeviceCheckpoint(href, viewer, controller.signal)
      .then((result) => {
        if (isCurrent() && !controller.signal.aborted) setObservation(result);
      })
      .catch(() => {
        if (isCurrent() && !controller.signal.aborted) setObservation({ state: 'unavailable' });
      });
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, [href, viewer, position, attempt]);

  const place = observation?.state === 'ready' ? observation.position : null;
  function resume() {
    if (!place || !isCurrent() || request.current) return;
    setStatus(position.reveal(place, controls.current, { focus: true }) ? undefined : 'missing');
  }

  async function save() {
    const bridge = bridgeForNativeHost();
    if (!bridge?.storeExactPosition || !isCurrent() || request.current || observation?.state !== 'ready') return;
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
        if (saved?.blockId === captured.blockId && saved.offset === captured.offset) {
          setObservation({ state: 'ready', position: saved });
          setStatus('saved');
        } else setStatus('unavailable');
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
      className={
        place
          ? 'grid min-w-0 grid-cols-2 items-center gap-2 max-sm:max-w-[calc(100dvw-6rem)] sm:flex sm:flex-wrap'
          : 'flex min-w-0 flex-wrap items-center gap-2'
      }
    >
      <span className={place ? 'text-sm font-medium max-sm:sr-only' : 'text-sm font-medium'}>
        {m.editor_preferences_device({}, options)}
      </span>
      {place && (
        <Button className="ui-control" variant="outline" disabled={status === 'saving'} onClick={resume}>
          {m.book_reader_checkpoint_go({}, options)}
        </Button>
      )}
      {observation?.state === 'unavailable' ? (
        <Button className="ui-control" variant="outline" onClick={() => setAttempt(attempt + 1)}>
          {m.book_reader_checkpoint_retry_read({}, options)}
        </Button>
      ) : (
        <Button
          className="ui-control"
          variant={place ? 'ghost' : 'outline'}
          disabled={!observation || status === 'saving'}
          onClick={() => void save()}
        >
          {place ? m.book_reader_checkpoint_replace({}, options) : m.book_reader_checkpoint_save({}, options)}
        </Button>
      )}
      <p role="status" className="col-span-full text-sm text-muted-foreground empty:hidden">
        {observation?.state === 'unavailable'
          ? m.book_reader_checkpoint_unavailable({}, options)
          : status === 'missing'
            ? m.book_reader_bookmarks_position_unavailable({}, options)
            : status === 'saving'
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
