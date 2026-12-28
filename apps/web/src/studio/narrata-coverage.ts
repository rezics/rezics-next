import {
  decision,
  sampleTrials,
  trialLimits,
  trialStateKey,
  type TrialRoute,
  type TrialStep,
  type TrialReason,
} from '@rezics/narrata';
import { chooseTrial, recordedRoute, rerunTrial, type TrialBook, type TrialPlay } from './narrata-trial-session';

type Prefix = { occurrenceId: string; route: TrialRoute; index: number; choicePointId: string };
type Answer = { id: string; number: number; single: boolean };
export type Alternative = Prefix & { answer: Answer };
export type Outcome = {
  step: number;
  route: TrialRoute;
  occurrenceId: string;
  reason?: TrialReason;
  recorded: boolean;
};
export type Coverage = {
  book: TrialBook;
  first: string;
  tried: number;
  truncated: boolean;
  alternatives: Alternative[];
  endings: Outcome[];
  stops: Outcome[];
};

function routeKey(steps: TrialStep[]) {
  return JSON.stringify(steps.map((step) => step.optionIds));
}

/** Keep observations from actual recorded inputs separate from the automatic explorer's moves. */
export async function inspectCoverage(
  book: TrialBook,
  first: string,
  prior: TrialPlay | undefined,
  saved: readonly { route: TrialRoute }[],
  signal: AbortSignal,
): Promise<Coverage> {
  const inputs: TrialRoute[] = [];
  for (const path of [prior, prior?.branch?.original]) {
    if (path && path.visits[0]!.position.occurrenceId === first) inputs.push(recordedRoute(path));
  }
  const limit = trialLimits.recordedSteps;
  for (const { route } of saved.slice(0, limit)) {
    if (route.entry === first && !inputs.some((r) => r.steps === route.steps)) inputs.push(route);
  }
  await book.verify(book.local.occurrenceId, signal);
  const { read, seen } = book.programs(signal);
  const report = await sampleTrials(read, first, inputs);
  signal.throwIfAborted();
  const states = new Map<string, { prefix: Prefix; options: Answer[]; taken: Set<string> }>();
  const endings = new Map<string, Outcome>();
  const stops = new Map<string, Outcome>();
  for (const [results, recorded] of [
    [report.recorded, true],
    [report.samples, false],
  ] as const) {
    for (const { route, visits, problem, status } of results) {
      for (const [index, visit] of visits.entries()) {
        const program = seen.get(visit.position.occurrenceId);
        if (!program || visit.ended) continue;
        const key = trialStateKey(visit);
        let state = states.get(key);
        if (!state) {
          const view = decision(program, visit);
          if (view.status !== 'choose' || !view.choice) continue;
          const prefix = {
            route,
            index,
            occurrenceId: visit.position.occurrenceId,
            choicePointId: view.choice.choicePointId,
          };
          const options = view.options.flatMap(({ id, disabled }, i) =>
            disabled ? [] : [{ id, number: i + 1, single: view.max === 1 }],
          );
          state = { prefix, options, taken: new Set() };
          states.set(key, state);
        }
        // An expected input after a changed rule or destination has not been played.
        if (recorded) for (const id of visits[index + 1]?.selected ?? []) state.taken.add(id);
      }
      if (status === 'open') continue;
      // Never copy the unverified tail of a long input into a bounded review.
      const bounded =
        problem?.reason === 'limit'
          ? { entry: first, steps: route.steps.slice(0, visits.length - 1), stop: null }
          : problem && route.steps.length > problem.step + 1
            ? { entry: first, steps: route.steps.slice(0, problem.step + 1), stop: null }
            : route;
      const outcome = {
        route: bounded,
        step: (problem?.step ?? visits.length - 1) + 1,
        occurrenceId: problem?.occurrenceId ?? visits.at(-1)!.position.occurrenceId,
        ...(problem && { reason: problem.reason }),
        recorded,
      };
      const list = problem ? stops : endings;
      const key = JSON.stringify([problem?.reason, routeKey(bounded.steps)]);
      if (!list.has(key)) list.set(key, outcome);
    }
  }
  let tried = 0;
  const alternatives: Alternative[] = [];
  for (const { prefix, options, taken } of states.values()) {
    for (const answer of options) {
      if (taken.has(answer.id)) tried++;
      else alternatives.push({ ...prefix, answer });
    }
  }
  return {
    book,
    first,
    tried,
    alternatives,
    endings: [...endings.values()],
    stops: [...stops.values()],
    truncated: report.truncated || saved.length > limit,
  };
}

export async function followChoice(
  coverage: Coverage,
  item: Alternative | Outcome,
  prior: TrialPlay | undefined,
  signal: AbortSignal,
) {
  const { book } = coverage;
  await book.verify(book.local.occurrenceId, signal);
  const route: TrialRoute =
    'answer' in item
      ? {
          entry: item.route.entry,
          steps: item.route.steps.slice(0, item.index),
          stop: { kind: 'decision', choicePointId: item.choicePointId },
        }
      : item.route;
  let next = await rerunTrial(book, route, signal);
  if ('answer' in item && !next.problem) {
    if (item.answer.single) next = await chooseTrial(next, [item.answer.id], signal);
    else next = { ...next, suggestion: item.answer };
  }
  const original = prior?.branch?.original ?? prior;
  if (!original) return next;
  let shared = 0;
  for (const step of next.steps) {
    const previous = original.steps[shared];
    if (
      !previous ||
      step.occurrenceId !== previous.occurrenceId ||
      step.choicePointId !== previous.choicePointId ||
      step.optionIds.length !== previous.optionIds.length ||
      step.optionIds.some((id, i) => id !== previous.optionIds[i])
    )
      break;
    shared++;
  }
  return { ...next, branch: { original, shared } };
}
