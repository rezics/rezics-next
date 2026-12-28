import { InvalidStoryBlock, type Choice, type StoryLocation } from './choice.ts';
import { advance, allows, decision, InvalidMove, start } from './runtime.ts';
import type { Visit } from './save.ts';

/** Studio records author intent and the expected transition, never translated text or array offsets. */
export type TrialAddress = StoryLocation & { occurrenceId: string };
export type TrialStep = {
  occurrenceId: string;
  choicePointId?: string;
  optionIds: string[];
  transition: NonNullable<Visit['transition']>;
  destinationId?: string;
};
type TrialStop = { kind: 'decision'; choicePointId: string } | { kind: 'finished' | 'return' };
// A sample that never reached its destination has no observed stop.
export type TrialRoute = { entry: string; steps: TrialStep[]; stop: TrialStop | null };
export type TrialProgram = { choices: Choice[] };
export type TrialRead = (occurrenceId: string) => Promise<TrialProgram | null>;
export type TrialReason =
  | 'missing'
  | 'invalid'
  | 'changed_decision'
  | 'changed_ending'
  | 'changed_outcome'
  | 'removed'
  | 'hidden'
  | 'disabled'
  | 'selection'
  | 'blocked'
  | 'limit'
  | 'loop';
export type TrialProblem = TrialAddress & {
  reason: TrialReason;
  step: number;
  destinationId?: string;
  failedRule?: number;
};
export type TrialResult = {
  route: TrialRoute;
  visits: Visit[];
  problem?: TrialProblem;
  status: 'finished' | 'open' | 'stopped';
};

export function trialAddress(chapter: TrialProgram, visit: Visit): TrialAddress {
  const { occurrenceId, point } = visit.position;
  const choice = visit.ended ? undefined : chapter.choices[point];
  return { occurrenceId, ...(choice && { choicePointId: choice.choicePointId }) };
}

/** The last unanswered decision matters even when every recorded input still matches. */
export function trialStop(chapter: TrialProgram, visit: Visit): TrialStop {
  const { choicePointId } = trialAddress(chapter, visit);
  if (choicePointId) return { kind: 'decision', choicePointId };
  return { kind: visit.returns.length ? 'return' : 'finished' };
}

function sameStop(expected: TrialStop, actual: TrialStop) {
  if (expected.kind === 'decision')
    return actual.kind === 'decision' && actual.choicePointId === expected.choicePointId;
  return actual.kind === expected.kind;
}

type Move = { ok: true; step: TrialStep; visit: Visit } | { ok: false; problem: TrialProblem };

/** Manual play and saved paths both pass through the reader's move validator. */
export function trialMove(
  chapter: TrialProgram,
  visit: Visit,
  step: number,
  optionIds: readonly string[],
  expected?: TrialStep,
): Move {
  const address = trialAddress(chapter, visit);
  const fail = (reason: TrialReason, optionId?: string, failedRule?: number): Move => ({
    ok: false,
    problem: {
      ...address,
      step,
      reason,
      ...(optionId && { optionId }),
      ...(failedRule !== undefined && failedRule >= 0 && { failedRule }),
    },
  });
  if (expected && (address.occurrenceId !== expected.occurrenceId || address.choicePointId !== expected.choicePointId))
    return fail('changed_decision');
  try {
    const { choice, options, status } = decision(chapter, visit);
    for (const id of optionIds) {
      const option = choice?.options.find((item) => item.id === id);
      if (!option) return fail('removed', id);
      const current = options.find((item) => item.id === id);
      if (!current || current.disabled) {
        const state = new Map(visit.counters.map(({ key, value }) => [key, value]));
        const group = current ? option.enabledIf : option.visibleIf;
        const failed = group?.findIndex((rule) => !allows([rule], state));
        return fail(current ? 'disabled' : 'hidden', id, failed);
      }
    }
    if (status === 'blocked') return fail('blocked');
    if (status === 'finished') return fail('changed_decision');
    const next = advance(chapter, visit, step, optionIds);
    const recorded: TrialStep = {
      ...address,
      optionIds: next.selected,
      transition: next.transition!,
      ...(!next.ended && { destinationId: next.position.occurrenceId }),
    };
    if (expected && (expected.transition !== recorded.transition || expected.destinationId !== recorded.destinationId))
      return fail('changed_outcome', optionIds[0]);
    return { ok: true, step: recorded, visit: next };
  } catch (error) {
    if (!(error instanceof InvalidMove)) throw error;
    return fail(error.reason === 'position' ? 'changed_decision' : error.reason);
  }
}

