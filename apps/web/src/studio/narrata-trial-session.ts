import type { PlaytestReport } from './narrata-report';
import type { DocumentSnapshot } from '@rezics/document';
import {
  compileChapter,
  InvalidStoryBlock,
  isVisit,
  replayTrial,
  start,
  trialMove,
  trialStop,
  type Chapter,
  type ChoiceOption,
  type TrialAddress,
  type TrialProblem,
  type TrialProgram,
  type TrialRead,
  type TrialRoute,
  type TrialStep,
  type Visit,
} from '@rezics/narrata';
import { sameBookDocument, sameBookSource, type BookDocument } from './contract';
import { createDraftSource, DraftIssue, type DraftBinding, type DraftChapter } from './narrata-draft';
import { sameHostedTarget } from './hosted-contract';

export type TrialBinding = DraftBinding & {
  publicationId?: string | null | undefined;
  local: {
    occurrenceId: string;
    language: string | null;
    exact: BookDocument;
    body: DocumentSnapshot;
    dirty: boolean;
    title: string;
  };
};

export type TrialFrame = {
  row: DraftChapter;
  document: DocumentSnapshot;
  chapter: Chapter;
};

export function addressedChoice(chapter: TrialProgram, step: TrialStep | TrialAddress) {
  return chapter.choices.find((choice) => choice.choicePointId === step.choicePointId);
}

export function selectedOptions(chapter: TrialProgram, step: TrialStep): ChoiceOption[] {
  return addressedChoice(chapter, step)?.options.filter((option) => step.optionIds.includes(option.id)) ?? [];
}

/**
 * The outline revision pins every language body, including chapters first visited after a detour.
 * The sole overlay is a copy of the author's active occurrence. Another reuse keeps its own version.
 */
export class TrialBook {
  readonly source: ReturnType<typeof createDraftSource>;
  readonly local: TrialBinding['local'];
  readonly directory = new Map<string, DraftChapter>();
  readonly labels = new Map<string, string>();
  readonly rows = new Map<string, DraftChapter>();
  skipped = 0;
  private readonly cursors = new Set<string>();
  private cursor: string | null | undefined;
  private position?: import('./outline-chapters').OutlinePosition;

  constructor(readonly binding: TrialBinding) {
    this.source = createDraftSource(binding);
    this.local = structuredClone(binding.local);
  }

  get more() {
    return this.cursor !== null;
  }

  async next(signal: AbortSignal) {
    if (!this.more) return [];
    const page = await this.source.page(this.cursor ?? null, signal, this.position);
    if (page.nextCursor && this.cursors.has(page.nextCursor)) throw new DraftIssue('invalid');
    if (page.nextCursor) this.cursors.add(page.nextCursor);
    this.cursor = page.nextCursor;
    this.position = page.position;
    this.skipped += page.skipped;
    for (const item of page.items) this.directory.set(item.occurrenceId, item);
    return page.items;
  }

  async opening(signal: AbortSignal) {
    const { publicationId } = this.binding;
    if (publicationId) {
      try {
        const configured = await this.source.publishedEntry(publicationId, signal);
        if (configured) {
          await this.verify(configured, signal);
          return configured;
        }
      } catch (error) {
        // A delayed metadata read can still point at a later chapter. Retry it before choosing an opening.
        if (!(error instanceof DraftIssue && error.kind === 'missing')) throw error;
      }
    }
    while (!this.directory.size && this.more) await this.next(signal);
    const first = this.directory.keys().next().value;
    if (!first) throw new DraftIssue('missing');
    return first;
  }

  option(id: string, optionId: string) {
    return this.labels.get(id + '/' + optionId) ?? optionId;
  }

  title(id: string) {
    return (this.rows.get(id) ?? this.directory.get(id))?.title ?? id;
  }

