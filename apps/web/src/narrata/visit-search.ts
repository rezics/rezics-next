import { advance, InvalidMove, saveLimits } from '@rezics/narrata';
import { ReaderFailure } from './contract';
import { chapterReader, Timeline, type GamebookSession, type Reading, type Stop } from './session';

type Answer = {
  step: number;
  parent: number;
  from: string;
  to: string;
  choices: { label: string; reply?: string }[];
};

export type DecisionHit = Pick<Answer, 'step' | 'parent' | 'from' | 'to'> & { match: string };
export type DecisionPage = { hits: DecisionHit[]; next: number; omitted: boolean };

const fold = (text: string) => text.normalize().trim().replace(/\s+/gu, ' ').toLowerCase();

// An action gets a fresh progress read and a private, bounded program cache.
// Review never relies on the text or access decision from a previous search.
async function openDecisions(session: GamebookSession, reading: Reading, end: number, signal: AbortSignal) {
  function check() {
    signal.throwIfAborted();
    const state = session.snapshot();
    if (state.reading !== reading || state.refresh || state.busy) throw new ReaderFailure('conflict');
  }
  check();
  const page = await session.source.read(end);
  check();
  const expected = reading.timeline.page;
  if (
    page.generation !== expected.generation ||
    page.revision !== expected.revision ||
    page.epoch !== expected.epoch ||
    page.cursor !== expected.cursor ||
    page.count !== expected.count
  )
    throw new ReaderFailure('conflict');
  const timeline = new Timeline(page, session.source, session.scope.gamebookEntryId);
  const read = chapterReader(session.source, reading.preference);

  async function answer({ step, visit }: Stop): Promise<Answer | null> {
    const parent = await timeline.at(visit.parent);
    check();
    const from = parent.position.occurrenceId;
    const to = visit.position.occurrenceId;
    if (visit.chosenAt && visit.chosenAt !== from) return null;
    try {
      const [origin, landing] = await Promise.all([read(from), read(to)]);
      check();
      // Use the real parent, even when another path was appended between the two visits.
      // Do not resolve a stored ID against a different question or a hidden answer.
      const confirmed = advance(origin.program, parent, visit.parent, visit.selected);
      if (
        confirmed.position.occurrenceId !== to ||
        confirmed.position.point !== visit.position.point ||
        confirmed.ended !== visit.ended ||
        confirmed.transition !== visit.transition
      )
        return null;
      const selected = new Set(visit.selected);
      const options = origin.program.choices[parent.position.point]?.options ?? [];
      const choices = options
        .filter((option) => selected.has(option.id))
        .map(({ label, reply }) => ({ label, ...(reply && { reply }) }));
      return { step, parent: visit.parent, from: origin.title, to: landing.title, choices };
    } catch (error) {
      if (error instanceof InvalidMove || (error instanceof ReaderFailure && error.kind === 'denied')) return null;
      throw error;
    }
  }
  return { timeline, answer, check };
}

/** Search recorded decisions on every path, newest first. next is the next inclusive child step, or zero. */
export async function findDecisions(
  session: GamebookSession,
  reading: Reading,
  query: string,
  end: number,
  signal: AbortSignal,
): Promise<DecisionPage> {
  const needle = fold(query);
  if (!needle || !Number.isInteger(end) || end < 1 || end > reading.timeline.page.count)
    throw new ReaderFailure('unavailable');
  const { timeline, answer, check } = await openDecisions(session, reading, end, signal);
  const hits: DecisionHit[] = [];
  let omitted = false;
  let next = end;
  for (let window = 0; window < 4 && next && hits.length < saveLimits.page; window++) {
    check();
    const stops = await timeline.history(next);
    for (const stop of stops) {
      if (!stop.step || hits.length === saveLimits.page) break;
      check();
      next = stop.step - 1;
      if (!stop.visit.selected.length) continue;
      const row = await answer(stop);
      if (!row) {
        omitted = true;
        continue;
      }
      const { step, parent, from, to, choices } = row;
      const words = choices.flatMap((o) => (o.reply ? [o.label, o.reply] : [o.label]));
      const match = words.find((word) => fold(word).includes(needle));
      if (match || fold(from).includes(needle) || fold(to).includes(needle))
        hits.push({ step, parent, from, to, match: match ?? choices[0]!.label });
    }
  }
  check();
  return { hits, next, omitted };
}

/** Only confirmed ancestors and this answer. No sibling options, following steps, prose or save commands. */
export async function reviewDecision(session: GamebookSession, reading: Reading, step: number, signal: AbortSignal) {
  if (!Number.isInteger(step) || step < 1 || step > reading.timeline.page.count) throw new ReaderFailure('unavailable');
  const { timeline, answer, check } = await openDecisions(session, reading, step, signal);
  const rows: Answer[] = [];
  let omitted = false;
  for await (const stop of timeline.path(4, step)) {
    check();
    if (!stop.step) break;
    const row = await answer(stop);
    if (!row) {
      omitted = true;
      break;
    }
    rows.unshift(row);
  }
  check();
  return { rows, omitted };
}