type Observation = (chapter: TrialProgram, visit: Visit) => void;

async function readStep(read: TrialRead, visit: Visit, step: number, previous?: TrialStep) {
  const { occurrenceId } = visit.position;
  try {
    const chapter = await read(occurrenceId);
    if (chapter) return { chapter };
    const at = previous?.destinationId === occurrenceId ? previous : null;
    const problem: TrialProblem = {
      occurrenceId: at?.occurrenceId ?? occurrenceId,
      ...(at?.choicePointId && { choicePointId: at.choicePointId }),
      ...(at?.optionIds[0] && { optionId: at.optionIds[0] }),
      destinationId: occurrenceId,
      step: at ? step - 1 : step,
      reason: 'missing',
    };
    return { problem };
  } catch (error) {
    if (!(error instanceof InvalidStoryBlock)) throw error;
    const problem: TrialProblem = { occurrenceId, step, reason: 'invalid', ...error.location };
    return { problem };
  }
}

export async function replayTrial(
  read: TrialRead,
  route: TrialRoute,
  observe?: Observation,
  maxSteps = Infinity,
): Promise<TrialResult> {
  const visits = [start(route.entry)];
  const stop = (problem: TrialProblem): TrialResult => ({ route, visits, problem, status: 'stopped' });
  for (let step = 0; ; step++) {
    const visit = visits[step]!;
    const expected = route.steps[step];
    const result = await readStep(read, visit, step, route.steps[step - 1]);
    if (result.problem) return stop(result.problem);
    const { chapter } = result;
    observe?.(chapter, visit);
    if (!expected) {
      const last = route.stop;
      if (last && !sameStop(last, trialStop(chapter, visit)))
        return stop({
          ...trialAddress(chapter, visit),
          step,
          reason: last.kind === 'finished' ? 'changed_ending' : 'changed_decision',
        });
      const status = decision(chapter, visit).status;
      if (status === 'blocked') return stop({ ...trialAddress(chapter, visit), step, reason: 'blocked' });
      return { route, visits, status: status === 'finished' ? 'finished' : 'open' };
    }
    if (step >= maxSteps) return stop({ ...trialAddress(chapter, visit), step, reason: 'limit' });
    const move = trialMove(chapter, visit, step, expected.optionIds, expected);
    if (!move.ok) return stop(move.problem);
    visits.push(move.visit);
  }
}

export const trialLimits = Object.freeze({ steps: 192, depth: 32, routes: 24, recordedSteps: 512 });
export type TrialCoverage = TrialAddress & { available: boolean; selected: boolean };
export type TrialReport = {
  recorded: TrialResult[];
  samples: TrialResult[];
  coverage: TrialCoverage[];
  warnings: TrialProblem[];
  explored: number;
  truncated: boolean;
};

// Yield combinations lazily. Even a valid decision can have far more combinations than the whole budget.
function* selections(ids: string[], min: number, max: number) {
  for (let count = min; count <= Math.min(max, ids.length); count++) {
    const indices = Array.from({ length: count }, (_, i) => i);
    while (true) {
      yield indices.map((index) => ids[index]!);
      let i = count - 1;
      while (i >= 0 && indices[i] === ids.length - count + i) i--;
      if (i < 0) break;
      indices[i] = indices[i]! + 1;
      for (let j = i + 1; j < count; j++) indices[j] = indices[j - 1]! + 1;
    }
  }
}

// Navigation metadata does not affect the interpreter. A repeated chapter with different flags is a new state.
export function trialStateKey(visit: Visit) {
  const place = ({ occurrenceId, point }: Visit['position']) => [occurrenceId, point];
  return JSON.stringify([
    place(visit.position),
    visit.ended,
    visit.returns.map(place),
    visit.counters.map(({ key, value }) => [key, value]).sort(([a], [b]) => (a! < b! ? -1 : a! > b! ? 1 : 0)),
  ]);
}

/**
 * Explore in breadth-first, authored option order. Saved inputs have their own budget and run first.
 * An observed cycle is a warning only while none of its observed continuations reach an ending.
 */
