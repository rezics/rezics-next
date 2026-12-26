import type { DocumentSnapshot } from '@rezics/document';
import {
  compileChapter,
  InvalidStoryBlock,
  isVisit,
  readVariant,
  replayTrial,
  start,
  trialMove,
  trialLimits,
  type Chapter,
  type ChoiceOption,
  type StoryLocation,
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
import { hostedPublicationPointNative } from './hosted-actions';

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

export function markerFor(chapter: Chapter, location: StoryLocation) {
  if (location.markerId) return location.markerId;
  if (location.choicePointId) {
    const index = chapter.choices.findIndex((choice) => choice.choicePointId === location.choicePointId);
    if (index >= 0) return String(chapter.blocks[chapter.offsets[index]!]!.attrs!.id);
  }
  if (location.variantId) {
    const block = chapter.blocks.find((block) => readVariant(block)?.variantId === location.variantId);
    if (block) return String(block.attrs!.id);
  }
}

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
  private readonly cursors = new Set<string>();
  private cursor: string | null | undefined;

  constructor(readonly binding: TrialBinding) {
    this.source = createDraftSource(binding);
    this.local = structuredClone(binding.local);
  }

  get more() {
    return this.cursor !== null;
  }

  async next(signal: AbortSignal) {
    if (!this.more) return [];
    const page = await this.source.page(this.cursor ?? null, signal);
    if (page.nextCursor && this.cursors.has(page.nextCursor)) throw new DraftIssue('invalid');
    if (page.nextCursor) this.cursors.add(page.nextCursor);
    this.cursor = page.nextCursor;
    for (const item of page.items) this.directory.set(item.occurrenceId, item);
    return page.items;
  }

  async opening(signal: AbortSignal) {
    const { publicationId, outline, current } = this.binding;
    if (publicationId) {
      const result = await hostedPublicationPointNative.readMetadata(
        { catalogueId: outline.catalogueId, kind: 'publication', revisionId: publicationId },
        signal,
      );
      signal.throwIfAborted();
      if (!current() || (!result.ok && result.error.kind === 'denied')) throw new DraftIssue('retired');
      const configured = result.ok && result.value.gamebookEntryId;
      if (configured) {
        try {
          await this.verify(configured, signal);
          return configured;
        } catch (error) {
          if (!(error instanceof DraftIssue && error.kind === 'missing')) throw error;
        }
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

  async frame(occurrenceId: string, signal: AbortSignal): Promise<TrialFrame> {
    const row = await this.verify(occurrenceId, signal);
    const document =
      occurrenceId === this.local.occurrenceId ? this.local.body : (await this.source.read(row, signal)).body;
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

export type TrialPlay = {
  book: TrialBook;
  frame: TrialFrame;
  visits: Visit[];
  steps: TrialStep[];
  selected: ChoiceOption[] | null;
  simulation: boolean;
  problem?: TrialProblem;
};

export function recordedRoute(play: TrialPlay): TrialRoute {
  return { entry: play.visits[0]!.position.occurrenceId, steps: play.steps };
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

export async function chooseTrial(play: TrialPlay, ids: string[], signal: AbortSignal): Promise<TrialPlay> {
  const { book, frame, visits, steps } = play;
  const visit = visits.at(-1)!;
  await book.verify(visit.position.occurrenceId, signal);
  const move = trialMove(frame.chapter, visit, steps.length, ids);
  if (!move.ok) return { ...play, problem: move.problem };
  const destinationId = move.visit.position.occurrenceId;
  try {
    const next = destinationId === frame.row.occurrenceId ? frame : await book.frame(destinationId, signal);
    return {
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
        ...play,
        problem: { occurrenceId: destinationId, step: steps.length, ...error.location, reason: 'invalid' },
      };
    if (!(error instanceof DraftIssue) || error.kind !== 'missing') throw error;
    const { occurrenceId, choicePointId, optionIds } = move.step;
    return {
      ...play,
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
  const result = await replayTrial(read, route, undefined, trialLimits.recordedSteps);
  const { problem } = result;
  const visits = [...result.visits];
  // A missing or invalid destination leaves the last playable decision on screen.
  if (problem && !seen.has(visits.at(-1)!.position.occurrenceId)) visits.pop();
  if (!visits.length) throw new DraftIssue(problem?.reason === 'invalid' ? 'invalid' : 'missing');
  const steps = route.steps.slice(0, visits.length - 1);
  const last = steps.at(-1);
  const selected = last ? selectedOptions(seen.get(last.occurrenceId)!, last) : null;
  const frame = await book.frame(visits.at(-1)!.position.occurrenceId, signal);
  return { book, frame, visits, steps, selected, simulation: false, ...(problem && { problem }) };
}

export async function rewindTrial(play: TrialPlay, step: number, signal: AbortSignal): Promise<TrialPlay> {
  const { book, simulation } = play;
  const visits = play.visits.slice(0, step + 1);
  const steps = play.steps.slice(0, step);
  const last = steps.at(-1);
  const selected = last ? selectedOptions((await book.frame(last.occurrenceId, signal)).chapter, last) : null;
  const frame = await book.frame(visits.at(-1)!.position.occurrenceId, signal);
  return { book, frame, visits, steps, selected, simulation };
}
