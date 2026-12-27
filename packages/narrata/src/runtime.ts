import type { DocumentNode } from '@rezics/document';
import {
  type Chapter,
  type ChoiceOption,
  type Condition,
  choiceLimits,
  choiceMemoryKey,
  readVariant,
} from './choice.ts';
import { isVisit, saveLimits, type Position, type Visit } from './save.ts';

export function start(occurrenceId: string): Visit {
  return { parent: 0, selected: [], position: { occurrenceId, point: 0 }, returns: [], counters: [], ended: false };
}

export class InvalidMove extends Error {
  constructor(readonly reason: 'position' | 'selection' | 'limit') {
    super('Cannot advance Gamebook: ' + reason);
  }
}

export function allows(rules: readonly Condition[] | undefined, state: ReadonlyMap<string, number>): boolean {
  return (
    !rules ||
    rules.every(({ key, op, value }) => {
      const n = state.get(key) ?? 0;
      switch (op) {
        case 'eq':
          return n === value;
        case 'ne':
          return n !== value;
        case 'lt':
          return n < value;
        case 'le':
          return n <= value;
        case 'gt':
          return n > value;
        case 'ge':
          return n >= value;
      }
    })
  );
}

export type Option = ChoiceOption & { disabled: boolean };
export function decision(chapter: Pick<Chapter, 'choices'>, visit: Visit) {
  const { point } = visit.position;
  if (point > chapter.choices.length) throw new InvalidMove('position');
  const choice = visit.ended ? undefined : chapter.choices[point];
  const state = new Map(visit.counters.map(({ key, value }) => [key, value]));
  const options: Option[] = [];
  for (const option of choice?.options ?? []) {
    if (allows(option.visibleIf, state)) options.push({ ...option, disabled: !allows(option.enabledIf, state) });
  }
  const min = choice?.min ?? 1;
  const max = choice?.max ?? 1;
  const status = choice
    ? options.filter((o) => !o.disabled).length < min
      ? ('blocked' as const)
      : ('choose' as const)
    : visit.returns.length
      ? ('return' as const)
      : ('finished' as const);
  return { choice, options, min, max, status };
}
// Keep the source block anchor across alternatives. A decision index never depends on paragraph count.
function resolveProse(block: DocumentNode, state: ReadonlyMap<string, number>): DocumentNode {
  const variant = readVariant(block);
  if (!variant) return block;
  const text = variant.alternatives.find((row) => allows(row.when, state))?.text ?? String(block.attrs?.fallback);
  const content: DocumentNode[] = [];
  for (const [index, line] of text.replace(/\r\n?/g, '\n').split('\n').entries()) {
    if (index) content.push({ type: 'hardBreak' });
    if (line) content.push({ type: 'text', text: line });
  }
  return { type: 'paragraph', attrs: { id: block.attrs!.id! }, content };
}
export function passage(chapter: Chapter, visit: Visit) {
  const view = decision(chapter, visit);
  const { point } = visit.position;
  const from = point === 0 ? 0 : chapter.offsets[point - 1]! + 1;
  const blocks = visit.ended ? [] : chapter.blocks.slice(from, chapter.offsets[point]);
  if (!chapter.variants.length || !blocks.length) return { ...view, blocks };
  const state = new Map(visit.counters.map(({ key, value }) => [key, value]));
  return { ...view, blocks: blocks.map((block) => resolveProse(block, state)) };
}
export type Passage = ReturnType<typeof passage>;

export function destination(visit: Visit, option?: ChoiceOption): Position | undefined {
  const outcome = option?.outcome;
  if (outcome?.kind === 'call' || outcome?.kind === 'goto') return { occurrenceId: outcome.occurrenceId, point: 0 };
  if (outcome?.kind === 'continue') return { ...visit.position, point: visit.position.point + 1 };
  if (outcome?.kind === 'end') return;
  const previous = visit.returns.at(-1);
  return previous && { occurrenceId: previous.occurrenceId, point: previous.point };
}

/** A decision reads the same pre-choice state for every condition. Effects run once, in author order. */
export function advance(
  chapter: Pick<Chapter, 'choices'>,
  visit: Visit,
  parent: number,
  selection: readonly string[],
): Visit {
  const { status, min, max, options } = decision(chapter, visit);
  const chosen = new Set(selection);
  const selected = options.filter((o) => !o.disabled && chosen.has(o.id));
  if (status === 'choose') {
    if (
      chosen.size !== selection.length ||
      selected.length !== selection.length ||
      selected.length < min ||
      selected.length > max
    )
      throw new InvalidMove('selection');
  } else if (status !== 'return' || selection.length) throw new InvalidMove('selection');

  const state = new Map(visit.counters.map(({ key, value }) => [key, value]));
  for (const option of selected) {
    if (option.remember) state.set(choiceMemoryKey(visit.position.occurrenceId, option.id), 1);
    for (const { key, op, value } of option.effects ?? []) {
      const next = op === 'add' ? (state.get(key) ?? 0) + value : value;
      if (Math.abs(next) > choiceLimits.integer) throw new InvalidMove('limit');
      if (next === 0) state.delete(key);
      else state.set(key, next);
    }
  }
  const position = destination(visit, selected[0]);
  const kind = selected[0]?.outcome.kind ?? 'return';
  const returns = [...visit.returns];
  if (kind === 'call') returns.push({ ...visit.position, point: visit.position.point + 1, step: parent });
  const resumeStep = kind === 'return' ? returns.pop()?.step : undefined;
  const lastFork = status === 'choose' && options.filter((o) => !o.disabled).length > min ? parent : visit.lastFork;
  const next: Visit = {
    parent,
    transition: kind,
    ...(selected.length > 0 && { chosenAt: visit.position.occurrenceId }),
    ...(lastFork !== undefined && { lastFork }),
    ...(resumeStep !== undefined && { resumeStep }),
    selected: selected.map((o) => o.id),
    position: position ?? visit.position,
    returns: position ? returns : [],
    ended: !position,
    counters: Array.from(state, ([key, value]) => ({ key, value })),
  };
  if (parent >= saveLimits.visits || !isVisit(next)) throw new InvalidMove('limit');
  return next;
}
