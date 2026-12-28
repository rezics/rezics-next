import { useLayoutEffect, useState, type ReactNode, type Ref } from 'react';
import { ArrowRight, Bookmark, Check } from 'lucide-react';
import { languageName } from '../../subject/language';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { OpenChapter } from './chapter-queue';
import { chapterMarks, chapterMarkScope, type ChapterMark } from './chapter-marks';
import type { AvailableChapter, CheckChapter } from './hosted-checkpoint-comparison';
import { hostedCheckpointHref, type HostedCheckpointHref, type HostedCheckpointItem } from './hosted-checkpoint-source';
import type { CheckpointUpdate } from './hosted-checkpoint-update';
import { readingNowCopy } from './reading-now-copy';

type Observation = { result: CheckpointUpdate; mark?: ChapterMark | null };

// Only an expanded Books window asks for comparisons. One slow title should not block its neighbours.
function useReadingChanges(viewer: string, items: HostedCheckpointItem[], check: CheckChapter) {
  const [observations, setObservations] = useState(() => new Map<AvailableChapter, Observation>());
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
        const observation: Observation = { result };
        if (result.state === 'ready' && result.next.state === 'available') {
          const scope = chapterMarkScope(
            viewer,
            item.subjectId,
            item.catalogueId,
            item.bodyLanguage ?? item.resolvedLanguage,
          );
          const { target } = result.next;
          const marks = await chapterMarks(scope, [target], signal);
          if (signal.aborted) return;
          observation.mark = marks?.get(target.occurrence) ?? null;
        }
        setObservations((old) => new Map(old).set(item, observation));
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

export function ReadingNow({ viewer, items, check, locale, bookHref, openChapter, listRef, clue, saveTime }: Props) {
  const observations = useReadingChanges(viewer, items, check);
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
              {observation?.result.state !== 'stale' && (
                <div className="flex flex-wrap items-center gap-x-4 font-medium">
                  <a {...link} href={hostedCheckpointHref(item, locale, bookHref)}>
                    <Bookmark className="size-4 shrink-0" aria-hidden />
                    {item.hasSavedPosition
                      ? m.book_reader_checkpoint_resume({}, options)
                      : m.library_hosted_chapter_start({}, options)}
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
                locale={locale}
                item={item}
                observation={observation}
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
  locale,
  item,
  observation,
  name,
  openChapter,
}: {
  locale: Locale;
  item: AvailableChapter;
  observation: Observation | undefined;
  name: ReactNode;
  openChapter: OpenChapter;
}) {
  const options = { locale };
  const copy = readingNowCopy[locale];
  if (!observation) return <p role="status">{m.gaprelease_checking({}, options)}</p>;
  const { result, mark } = observation;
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
              {copy.marked}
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