  async verify(occurrenceId: string, signal: AbortSignal) {
    const previous = this.rows.get(occurrenceId);
    const local = this.local.occurrenceId === occurrenceId;
    let row: DraftChapter;
    try {
      row = await this.source.chapter(occurrenceId, this.local.language, signal);
      const location = this.directory.get(occurrenceId);
      if (location) row = { ...row, number: location.number, path: location.path };
    } catch (error) {
      if ((local || previous) && error instanceof DraftIssue && error.kind === 'missing')
        throw new DraftIssue('retired');
      throw error;
    }
    if (
      (previous && (!sameHostedTarget(previous.target, row.target) || previous.language !== row.language)) ||
      (local &&
        (!sameBookSource(this.local.exact, row.target) ||
          (this.local.language && row.language && row.language !== this.local.language)))
    )
      throw new DraftIssue('retired');
    this.rows.set(occurrenceId, row);
    return row;
  }

  get overlay() {
    if (this.local.dirty) return 'unsaved';
    const pin = this.rows.get(this.local.occurrenceId);
    if (pin && !sameBookDocument(pin.target, this.local.exact)) return 'newer';
    return null;
  }

  async readDocument(occurrenceId: string, signal: AbortSignal) {
    const row = await this.verify(occurrenceId, signal);
    const document =
      occurrenceId === this.local.occurrenceId ? this.local.body : (await this.source.read(row, signal)).body;
    return { row, document };
  }

  async frame(occurrenceId: string, signal: AbortSignal): Promise<TrialFrame> {
    const { row, document } = await this.readDocument(occurrenceId, signal);
    const chapter = compileChapter(document);
    for (const choice of chapter.choices)
      for (const option of choice.options) this.labels.set(occurrenceId + '/' + option.id, option.label);
    return { row, document, chapter };
  }

  /** Only cache executable decisions within one bounded command. A UI action always proves access again. */
  programs(signal: AbortSignal) {
    const seen = new Map<string, TrialProgram>();
    const read: TrialRead = async (id) => {
      signal.throwIfAborted();
      if (!this.binding.current()) throw new DraftIssue('retired');
      const cached = seen.get(id);
      if (cached) return cached;
      try {
        const { chapter } = await this.frame(id, signal);
        const program = { choices: chapter.choices };
        seen.set(id, program);
        return program;
      } catch (error) {
        if (error instanceof DraftIssue && error.kind === 'missing') return null;
        throw error;
      }
    };
    return { read, seen };
  }
}

type TrialPath = {
  book: TrialBook;
  frame: TrialFrame;
  visits: Visit[];
  steps: TrialStep[];
  selected: ChoiceOption[] | null;
  simulation: boolean;
  problem?: TrialProblem;
  interrupted?: TrialRoute;
  attempted?: TrialStep;
  report?: PlaytestReport;
  currentOutcome?: TrialStep;
};

export type TrialPlay = TrialPath & {
  // Keep one frozen stop across repeated rewinds. The two paths share immutable visits.
  branch?: { original: TrialPath; shared: number };
  previous?: string[];
  suggestion?: { id: string; number: number };
};

export async function resumeTrial(play: TrialPlay, signal: AbortSignal) {
  const { book, frame } = play;
  await book.verify(book.local.occurrenceId, signal);
  if (frame.row.occurrenceId !== book.local.occurrenceId) await book.verify(frame.row.occurrenceId, signal);
  return play;
}

export function recordedRoute(play: TrialPlay): TrialRoute {
  // Resume can open an earlier failed replay after a repair. Its visible prefix
  // still needs to replay the rest of the original input, including the failed choice.
  if (play.attempted)
    return { entry: play.visits[0]!.position.occurrenceId, steps: [...play.steps, play.attempted], stop: null };
  return (
    play.interrupted ?? {
      entry: play.visits[0]!.position.occurrenceId,
      steps: play.steps,
      stop: trialStop(play.frame.chapter, play.visits.at(-1)!),
    }
  );
}

export async function startTrial(
  book: TrialBook,
  entry: string,
  signal: AbortSignal,
  markerId?: string,
  counters: Visit['counters'] = [],
): Promise<TrialPlay> {
  const frame = await book.frame(entry, signal);
  const visit = start(entry);
  if (markerId) {
    const point = frame.chapter.offsets.findIndex((offset) => frame.chapter.blocks[offset]?.attrs?.id === markerId);
    if (point < 0) throw new DraftIssue('invalid');
    visit.position.point = point;
    visit.counters = counters.filter((counter) => counter.value !== 0);
    if (!isVisit(visit)) throw new DraftIssue('invalid');
  }
  return { book, frame, visits: [visit], steps: [], selected: null, simulation: !!markerId };
}

