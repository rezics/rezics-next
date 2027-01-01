import { useLayoutEffect, useMemo, useReducer, useState, type ReactNode, type Ref } from 'react';
import { useAccountSync } from '../../account-sync';
import { ArrowRight, Bookmark, Check } from 'lucide-react';
import { languageName } from '../../subject/language';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { OpenChapter } from './chapter-queue';
import { chapterMarks, chapterMarkScope, type ChapterMark } from './chapter-marks';
import { chapterMarkSync } from './chapter-mark-sync';
import type { AvailableChapter, CheckChapter } from './hosted-checkpoint-comparison';
import { hostedCheckpointHref, type HostedCheckpointHref, type HostedCheckpointItem } from './hosted-checkpoint-source';
import type { CheckpointUpdate } from './hosted-checkpoint-update';
import { readingNowCopy } from './reading-now-copy';

// Only an expanded Books window asks for comparisons. One slow title should not block its neighbours.
function useReadingChanges(viewer: string, items: HostedCheckpointItem[], check: CheckChapter) {
  const [observations, setObservations] = useState(() => new Map<AvailableChapter, CheckpointUpdate>());
  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setObservations(new Map());
    const pending = items.filter((item): item is AvailableChapter => item.availability === 'available');
    async function read() {
      while (!signal.aborted) {
        const item = pending.shift();
        if (!item) return;
        const result = await check(item, signal).catch(() => ({ state: 'unavailable' as const }));
        if (signal.aborted) return;
        setObservations((old) => new Map(old).set(item, result));
      }
    }
    void read();
    void read();
    return () => controller.abort();
  }, [items, viewer, check]);
  return observations;
}

type Props = {
  viewer: string;
  items: HostedCheckpointItem[];
  check: CheckChapter;
  locale: Locale;
  bookHref: HostedCheckpointHref;
  openChapter: OpenChapter;
  listRef: Ref<HTMLUListElement> | undefined;
  clue: (item: AvailableChapter) => ReactNode;
  saveTime: (item: AvailableChapter) => ReactNode;
};

const destination =
  'ui-control-sm inline-flex min-w-0 max-w-full items-center gap-x-1.5 rounded-sm text-start text-destination underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** The list may predate a save on another device. Preserve the advertised action on arrival. */
export function savedChapterAction(item: AvailableChapter, locale: Locale, bookHref: HostedCheckpointHref) {
  return item.hasSavedPosition
    ? { href: hostedCheckpointHref(item, locale, bookHref), label: m.book_reader_checkpoint_resume({}, { locale }) }
    : {
        href: hostedCheckpointHref(item, locale, bookHref, 'chapter'),
        label: m.library_hosted_chapter_start({}, { locale }),
      };
}

