import { readWithin } from '../../kernel/read-deadline';
import { exactChapter, hostedBookHref, type HostedBookVisitInput } from './address';
import { bridgeForNativeHost, type NativeOfflineBookBridge } from './download-host';
import { createOfflineHostedBookSource, type OfflineHostedBook } from './offline-source';

export type OfflineVisit =
  | { state: 'offline-unavailable' }
  | { state: 'offline-ready'; book: OfflineHostedBook; bridge?: NativeOfflineBookBridge };

export function offlineChapterSelection(input: HostedBookVisitInput) {
  if (input.search.bodyDocument !== input.catalogueId) return exactChapter(input.search)?.search;
}

export function offlineChapterHref(input: HostedBookVisitInput): string | undefined {
  const selection = offlineChapterSelection(input);
  if (selection) return hostedBookHref(input.catalogueId, input.locale, selection);
}

/** Consult an exact local download before making a live request, and only on the native host. */
export async function loadOfflineBookVisit(
  input: HostedBookVisitInput,
  signal: AbortSignal,
  bridge = bridgeForNativeHost(),
): Promise<OfflineVisit | undefined> {
  if (!bridge) return;
  const href = offlineChapterHref(input);
  if (!href) return;
  const unavailable = { state: 'offline-unavailable' } as const;
  try {
    signal.throwIfAborted();
    const observation = await readWithin(() => bridge.readExactChapter({ href }), signal, 5_000);
    signal.throwIfAborted();
    if (!observation || typeof observation !== 'object' || !('state' in observation)) return unavailable;
    if (observation.state === 'online') return;
    if (observation.state !== 'offline' || !('manifest' in observation)) return unavailable;
    const book = await createOfflineHostedBookSource(observation.manifest);
    if (signal.aborted) book?.retire();
    signal.throwIfAborted();
    if (!book) return unavailable;
    if (book.download.href !== href) {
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
