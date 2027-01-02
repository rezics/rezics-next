import { RezicsMark } from '@rezics/ui/rezics-mark';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, Download } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { DownloadActions, DownloadMenu } from './download-actions';
import { downloadChoices } from './download-choices';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import {
  bridgeForNativeHost,
  notifyOfflineBookChange,
  readDownloadedChapters,
  subscribeOfflineBookChanges,
  watchDownloadScope,
} from './download-host';
import type { DownloadedChapter } from './download-selection';

type Observation = { state: 'ready'; chapters: DownloadedChapter[] } | { state: 'unavailable' };

/** The native host supplies a bounded metadata list. Opening a row follows the ordinary exact Reader link. */
export function DownloadedBookChapters({
  locale,
  navigate,
  currentHref,
  standalone = false,
}: {
  locale: Locale;
  navigate?: (href: string) => void;
  currentHref?: string | undefined;
  standalone?: boolean;
}) {
  const [bridge, setBridge] = useState<ReturnType<typeof bridgeForNativeHost>>();
  const [expanded, setExpanded] = useState(standalone);
  const [revision, setRevision] = useState(0);
  const [observation, setObservation] = useState<Observation>();
  const [removing, setRemoving] = useState(false);
  const [actions, setActions] = useState<string>();
  const reading = useRef<AbortController | null>(null);
  const summary = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const options = { locale };

  const refresh = useCallback(() => {
    reading.current?.abort();
    setActions(undefined);
    setObservation(undefined);
    setRevision((current) => current + 1);
  }, []);

  useEffect(() => {
    const current = bridgeForNativeHost();
    if (typeof current?.listExactChapters !== 'function') return;
    setBridge(current);
    const stop = subscribeOfflineBookChanges((change) => {
      if (change.kind === 'listed' || bridgeForNativeHost() !== current) return;
      if (change.kind === 'saved' && change.inventory && reading.current) {
        reading.current.abort();
        setActions(undefined);
        setObservation({ state: 'ready', chapters: change.inventory });
      } else refresh();
    });
    const stopScope = watchDownloadScope(current, () => {
      setRemoving(false);
      refresh();
    });
    return () => {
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
        if (signal.aborted || bridgeForNativeHost() !== bridge) return;
        const chapters = readDownloadedChapters(value);
        setObservation(chapters ? { state: 'ready', chapters } : { state: 'unavailable' });
        if (chapters) notifyOfflineBookChange({ kind: 'listed', inventory: chapters });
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

  const choices = observation?.state === 'ready' ? downloadChoices(observation.chapters, locale, currentHref) : [];
  const grouped = choices.some((choice) => choice.related) && choices.some((choice) => !choice.related);
  const groupVersion = grouped && choices.find((choice) => choice.related && choice.version)?.version;
  const inventory = (
    <div aria-busy={!observation || removing} className="grid min-w-0 gap-2 pb-3">
      {!observation ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.candidate_loading({}, options)}
        </p>
      ) : null}
      {observation?.state === 'ready' ? (
        observation.chapters.length > 0 ? (
          <>
            {currentHref && <p className="text-sm text-muted-foreground">{m.book_reader_offline_order({}, options)}</p>}
            <ul className="min-w-0 divide-y">
              {choices.map((chapter, index) => {
                const linkId = `${id}-${index}`;
                return (
                  <li key={chapter.href} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-2">
                    {grouped && choices[index - 1]?.related !== chapter.related && (
                      <h3 className="col-span-full text-sm font-medium text-muted-foreground">
                        {chapter.related
                          ? m.book_reader_offline_same({}, options)
                          : m.book_reader_offline_other({}, options)}
                        {chapter.related && groupVersion && <bdi className="ms-2">{groupVersion}</bdi>}
                      </h3>
                    )}
                    <a
                      id={linkId}
                      aria-current={chapter.current ? 'page' : undefined}
                      href={chapter.href}
                      className="group/link grid min-h-11 content-center gap-0.5 rounded-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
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
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <bdi className="font-semibold group-hover/link:underline">{chapter.chapterTitle}</bdi>
                        {chapter.current && (
                          <span className="text-sm font-medium">{m.book_reader_offline_current({}, options)}</span>
                        )}
                      </span>
                      <span className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
                        <bdi>{chapter.publicationTitle}</bdi>
                        <bdi>{chapter.language}</bdi>
                        {chapter.version && (
                          <bdi className={chapter.related && groupVersion ? 'sr-only' : undefined}>
                            {m.book_reader_offline_version({ id: chapter.version }, options)}
                          </bdi>
                        )}
                        {chapter.pins.map((pin) => (
                          <bdi key={pin}>{pin}</bdi>
                        ))}
                      </span>
                    </a>
                    {typeof bridge.removeExactChapter === 'function' ? (
                      <DownloadMenu
                        chapter={chapter}
                        locale={locale}
                        describedBy={linkId}
                        open={actions === chapter.href}
                        removing={removing}
                        onOpenChange={(open) => setActions(open ? chapter.href : undefined)}
                      >
                        <DownloadActions
                          bridge={bridge}
                          chapter={chapter}
                          locale={locale}
                          onBusy={setRemoving}
                          onFocusAfterRemoval={() =>
                            requestAnimationFrame(() => (title.current ?? summary.current)?.focus())
                          }
                        />
                      </DownloadMenu>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {m.book_reader_offline_empty({}, options)}
          </p>
        )
      ) : null}
      {observation?.state === 'unavailable' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.book_reader_offline_list_failed({}, options)}
        </p>
      ) : null}
      {observation?.state === 'unavailable' ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control w-fit"
          onClick={() => {
            (title.current ?? summary.current)?.focus();
            refresh();
          }}
        >
          {m.library_progress_retry({}, options)}
        </Button>
      ) : null}
    </div>
  );

  if (standalone)
    return (
      <section data-slot="downloaded-chapters" className="mx-auto max-w-3xl py-6">
        <h1 ref={title} tabIndex={-1} className="mb-4 flex items-center gap-3 font-work-title text-2xl font-semibold">
          <RezicsMark product="reader" />
          {m.book_reader_offline_downloads({}, options)}
        </h1>
        {inventory}
      </section>
    );

  return (
    <details
      data-slot="downloaded-chapters"
      open={expanded}
      className="group/downloads mx-auto w-full min-w-0 max-w-3xl border-b"
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;
        const open = event.currentTarget.open;
        setExpanded(open);
        if (open) refresh();
        else if (!removing) setActions(undefined);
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
      {inventory}
    </details>
  );
}