export function ReadingNow({ viewer, items, check, locale, bookHref, openChapter, listRef, clue, saveTime }: Props) {
  const observations = useReadingChanges(viewer, items, check);
  const adapter = useMemo(() => chapterMarkSync(viewer), [viewer]);
  const [revision, received] = useReducer((n: number) => n + 1, 0);
  const { enabled } = useAccountSync(adapter, received);
  const options = { locale };
  const copy = readingNowCopy[locale];
  return (
    <ul ref={listRef} aria-label={copy.title} className="divide-y text-sm wrap-anywhere">
      {items.map((item, index) => {
        if (item.availability !== 'available')
          return (
            <li key={index} className="py-3 text-muted-foreground">
              {m.book_reader_checkpoint_withheld({}, options)}
            </li>
          );
        const observation = observations.get(item);
        const action = savedChapterAction(item, locale, bookHref);
        const language = item.bodyLanguage ?? item.resolvedLanguage;
        const edition = clue(item);
        const link = {
          'data-history-return-key': item.subjectId,
          hrefLang: language,
          onClick: openChapter,
          className: destination,
        };
        const name = (
          <>
            <bdi lang={item.work?.language ?? language}>{item.work?.value ?? item.title}</bdi>
            {edition && <> · {edition}</>}
          </>
        );
        return (
          <li
            key={item.subjectId + ':' + index}
            className="grid min-w-0 gap-x-6 gap-y-1 py-3 @2xl/checkpoints:grid-cols-2"
          >
            <div className="min-w-0">
              <h3 className="font-semibold">{name}</h3>
              <div className="flex flex-wrap items-baseline gap-x-2 text-muted-foreground">
                {item.work && <bdi lang={language}>{item.title}</bdi>}
                {language && <bdi>{languageName(language, locale) ?? language}</bdi>}
                {saveTime(item)}
              </div>
              {observation?.state !== 'stale' && (
                <div className="flex flex-wrap items-center gap-x-4 font-medium">
                  <a {...link} href={action.href}>
                    <Bookmark className="size-4 shrink-0" aria-hidden />
                    {action.label}
                    <span className="sr-only">{name}</span>
                  </a>
                  {item.hasSavedPosition && (
                    <a {...link} href={hostedCheckpointHref(item, locale, bookHref, 'chapter')}>
                      {m.library_hosted_chapter_start({}, options)}
                      <span className="sr-only">{name}</span>
                    </a>
                  )}
                </div>
              )}
            </div>
            <div className="grid min-w-0 content-center justify-items-start gap-y-1 text-muted-foreground">
              <CurrentChoices
                viewer={viewer}
                revision={revision}
                enabled={enabled}
                locale={locale}
                item={item}
                result={observation}
                name={name}
                openChapter={openChapter}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CurrentChoices({
  viewer,
  revision,
  enabled,
  locale,
  item,
  result,
  name,
  openChapter,
}: {
  viewer: string;
  revision: number;
  enabled: boolean;
  locale: Locale;
  item: AvailableChapter;
  result: CheckpointUpdate | undefined;
  name: ReactNode;
  openChapter: OpenChapter;
}) {
  const options = { locale };
  const copy = readingNowCopy[locale];
  const [mark, setMark] = useState<ChapterMark | null>();
  const target = result?.state === 'ready' && result.next.state === 'available' ? result.next.target : undefined;
  useLayoutEffect(() => {
    setMark(undefined);
    if (!target) return;
    const controller = new AbortController();
    const scope = chapterMarkScope(
      viewer,
      item.subjectId,
      item.catalogueId,
      item.bodyLanguage ?? item.resolvedLanguage,
    );
    void chapterMarks(scope, [target], controller.signal).then((marks) => {
      if (!controller.signal.aborted) setMark(marks?.get(target.occurrence) ?? null);
    });
    return () => controller.abort();
  }, [viewer, item, target, revision]);
  if (!result) return <p role="status">{m.gaprelease_checking({}, options)}</p>;
  if (result.state !== 'ready') {
    return (
      <p role="status">
        {result.state === 'stale'
          ? m.library_hosted_save_changed({}, options)
          : result.state === 'language'
            ? m.library_hosted_language_missing({}, options)
            : result.state === 'unavailable' || result.state === 'changed'
              ? m.gapedition_error({}, options)
              : m.gapedition_missing({}, options)}
      </p>
    );
  }
  const { chapter, next } = result;
  const language = item.bodyLanguage ?? item.resolvedLanguage;
  function action(label: string, target: { title: string; href: string }) {
    return (
      <a
        className={destination}
        data-history-return-key={item.subjectId}
        href={target.href}
        hrefLang={language}
        onClick={openChapter}
      >
        <ArrowRight aria-hidden className="size-4 shrink-0" />
        <span>
          <span className="font-semibold">{label}</span> · <bdi lang={language}>{target.title}</bdi>
          <span className="sr-only">{name}</span>
        </span>
      </a>
    );
  }
  return (
    <>
      {chapter.state === 'revised' && action(copy.revised, chapter)}
      {next.state === 'available' ? (
        <>
          {action(
            next.change === 'appended'
              ? copy.appended
              : next.change === 'different'
                ? copy.different
                : next.change === 'revised'
                  ? copy.revisedNext
                  : m.book_reader_next({}, options),
            next,
          )}
          {mark === 'read' && (
            <span className="inline-flex items-center gap-1 text-xs">
              <Check aria-hidden className="size-4" />
              {enabled ? m.chapterqueue_read({}, options) : copy.marked}
            </span>
          )}
          {mark === 'changed' && <span>{m.chapterqueue_changed({}, options)}</span>}
          {mark === null && <span>{m.chapterqueue_storage({}, options)}</span>}
        </>
      ) : (
        <p>{next.state === 'end' ? m.gaprelease_end({}, options) : m.gaprelease_next_unavailable({}, options)}</p>
      )}
      {chapter.state === 'same' && (next.state !== 'available' || !next.change) && action(copy.same, chapter)}
    </>
  );
}
