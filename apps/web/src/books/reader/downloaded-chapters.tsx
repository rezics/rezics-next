import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, Download } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import * as v from 'valibot';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { parseSearch } from '../../router-search';
import { hostedBookVisitSchema } from './address';
import {
  bridgeForNativeHost,
  notifyOfflineBookChange,
  offlineChapterHref,
  subscribeOfflineBookChanges,
} from './native-offline';

const downloadSchema = v.strictObject({
  href: v.pipe(v.string(), v.maxLength(1024)),
  publicationTitle: v.pipe(v.string(), v.minLength(1), v.maxLength(512)),
  chapterTitle: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
});
const listSchema = v.strictObject({
  chapters: v.pipe(v.array(downloadSchema), v.maxLength(8)),
});
type DownloadedChapter = v.InferOutput<typeof downloadSchema>;
type Observation = { state: 'ready'; chapters: DownloadedChapter[] } | { state: 'unavailable' };

function isExactHref(href: string) {
  const query = href.indexOf('?');
  if (query < 0) return false;
  const path = /^\/([^/]+)\/books\/([^/]+)\/read$/.exec(href.slice(0, query));
  if (!path) return false;
  const result = v.safeParse(hostedBookVisitSchema, {
    locale: path[1],
    catalogueId: path[2],
    search: parseSearch(href.slice(query)),
  });
  return result.success && offlineChapterHref(result.output) === href;
}

function readChapterList(value: unknown): Observation {
  const result = v.safeParse(listSchema, value, { abortEarly: true, abortPipeEarly: true });
  if (!result.success) return { state: 'unavailable' };
  const { chapters } = result.output;
  const addresses = new Set<string>();
  for (const { href } of chapters) {
    if (addresses.has(href) || !isExactHref(href)) return { state: 'unavailable' };
    addresses.add(href);
  }
  return { state: 'ready', chapters };
}

/** The native host supplies a bounded metadata list. Opening a row follows the ordinary exact Reader link. */
export function DownloadedBookChapters({
  locale,
  navigate,
}: {
  locale: Locale;
  navigate?: (href: string) => void;
}) {
  const [bridge, setBridge] = useState<ReturnType<typeof bridgeForNativeHost>>();
  const [expanded, setExpanded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [observation, setObservation] = useState<Observation>();
  const [removing, setRemoving] = useState<string>();
  const [removeFailed, setRemoveFailed] = useState(false);
  const reading = useRef<AbortController | null>(null);
  const removal = useRef<object | null>(null);
  const summary = useRef<HTMLElement>(null);
  const id = useId();
  const options = { locale };

  const refresh = useCallback(() => {
    reading.current?.abort();
    setObservation(undefined);
    setRevision((current) => current + 1);
  }, []);

  useEffect(() => {
    const current = bridgeForNativeHost();
    if (typeof current?.listExactChapters !== 'function') return;
    setBridge(current);
    const stop = subscribeOfflineBookChanges(refresh);
    return () => {
      removal.current = null;
      stop();
    };
  }, [refresh]);

  useEffect(() => {
    const list = bridge?.listExactChapters;
    if (!expanded || typeof list !== 'function') return;
    const controller = new AbortController();
    reading.current = controller;
    const { signal } = controller;
    void readWithin(() => list.call(bridge), signal, 5_000)
      .then((value) => {
        if (!signal.aborted) setObservation(readChapterList(value));
      })
      .catch(() => {
        if (!signal.aborted) setObservation({ state: 'unavailable' });
      });
    return () => {
      controller.abort();
      if (reading.current === controller) reading.current = null;
    };
  }, [bridge, expanded, revision]);

  if (!bridge) return null;

  async function remove(href: string, control: HTMLButtonElement) {
    if (!bridge?.removeExactChapter || removal.current) return;
    const request = {};
    removal.current = request;
    setRemoving(href);
    setRemoveFailed(false);
    try {
      await bridge.removeExactChapter({ href });
      if (removal.current === request && control.ownerDocument.activeElement === control)
        summary.current?.focus({ preventScroll: true });
      notifyOfflineBookChange({ kind: 'removed', href });
    } catch {
      if (removal.current === request) setRemoveFailed(true);
    } finally {
      if (removal.current === request) {
        removal.current = null;
        setRemoving(undefined);
      }
    }
  }

  return (
    <details
      data-slot="downloaded-chapters"
      className="group/downloads mx-auto min-w-0 max-w-3xl border-b px-4 sm:px-5"
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;
        const open = event.currentTarget.open;
        setExpanded(open);
        if (open) refresh();
      }}
    >
      <summary
        ref={summary}
        className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Download aria-hidden="true" className="size-4 shrink-0" />
        {m.book_reader_offline_downloads({}, options)}
        <ChevronDown aria-hidden="true" className="ms-auto size-4 shrink-0 group-open/downloads:rotate-180" />
      </summary>
      <div aria-busy={!observation || removing !== undefined} className="grid min-w-0 gap-2 pb-3">
        {!observation ? (
          <p role="status" className="text-sm text-muted-foreground">{m.candidate_loading({}, options)}</p>
        ) : null}
        {observation?.state === 'ready' ? (
          observation.chapters.length > 0 ? (
            <ul className="min-w-0 divide-y">
              {observation.chapters.map((chapter, index) => {
                const linkId = `${id}-${index}`;
                return (
                  <li key={chapter.href} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-1">
                    <div className="grid min-w-0">
                      <a
                        id={linkId}
                        href={chapter.href}
                        className="inline-flex min-h-11 items-center font-medium wrap-anywhere hover:underline"
                        onClick={(event) => {
                          if (
                            !navigate ||
                            event.defaultPrevented ||
                            event.button !== 0 ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.altKey ||
                            event.shiftKey
                          ) return;
                          event.preventDefault();
                          navigate(chapter.href);
                        }}
                      >
                        <bdi>{chapter.chapterTitle}</bdi>
                      </a>
                      <bdi className="text-sm text-muted-foreground wrap-anywhere">{chapter.publicationTitle}</bdi>
                    </div>
                    {typeof bridge.removeExactChapter === 'function' ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={removing !== undefined}
                        aria-describedby={linkId}
                        onClick={(event) => void remove(chapter.href, event.currentTarget)}
                      >
                        {m.book_reader_offline_remove({}, options)}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">{m.book_reader_offline_empty({}, options)}</p>
          )
        ) : null}
        {observation?.state === 'unavailable' || removeFailed ? (
          <p role="status" className="text-sm text-muted-foreground">{m.feed_action_unavailable({}, options)}</p>
        ) : null}
        {observation?.state === 'unavailable' ? (
          <Button type="button" variant="outline" className="min-h-11 w-fit" onClick={refresh}>
            {m.library_progress_retry({}, options)}
          </Button>
        ) : null}
      </div>
    </details>
  );
}