export function sameTrialStep(a: TrialStep, b: TrialStep | undefined) {
  return (
    !!b &&
    a.occurrenceId === b.occurrenceId &&
    a.choicePointId === b.choicePointId &&
    a.transition === b.transition &&
    a.destinationId === b.destinationId &&
    a.optionIds.length === b.optionIds.length &&
    a.optionIds.every((id, i) => id === b.optionIds[i])
  );
}

export async function chooseTrial(play: TrialPlay, ids: string[], signal: AbortSignal): Promise<TrialPlay> {
  const { book, frame, visits, steps } = play;
  const visit = visits.at(-1)!;
  await book.verify(visit.position.occurrenceId, signal);
  const move = trialMove(frame.chapter, visit, steps.length, ids);
  const stopped = {
    book,
    frame,
    visits,
    steps,
    selected: play.selected,
    simulation: play.simulation,
    ...(play.branch && { branch: play.branch }),
  };
  if (!move.ok) return { ...stopped, problem: move.problem };
  const destinationId = move.visit.position.occurrenceId;
  try {
    const next = destinationId === frame.row.occurrenceId ? frame : await book.frame(destinationId, signal);
    let branch = play.branch;
    if (branch && branch.shared === steps.length && sameTrialStep(move.step, branch.original.steps[branch.shared]))
      branch = { ...branch, shared: branch.shared + 1 };
    return {
      ...(branch && { branch }),
      book,
      frame: next,
      visits: [...visits, move.visit],
      steps: [...steps, move.step],
      selected: selectedOptions(frame.chapter, move.step),
      simulation: play.simulation,
    };
  } catch (error) {
    if (error instanceof InvalidStoryBlock)
      return {
        ...stopped,
        attempted: move.step,
        problem: { occurrenceId: destinationId, step: steps.length, ...error.location, reason: 'invalid' },
      };
    if (!(error instanceof DraftIssue) || error.kind !== 'missing') throw error;
    const { occurrenceId, choicePointId, optionIds } = move.step;
    return {
      ...stopped,
      attempted: move.step,
      problem: {
        occurrenceId,
        destinationId,
        step: steps.length,
        reason: 'missing',
        ...(choicePointId && { choicePointId }),
        ...(optionIds[0] && { optionId: optionIds[0] }),
      },
    };
  }
}

export async function rerunTrial(book: TrialBook, route: TrialRoute, signal: AbortSignal): Promise<TrialPlay> {
  const { read, seen } = book.programs(signal);
  const result = await replayTrial(read, route);
  const { problem } = result;
  const visits = [...result.visits];
  // A missing or invalid destination leaves the last playable decision on screen.
  if (problem && !seen.has(visits.at(-1)!.position.occurrenceId)) visits.pop();
  if (!visits.length) throw new DraftIssue(problem?.reason === 'invalid' ? 'invalid' : 'missing');
  const steps = route.steps.slice(0, visits.length - 1);
  const last = steps.at(-1);
  const selected = last ? selectedOptions(seen.get(last.occurrenceId)!, last) : null;
  const frame = await book.frame(visits.at(-1)!.position.occurrenceId, signal);
  return { book, frame, visits, steps, selected, simulation: false, ...(problem && { problem, interrupted: route }) };
}

export async function rewindTrial(play: TrialPlay, step: number, signal: AbortSignal): Promise<TrialPlay> {
  const { book, simulation } = play;
  const visits = play.visits.slice(0, step + 1);
  const steps = play.steps.slice(0, step);
  const last = steps.at(-1);
  const selected = last ? selectedOptions((await book.frame(last.occurrenceId, signal)).chapter, last) : null;
  const frame = await book.frame(visits.at(-1)!.position.occurrenceId, signal);
  const original = play.branch?.original ?? play;
  return {
    book,
    frame,
    visits,
    steps,
    selected,
    simulation,
    previous: play.steps[step]!.optionIds,
    ...(!simulation && { branch: { original, shared: Math.min(step, play.branch?.shared ?? step) } }),
  };
}
