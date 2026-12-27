import { decision, saveLimits } from '@rezics/narrata';
import { ReaderFailure } from './contract';
import { chapterReader, selectedOptions, type GamebookSession, type Reading } from './session';

export type VisitFilter = 'all' | 'bookmarks' | 'endings';
export type VisitRow = {
  step: number;
  parent: number;
  fork: number | undefined;
  title: string | null;
  choice: string;
  ending: boolean;
  retry: boolean;
};

/** Read at most one display window. A branch can reach back thousands of steps, so never walk
 * unseen parents just to supply a caption. A withdrawn chapter also withholds its marker label. */
export async function visitRows(session: GamebookSession, reading: Reading, filter: VisitFilter, offset: number) {
  const { timeline } = reading;
  const { count, endings, markers } = timeline.page;
  const index =
    filter === 'endings' ? (endings ?? []) : filter === 'bookmarks' ? (markers?.map(({ step }) => step) ?? []) : null;
  const stops = index
    ? await Promise.all(
        index.slice(offset, offset + saveLimits.page).map(async (step) => ({ step, visit: await timeline.at(step) })),
      )
    : await timeline.history(count - offset);
  const read = chapterReader(session.source, reading.preference, reading.chapter);
  const parents = new Map(stops.map(({ step, visit }) => [step, visit]));
  const rows = await Promise.all(
    stops.map(async ({ step, visit }): Promise<VisitRow> => {
      const parent = parents.get(visit.parent);
      const base = { step, parent: visit.parent, fork: visit.lastFork };
      try {
        const chapter = await read(visit.position.occurrenceId);
        const selected =
          step === reading.step && reading.chapter.document
            ? reading.selection
            : step
              ? await selectedOptions(read, parent, visit)
              : [];
        return {
          ...base,
          title: chapter.title,
          choice: selected?.map(({ label }) => label).join(' · ') ?? '',
          ending: decision(chapter.program, visit).status === 'finished',
          retry: false,
        };
      } catch (error) {
        return {
          ...base,
          title: null,
          choice: '',
          ending: false,
          retry: !(error instanceof ReaderFailure && error.kind === 'denied'),
        };
      }
    }),
  );
  const groups = new Map<number | undefined, VisitRow[]>();
  for (const row of rows) {
    const group = groups.get(row.fork);
    if (group) group.push(row);
    else groups.set(row.fork, [row]);
  }
  return { groups, more: offset + stops.length < (index?.length ?? count + 1), retry: rows.some((row) => row.retry) };
}
