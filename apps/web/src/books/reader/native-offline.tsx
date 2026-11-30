import { useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { hostedBookHref, type HostedBookVisitInput } from './address';
import { HostedBookReader } from './hosted-book-reader';
import { createOfflineHostedBookSource, type OfflineHostedBook } from './offline-source';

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

function bridgeForNativeHost(): NativeOfflineBookBridge | undefined {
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
  const search = offlineChapterSelection(input);
  if (!bridge || !search) return;
  const href = hostedBookHref(input.catalogueId, input.locale, search);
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
    const { publication, selection } = book.address;
    if (
      book.locale !== input.locale ||
      publication.id !== input.catalogueId ||
      publication.releaseRevisionId !== search.release ||
      selection.occurrenceId !== search.occurrence ||
      selection.body.postId !== search.bodyPost ||
      selection.body.revisionId !== search.bodyRevision ||
      selection.body.sha256 !== search.bodySha256 ||
      (selection.bodyLanguage ?? undefined) !== search.bodyLanguage
    ) {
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
