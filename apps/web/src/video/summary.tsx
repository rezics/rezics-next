import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import {
  VIDEO_MAX_DURATION_MS,
  VIDEO_SUMMARY_BATCH,
  type VideoSummary,
  type VideoTarget,
} from '@rezics/definitions/video';
import { videoTime } from '@rezics/document/snapshot';
import { ReadingDisclosureScope } from '@rezics/ui/cover';
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { browserSessionOwner, sessionCsrfToken, type BrowserSessionOwnerSnapshot } from '../reader/lifetime/index';
import { videoClient } from './client';
import { videoPoster } from './engine';

type Reader = BrowserSessionOwnerSnapshot;
type Observe = (value: VideoSummary) => void;
type Entry = { target: VideoTarget; observers: Set<Observe>; flight?: AbortController };
const batches = new WeakMap<Reader, Map<string, Entry>>();

/** Coalesce only live, visible tiles from this reader. One batch in flight,
 * no result cache. An occurrence is part of the key, even for repeated works. */
function request(reader: Reader, target: VideoTarget, observe: Observe) {
  const queue = batches.get(reader) ?? new Map<string, Entry>();
  batches.set(reader, queue);
  const key = JSON.stringify(target);
  const entry: Entry = queue.get(key) ?? { target, observers: new Set<Observe>() };
  entry.observers.add(observe);
  queue.set(key, entry);
  if (queue.size === 1 && entry.observers.size === 1) schedule(reader, queue);
  return () => {
    if (!entry.observers.delete(observe) || entry.observers.size || queue.get(key) !== entry) return;
    queue.delete(key);
    const flight = entry.flight;
    if (flight && ![...queue.values()].some((value) => value.flight === flight)) flight.abort();
  };
}

function schedule(reader: Reader, queue: Map<string, Entry>) {
  requestAnimationFrame(() => {
    if (!queue.size || browserSessionOwner.getSnapshot() !== reader || !sessionCsrfToken()) return;
    const rows = Array.from(queue.entries()).slice(0, VIDEO_SUMMARY_BATCH);
    if (rows.some(([, entry]) => entry.flight)) return;
    const controller = new AbortController();
    for (const [, entry] of rows) entry.flight = controller;
    void videoClient
      .summaries({ targets: rows.map(([, entry]) => entry.target) }, { signal: controller.signal })
      .then(({ items }) => {
        if (
          controller.signal.aborted ||
          !Array.isArray(items) ||
          items.length !== rows.length ||
          browserSessionOwner.getSnapshot() !== reader ||
          !sessionCsrfToken()
        )
          return;
        rows.forEach(([, entry], index) => {
          const value = items[index]?.summary;
          const { subjectId, sourceId, timelineId, packageRevisionId } = entry.target.reference;
          if (
            !value ||
            value.subjectId !== subjectId ||
            (sourceId && value.publicationId !== sourceId) ||
            (timelineId && value.timelineId !== timelineId) ||
            (packageRevisionId && packageRevisionId !== value.packageRevisionId) ||
            !Number.isSafeInteger(value.durationMs) ||
            value.durationMs <= 0 ||
            value.durationMs > VIDEO_MAX_DURATION_MS
          )
            return;
          for (const show of entry.observers) show(value);
        });
      })
      .catch(() => {
        // The catalogue title and placeholder remain usable without video availability.
      })
      .finally(() => {
        for (const [key, entry] of rows) if (queue.get(key) === entry) queue.delete(key);
        if (queue.size) schedule(reader, queue);
      });
  });
}

type Props = { target: VideoTarget; compact?: boolean | undefined };
export function VideoPosterTile({ target, compact }: Props) {
  const scope = useContext(ReadingDisclosureScope);
  const reader = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  if (!reader.client || !sessionCsrfToken()) return null;
  return (
    <VisiblePoster
      key={JSON.stringify([scope, reader.revision, target])}
      reader={reader}
      target={target}
      compact={compact}
    />
  );
}

function VisiblePoster({ reader, target, compact }: Props & { reader: Reader }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [selection] = useState(target);
  const [summary, show] = useState<VideoSummary>();
  const [loaded, reveal] = useState(false);
  useEffect(() => {
    const element = marker.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    let retire: (() => void) | undefined;
    const clear = () => {
      retire?.();
      retire = undefined;
      show(undefined);
      reveal(false);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        const tile = entries.at(-1);
        if (!tile?.isIntersecting || tile.intersectionRatio < 0.25 || document.hidden) clear();
        else retire ??= request(reader, selection, show);
      },
      { threshold: 0.25 },
    );
    const visit = () => {
      observer.disconnect();
      clear();
      if (!document.hidden) observer.observe(element);
    };
    observer.observe(element);
    window.addEventListener('pagehide', clear);
    document.addEventListener('visibilitychange', visit);
    return () => {
      retire?.();
      observer.disconnect();
      window.removeEventListener('pagehide', clear);
      document.removeEventListener('visibilitychange', visit);
    };
  }, [reader, selection]);
  const url = videoPoster(summary?.posterUrl);
  const duration = summary ? videoTime(Math.ceil(summary.durationMs / 1000) * 1000) : '';
  return (
    <span
      ref={marker}
      aria-hidden="true"
      data-slot="video-summary"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {url && (
        <img
          key={url}
          src={url}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full object-cover"
          hidden={!loaded}
          onLoad={() => reveal(true)}
          onError={() => reveal(false)}
        />
      )}
      {!compact && duration && (!url || loaded) && (
        <bdi
          dir="ltr"
          className="absolute end-1 bottom-1 rounded-sm bg-black/80 px-1 text-[0.6875rem] leading-4 font-medium text-white tabular-nums"
        >
          {duration}
        </bdi>
      )}
    </span>
  );
}

/** Catalogue lists cite the work independently, without a gallery or Post locator. */
export function VideoListPoster({ subjectId, compact }: { subjectId: string; compact?: boolean }) {
  return (
    <VideoPosterTile
      compact={compact}
      target={{ reference: { subjectId }, context: PAGE_GLOBAL_CONTEXT, use: 'embed' }}
    />
  );
}
