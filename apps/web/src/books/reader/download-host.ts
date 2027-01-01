import * as v from 'valibot';
import { parseCanonicalChapterHref } from './address';
import type { CheckpointAddress } from './checkpoint-api';
import { downloadedChapterSchema, type DownloadedChapter, type DownloadReviewPort } from './download-selection';

export type NativeOfflineBookBridge = DownloadReviewPort & {
  readExactChapter(input: { href: string }): Promise<unknown>;
  listExactChapters?(): Promise<unknown>;
  downloadExactChapter?(input: { href: string }): Promise<void>;
  storeExactChapter?(input: { href: string; manifest: unknown }): Promise<void>;
  removeExactChapter?(input: { href: string }): Promise<void>;
  onScopeChanged?(listener: () => void): () => void;
  retryOnline?(): Promise<void>;
  retryPackagedChapter?(input: { href: string }): Promise<unknown>;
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

type OfflineBookChange =
  | { kind: 'saved'; href: string; inventory?: DownloadedChapter[] }
  | { kind: 'removed'; href: string }
  | { kind: 'listed'; href?: never; inventory: DownloadedChapter[] };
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

const downloadedChaptersSchema = v.strictObject({
  chapters: v.pipe(v.array(downloadedChapterSchema), v.maxLength(8)),
});

export function readDownloadedChapters(value: unknown): DownloadedChapter[] | undefined {
  const result = v.safeParse(downloadedChaptersSchema, value, { abortEarly: true, abortPipeEarly: true });
  if (!result.success) return;
  const { chapters } = result.output;
  const addresses = new Set<string>();
  for (const { href } of chapters) {
    if (addresses.has(href) || !parseCanonicalChapterHref(href)) return;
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

export function isDesktopDownload(bridge: NativeOfflineBookBridge) {
  return (window as NativeBookWindow).RezicsDesktopOfflineBook === bridge;
}

export function watchDownloadScope(bridge: NativeOfflineBookBridge, changed: () => void) {
  if (isDesktopDownload(bridge)) return bridge.onScopeChanged?.(changed);
}

// A list and an open chapter can both offer the same copy. Once dispatched, its removal
// outlives the review controls, but must never retire an entry in a replacement library.
const removing = new Set<string>();

export async function removeReviewedDownload(bridge: NativeOfflineBookBridge, href: string) {
  if (!bridge.removeExactChapter || removing.has(href)) throw new Error('Download removal unavailable');
  let current = true;
  const stop = watchDownloadScope(bridge, () => {
    current = false;
  });
  removing.add(href);
  try {
    await bridge.removeExactChapter({ href });
    if (current && bridgeForNativeHost() === bridge) notifyOfflineBookChange({ kind: 'removed', href });
  } finally {
    removing.delete(href);
    stop?.();
  }
}
