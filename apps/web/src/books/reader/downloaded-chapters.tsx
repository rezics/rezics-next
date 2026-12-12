import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, Download } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import {
  bridgeForNativeHost,
  notifyOfflineBookChange,
  readDownloadedChapters,
  subscribeOfflineBookChanges,
  type DownloadedChapter,
} from './native-offline';

type Observation = { state: 'ready'; chapters: DownloadedChapter[] } | { state: 'unavailable' };

/** The native host supplies a bounded metadata list. Opening a row follows the ordinary exact Reader link. */
export function DownloadedBookChapters({
  locale,
  navigate,
  initiallyOpen = false,
}: {
  locale: Locale;
  navigate?: (href: string) => void;
  initiallyOpen?: boolean;
}) {
  const [bridge, setBridge] = useState<ReturnType<typeof bridgeForNativeHost>>();
  const [expanded, setExpanded] = useState(initiallyOpen);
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
    const stopScope = current.onScopeChanged?.(() => {
      removal.current = null;
      setRemoving(undefined);
      setRemoveFailed(false);
      refresh();
    });
    return () => {
      removal.current = null;
      stop();
      stopScope?.();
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
        if (signal.aborted) return;
        const chapters = readDownloadedChapters(value);
        setObservation(chapters ? { state: 'ready', chapters } : { state: 'unavailable' });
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
      if (removal.current !== request) return;
      if (control.ownerDocument.activeElement === control) summary.current?.focus({ preventScroll: true });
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
      open={expanded}
      className="group/downloads mx-auto min-w-0 max-w-3xl border-b"
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;
        const open = event.currentTarget.open;
        setExpanded(open);
        if (open) refresh();
      }}
    >
      <NativeDisclosureSummary
        ref={summary}
        className="ui-control flex cursor-pointer items-center gap-2 text-sm font-medium no-underline hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Download aria-hidden="true" className="size-4 shrink-0" />
        {m.book_reader_offline_downloads({}, options)}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/downloads:rotate-180" />
      </NativeDisclosureSummary>
      <div aria-busy={!observation || removing !== undefined} className="grid min-w-0 gap-2 pb-3">
        {!observation ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.candidate_loading({}, options)}
          </p>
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
                        className="ui-control-sm inline-flex items-center font-medium hover:underline"
                        onClick={(event) => {
                          if (
                            !navigate ||
                            event.defaultPrevented ||
                            event.button !== 0 ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.altKey ||
                            event.shiftKey
                          )
                            return;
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
                        size="sm"
                        type="button"
                        variant="outline"
                        className="ui-control-sm"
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
            <p role="status" className="text-sm text-muted-foreground">
              {m.book_reader_offline_empty({}, options)}
            </p>
          )
        ) : null}
        {observation?.state === 'unavailable' || removeFailed ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.feed_action_unavailable({}, options)}
          </p>
        ) : null}
        {observation?.state === 'unavailable' ? (
          <Button type="button" variant="outline" className="ui-control w-fit" onClick={refresh}>
            {m.library_progress_retry({}, options)}
          </Button>
        ) : null}
      </div>
    </details>
  );
}