export async function sampleTrials(read: TrialRead, entry: string, saved: readonly TrialRoute[]): Promise<TrialReport> {
  const coverage = new Map<string, TrialCoverage>();
  const predecessors = new Map<string, Set<string>>();
  const exits = new Set<string>();
  const cycles = new Map<string, TrialProblem>();
  const warnings = new Map<string, TrialProblem>();
  const warn = (problem: TrialProblem) => {
    const { reason, occurrenceId, choicePointId, optionId } = problem;
    warnings.set(JSON.stringify([reason, occurrenceId, choicePointId, optionId]), problem);
  };
  function observe(chapter: TrialProgram, visit: Visit) {
    const { choice, options, status } = decision(chapter, visit);
    if (status === 'finished') exits.add(trialStateKey(visit));
    if (!choice) return;
    const place = trialAddress(chapter, visit);
    const enabled = new Set(options.filter((o) => !o.disabled).map((o) => o.id));
    for (const { id: optionId } of choice.options) {
      const key = place.occurrenceId + '/' + optionId;
      const item = coverage.get(key) ?? { ...place, optionId, available: false, selected: false };
      if (enabled.has(optionId) && status === 'choose') item.available = true;
      coverage.set(key, item);
    }
  }
  function edge(parent: Visit, next: Visit) {
    const key = trialStateKey(next);
    const sources = predecessors.get(key) ?? new Set();
    sources.add(trialStateKey(parent));
    predecessors.set(key, sources);
    for (const id of next.selected) coverage.get(parent.position.occurrenceId + '/' + id)!.selected = true;
  }

  const recorded: TrialResult[] = [];
  let remaining: number = trialLimits.recordedSteps;
  let truncated = false;
  for (const route of saved) {
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    const result = await replayTrial(read, route, observe, remaining);
    // Even a changed opening that rejects the first action consumes an attempted step.
    remaining -= Math.max(1, result.visits.length - 1);
    for (let i = 1; i < result.visits.length; i++) edge(result.visits[i - 1]!, result.visits[i]!);
    if (result.problem?.reason === 'limit') truncated = true;
    if (result.problem?.reason === 'blocked') warn(result.problem);
    recorded.push(result);
  }

  const samples: TrialResult[] = [];
  type Path = { steps: TrialStep[]; visits: Visit[]; seen: Set<string> };
  const pending: Path[] = [{ steps: [], visits: [start(entry)], seen: new Set() }];
  let explored = 0;
  while (pending.length && samples.length < trialLimits.routes) {
    const { visits, steps, seen } = pending.shift()!;
    const step = steps.length;
    const visit = visits[step]!;
    const route: TrialRoute = { entry, steps, stop: null };
    const stop = (problem: TrialProblem) => {
      samples.push({ route, visits, status: 'stopped', problem });
      if (problem.reason === 'limit') truncated = true;
      else if (problem.reason !== 'loop') warn(problem);
    };
    const result = await readStep(read, visit, step, steps.at(-1));
    if (result.problem) {
      stop(result.problem);
      continue;
    }
    const { chapter } = result;
    route.stop = trialStop(chapter, visit);
    const address = { ...trialAddress(chapter, visit), step };
    observe(chapter, visit);
    const { status, options, min, max } = decision(chapter, visit);
    if (status === 'finished') {
      samples.push({ route, visits, status: 'finished' });
      continue;
    }
    if (status === 'blocked') {
      stop({ ...address, reason: 'blocked' });
      continue;
    }
    const key = trialStateKey(visit);
    if (seen.has(key)) {
      const problem: TrialProblem = { ...address, reason: 'loop' };
      cycles.set(key, problem);
      stop(problem);
      continue;
    }
    if (step >= trialLimits.depth) {
      stop({ ...address, reason: 'limit' });
      continue;
    }
    const nextSeen = new Set(seen).add(key);
    const enabled = options.filter((o) => !o.disabled).map((o) => o.id);
    const pool = status === 'return' ? [[]] : selections(enabled, min, max);
    for (const ids of pool) {
      if (explored >= trialLimits.steps || samples.length >= trialLimits.routes) {
        truncated = true;
        if (samples.length < trialLimits.routes) stop({ ...address, reason: 'limit' });
        break;
      }
      explored++;
      const move = trialMove(chapter, visit, step, ids);
      if (!move.ok) {
        stop(move.problem);
        continue;
      }
      edge(visit, move.visit);
      pending.push({ steps: [...steps, move.step], visits: [...visits, move.visit], seen: nextSeen });
    }
  }
  for (const end of exits) for (const parent of predecessors.get(end) ?? []) exits.add(parent);
  for (const [key, problem] of cycles) if (!exits.has(key)) warn(problem);
  return {
    recorded,
    samples,
    coverage: [...coverage.values()],
    warnings: [...warnings.values()],
    explored,
    truncated: truncated || pending.length > 0,
  };
}
