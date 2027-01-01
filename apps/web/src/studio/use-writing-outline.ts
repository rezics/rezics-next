import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useContinuousList } from '@rezics/ui/hooks/use-continuous-list';
import type { StudioFailure } from './contract';
import type { HostedOwnerViewer } from './hosted-contract';
import { readHostedChapterWindow } from './hosted-actions';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { chapterDestinations } from './narrata-choice';
import {
  chapterAddress,
  chapterRange,
  extendChapters,
  retiringChapters,
  type ChapterQuery,
  type ChapterRange,
  type Direction,
} from './chapter-window';

export type WritingVisit = {
  viewer: HostedOwnerViewer;
  catalogueId: string;
  revision: string;
  occurrenceId: string;
  locale: Locale;
  current: () => boolean;
  destinations: ReturnType<typeof chapterDestinations> | undefined;
  onNumber: (number: number | undefined) => void;
};

function interrupted(locale: Locale): StudioFailure {
  return { kind: 'unavailable', message: m.studio_book_structure_unavailable({}, { locale }) };
}

async function read(visit: WritingVisit, query: ChapterQuery, signal: AbortSignal) {
  const { catalogueId, revision, viewer, locale } = visit;
  if (signal.aborted || !visit.current()) return;
  try {
    const result = await readHostedChapterWindow({
      data: { catalogueId, revisionId: revision, expectedViewer: viewer, locale, query },
      signal,
    });
    if (signal.aborted || !visit.current()) return;
    if (!result.ok) return result.error;
    return chapterRange(result.value);
  } catch {
    if (!signal.aborted && visit.current()) return interrupted(locale);
  }
}

/** The exact position also labels the editor when its drawer is closed. The keyed
 * visit keeps one small starting range for reopening the drawer or clearing a search. */
export function useWritingAnchor(visit: WritingVisit) {
  const [anchor, setAnchor] = useState<ChapterRange | StudioFailure>();
  const [attempt, retry] = useState(0);
  const open = useEffectEvent(async (signal: AbortSignal) => {
    const result = await read(visit, { around: visit.occurrenceId }, signal);
    if (!result || signal.aborted) return;
    if ('items' in result) visit.destinations?.observe(visit.revision, result.items);
    visit.onNumber(
      'items' in result ? result.items.find((row) => row.occurrenceId === visit.occurrenceId)?.number : undefined,
    );
    setAnchor(result);
  });
  useEffect(() => {
    const request = new AbortController();
    void open(request.signal);
    return () => request.abort();
  }, [attempt]);
  return {
    anchor,
    retry: () => {
      setAnchor(undefined);
      retry(attempt + 1);
    },
    retire: (error: StudioFailure) => {
      visit.onNumber(undefined);
      setAnchor(error);
    },
  };
}

type Step = {
  direction: Direction;
  guard?: (() => boolean) | undefined;
  explicit?: boolean;
};

const initialSearch: Step = { direction: 'later' };
// After a useful result the scroll edge can prefetch only a short distance.
const sparseLimit = 10;

export function useWritingChapters(
  visit: WritingVisit,
  anchor: ChapterRange,
  search: string,
  panel: RefObject<HTMLElement | null>,
  retire: (error: StudioFailure) => void,
) {
  const number = chapterAddress(search);
  const outside = number !== undefined && (!Number.isSafeInteger(number) || number < 1 || number > anchor.chapterCount);
  const [range, show] = useState<ChapterRange | undefined>(search ? undefined : anchor);
  const [step, start] = useState<Step | undefined>(search && !outside ? initialSearch : undefined);
  const [failed, fail] = useState<Direction>();
  const [sparse, setSparse] = useState(0);
  const previous = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLDivElement>(null);
  const earlier = number === undefined && !!range && range.firstChapter > 1;
  const later = number === undefined && !!range && range.lastChapter < range.chapterCount;
  const searching = !!search && later && !range.items.length && !failed;
  const paused = !searching && sparse >= sparseLimit;
  const manual = (direction: Direction) => {
    if (step) return;
    fail(undefined);
    setSparse(0);
    start({ direction, explicit: true });
  };
  const remember = useContinuousList({
    region: panel,
    scrollContainer: panel,
    rowAttribute: 'data-chapter-row',
    automatic: true,
    enabled: later && !searching && !paused && failed !== 'later',
    edge: next,
    next: later ? String(range.lastChapter) : null,
    retiringKeys: range && retiringChapters(range, 'later'),
    onNext: (_, guard) => start((active) => active ?? { direction: 'later', guard }),
    previous: {
      edge: previous,
      enabled: earlier && !paused && failed !== 'earlier',
      cursor: earlier ? String(range.firstChapter) : undefined,
      retiringKeys: range && retiringChapters(range, 'earlier'),
      onPrevious: (guard) => start((active) => active ?? { direction: 'earlier', guard }),
    },
  });

  const load = useEffectEvent(async (request: Step, signal: AbortSignal) => {
    const { direction, guard, explicit } = request;
    const filter = search && number === undefined ? { search } : {};
    const query =
      direction === 'earlier'
        ? { throughChapter: range!.firstChapter - 1, ...filter }
        : { fromChapter: number ?? (range ? range.lastChapter + 1 : 1), ...filter };
    const page = await read(visit, query, signal);
    if (!page || signal.aborted) return;
    try {
      if ('kind' in page) {
        if (page.kind === 'unavailable' && !page.notFound) fail(direction);
        else retire(page);
        return;
      }
      if (page.chapterCount !== anchor.chapterCount) throw new Error('Chapter count changed');
      if (number !== undefined) page.items = page.items.filter((item) => item.number === number);
      const updated = range ? extendChapters(range, page, direction) : page;
      if (guard && !guard()) return;
      if (explicit && range) remember();
      if (page.items.length) visit.destinations?.observe(visit.revision, page.items);
      show(updated);
      setSparse(page.items.length ? 0 : sparse + 1);
    } catch {
      fail(direction);
    } finally {
      start(undefined);
    }
  });
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), [step]);
  useVisibleRead(step, !step ? null : step === initialSearch ? 220 : 0, () => {
    if (!step) return;
    const controller = new AbortController();
    active.current = controller;
    void load(step, controller.signal);
  });

  return { range, previous, next, earlier, later, pending: step?.direction, failed, paused, searching, manual, number };
}
