import { choiceLimits, saveLimits, trialMove, type TrialRoute } from '@rezics/narrata';
import * as v from 'valibot';
import { DraftIssue } from './narrata-draft';
import { hostedId } from './hosted-contract';
import { storyAddress } from './narrata-source-address';
import { recordedRoute, type TrialBinding, type TrialBook, type TrialPlay } from './narrata-trial-session';

export const noteLimit = 500;
const { choicePointId, optionId, language } = storyAddress.entries;
const decisionId = v.unwrap(choicePointId);
const step = v.strictObject({
  occurrenceId: hostedId,
  choicePointId,
  optionIds: v.pipe(v.array(v.unwrap(optionId)), v.maxLength(choiceLimits.options)),
  transition: v.picklist(['goto', 'call', 'continue', 'return', 'end']),
  destinationId: v.exactOptional(hostedId),
});
const route = v.strictObject({
  entry: hostedId,
  steps: v.pipe(v.array(step), v.maxLength(saveLimits.trialVisits)),
  stop: v.nullable(
    v.union([
      v.strictObject({ kind: v.literal('decision'), choicePointId: decisionId }),
      v.strictObject({ kind: v.picklist(['finished', 'return']) }),
    ]),
  ),
});
const schema = v.strictObject({
  format: v.literal('rezics.playtest/1'),
  book: hostedId,
  language: v.nullable(v.unwrap(language)),
  outline: hostedId,
  editor: hostedId,
  revision: hostedId,
  unsaved: v.boolean(),
  route,
  note: v.pipe(v.string(), v.maxLength(noteLimit), v.regex(/^[^\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]*$/u)),
});
export type PlaytestReport = v.InferOutput<typeof schema>;

// Check only the shape of the recorded path. Narrata alone decides which moves are possible.
function connected({ entry, steps, stop }: TrialRoute) {
  let at: string | undefined = entry;
  for (const { occurrenceId, choicePointId, optionIds, destinationId, transition } of steps) {
    if (occurrenceId !== at || new Set(optionIds).size !== optionIds.length) return false;
    if (Boolean(choicePointId) !== Boolean(optionIds.length)) return false;
    if (!choicePointId && transition !== 'return') return false;
    if (optionIds.length > 1 && transition !== 'continue') return false;
    if (transition === 'continue' && destinationId !== at) return false;
    if (transition === 'end' && destinationId) return false;
    if (!destinationId && transition !== 'end' && transition !== 'return') return false;
    at = destinationId;
  }
  if (!at) return stop?.kind === 'finished';
  return stop !== null || steps.length > 0;
}

export async function readReport(
  file: File,
  binding: TrialBinding,
): Promise<PlaytestReport | 'limit' | 'invalid' | 'foreign'> {
  if (file.size > saveLimits.trialBytes) return 'limit';
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    const parsed = v.safeParse(schema, JSON.parse(text), { abortEarly: true });
    if (!parsed.success) {
      const issue = parsed.issues[0];
      return issue.type === 'max_length' && issue.path?.at(-1)?.key === 'steps' ? 'limit' : 'invalid';
    }
    const report = parsed.output;
    if (!connected(report.route)) return 'invalid';
    if (report.book !== binding.outline.catalogueId || report.language !== binding.local.language) return 'foreign';
    return report;
  } catch {
    return 'invalid';
  }
}

export function changedSource(report: PlaytestReport, { local, outline }: TrialBinding) {
  return (
    report.outline !== outline.revision ||
    report.editor !== local.occurrenceId ||
    report.revision !== local.exact.revisionId ||
    report.unsaved ||
    local.dirty
  );
}

export function makeReport(play: TrialPlay, note: string): PlaytestReport | 'limit' | 'invalid' {
  const { book, steps, simulation } = play;
  if (simulation || (play.problem && !play.attempted)) return 'invalid';
  if (steps.length + Number(!!play.attempted) > saveLimits.trialVisits) return 'limit';
  const {
    local,
    binding: { outline },
  } = book;
  const parsed = v.safeParse(schema, {
    format: 'rezics.playtest/1',
    book: outline.catalogueId,
    language: local.language,
    outline: outline.revision,
    editor: local.occurrenceId,
    revision: local.exact.revisionId,
    unsaved: local.dirty,
    route: recordedRoute(play),
    note,
  });
  if (!parsed.success || !connected(parsed.output.route)) return 'invalid';
  return reportBlob(parsed.output).size > saveLimits.trialBytes ? 'limit' : parsed.output;
}

export function reportBlob(report: PlaytestReport) {
  return new Blob([JSON.stringify(report)], { type: 'application/json' });
}

export async function verifyReport(book: TrialBook, route: TrialRoute, signal: AbortSignal) {
  // The final attempted destination may be missing. Only include placements actually read.
  const visited = new Set([book.local.occurrenceId, route.entry, ...route.steps.map((step) => step.occurrenceId)]);
  const destination = route.steps.at(-1)?.destinationId;
  if (destination && route.stop) visited.add(destination);
  for (const id of visited) await book.verify(id, signal);
}

// A changed outcome still has a valid selection. Compare the two targets without entering either chapter.
export async function explainReport(play: TrialPlay, report: PlaytestReport, signal: AbortSignal): Promise<TrialPlay> {
  const { problem, book, frame, visits } = play;
  if (problem?.reason !== 'changed_outcome') return { ...play, report };
  const step = report.route.steps[problem.step]!;
  const move = trialMove(frame.chapter, visits.at(-1)!, problem.step, step.optionIds);
  if (!move.ok) return { ...play, report };
  for (const id of [step.destinationId, move.step.destinationId]) {
    if (!id || book.rows.has(id)) continue;
    try {
      await book.verify(id, signal);
    } catch (error) {
      // Optional names must never hide the mismatch. Loss of access still retires the trial.
      if (!(error instanceof DraftIssue) || error.kind === 'retired') throw error;
    }
  }
  return { ...play, report, previous: step.optionIds, currentOutcome: move.step };
}
