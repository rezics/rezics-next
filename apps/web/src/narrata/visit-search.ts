import { advance, InvalidMove, saveLimits } from '@rezics/narrata';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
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
export type DecisionPage = { hits: DecisionHit[]; next: number; omitted: boolean; interrupted?: true };
const limit = Symbol('search budget');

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
  const page = await session.source.read(end, signal);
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
  // Keep looking only within this search's existing caches. A sparse continuation
  // may read four more progress pages and at most one pair of new programs.
  let extra: { page: number; program: number } | undefined;
  async function permit(kind: 'page' | 'program') {
    check();
    if (extra && extra[kind]-- <= 0) throw limit;
    await nextVisibleRead(signal);
    check();
  }
  const timeline = new Timeline(
    page,
    {
      async read(step) {
        await permit('page');
        return session.source.read(step, signal);
      },
    },
    session.scope.gamebookEntryId,
  );
  const read = chapterReader(
    {
      chapter: (...args) => session.source.chapter(...args),
      async program(id, preference) {
        await permit('program');
        return session.source.program(id, preference, signal);
      },
    },
    reading.preference,
  );

  async function answer({ step, visit }: Stop): Promise<Answer | null> {
    const parent = await timeline.at(visit.parent);
    check();
    const from = parent.position.occurrenceId;
    const to = visit.position.occurrenceId;
    if (visit.chosenAt && visit.chosenAt !== from) return null;
    try {
      const [origin, landing] = extra ? [await read(from), await read(to)] : await Promise.all([read(from), read(to)]);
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
  return {
    timeline,
    answer,
    check,
    extend() {
      extra = { page: 4, program: 2 };
    },
  };
}

/** Search recorded decisions on every path, newest first. next is the next inclusive child step, or zero. */
export async function findDecisions(
  session: GamebookSession,
  reading: Reading,
  query: string,
  end: number,
  signal: AbortSignal,
  progress?: (page: DecisionPage) => void,
): Promise<DecisionPage> {
  const needle = fold(query);
  if (!needle || !Number.isInteger(end) || end < 1 || end > reading.timeline.page.count)
    throw new ReaderFailure('unavailable');
  const { timeline, answer, check, extend } = await openDecisions(session, reading, end, signal);
  const hits: DecisionHit[] = [];
  let omitted = false;
  let next = end;
  try {
    for (let window = 0; window < 8 && next && hits.length < saveLimits.page; window++) {
      check();
      const automatic = window >= 4;
      if (window === 4) {
        if (hits.length || omitted) break;
        extend();
      }
      const stops = await timeline.history(next);
      for (const stop of stops) {
        if (!stop.step || hits.length === saveLimits.page) break;
        check();
        if (stop.visit.selected.length) {
          const row = await answer(stop);
          if (!row) omitted = true;
          else {
            const { step, parent, from, to, choices } = row;
            const words = choices.flatMap((o) => (o.reply ? [o.label, o.reply] : [o.label]));
            const match = words.find((word) => fold(word).includes(needle));
            if (match || fold(from).includes(needle) || fold(to).includes(needle))
              hits.push({ step, parent, from, to, match: match ?? choices[0]!.label });
          }
        }
        next = stop.step - 1;
        if (automatic && (omitted || hits.length)) break;
      }
      check();
      if (automatic && (omitted || hits.length)) break;
      if (next) progress?.({ hits: hits.slice(), next, omitted });
    }
  } catch (error) {
    check();
    if (error !== limit) {
      if (next === end || (error instanceof ReaderFailure && (error.kind === 'denied' || error.kind === 'conflict')))
        throw error;
      // Keep the first unread step. A retry need not repeat completed reads.
      return { hits, next, omitted, interrupted: true };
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
