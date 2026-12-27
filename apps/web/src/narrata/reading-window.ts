import type { GamebookSource } from './contract';
import { chapterReader, selectedOptions, type Reading, type Stop } from './session';

/** Keep three confirmed passages alongside the active one. Page through older text without
 * changing the cursor or walking unrelated branches. A call can return across many visits. */
export const windowSize = 4;
export type TextStop = Stop & Pick<Reading, 'selection'>;
export type WindowRequest = { end: number; later: number[] };

export function precedingStep({ step, visit }: Stop) {
  if (!step) return;
  if (visit.transition === 'continue' || visit.ended) return visit.parent;
  if (visit.transition === 'return') return visit.resumeStep;
}

function adjacent(before: Stop, after: Stop) {
  return (
    precedingStep(after) === before.step &&
    before.step < after.step &&
    before.visit.position.occurrenceId === after.visit.position.occurrenceId &&
    before.visit.position.point + (after.visit.ended ? 0 : 1) === after.visit.position.point
  );
}

function current({ step, visit, selection }: Reading): TextStop {
  return { step, visit, selection };
}

/** A goto may reopen the same chapter. Even then, old prose must end at the jump. */
export function advanceWindow(previous: TextStop[], reading: Reading) {
  const row = current(reading);
  const index = previous.findIndex(({ step }) => step === reading.step);
  if (index >= 0) return [...previous.slice(0, index), row];
  const parent = previous.findIndex((item) => adjacent(item, row));
  return parent < 0 ? [row] : [...previous.slice(0, parent + 1), row].slice(-windowSize);
}

export async function loadWindow(reading: Reading, end: number, source: GamebookSource) {
  const { timeline, chapter } = reading;
  const read = chapterReader(source, reading.preference, chapter);
  const last = end === reading.step ? current(reading) : { step: end, visit: await timeline.at(end), selection: null };
  if (last.visit.position.occurrenceId !== chapter.occurrenceId) throw new Error('Invalid chapter in reading history');
  const rows: TextStop[] = [last];
  while (rows.length < windowSize) {
    const next = rows[0]!;
    const step = precedingStep(next);
    if (step === undefined) break;
    const visit = await timeline.at(step);
    if (!adjacent({ step, visit }, next)) break;
    // A returned answer belongs to the detour. Do not infer it from the caller's choices.
    if (next.step !== reading.step) {
      const parent =
        next.visit.parent === step || !next.visit.selected.length ? visit : await timeline.at(next.visit.parent);
      next.selection = await selectedOptions(read, parent, next.visit);
    }
    rows.unshift({ step, visit, selection: null });
  }
  return rows;
}
