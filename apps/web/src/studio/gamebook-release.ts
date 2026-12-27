import { storyAddress } from './narrata-source-address';
import * as v from 'valibot';
import { getLocale } from '../paraglide/runtime.js';
import type { StudioResult } from './contract';
import { hostedId } from './hosted-contract';
import { gamebookReleaseCopy } from './gamebook-release-copy';

const problem = v.strictObject({
  reason: v.picklist(['missing_entry', 'empty_entry', 'invalid_choice', 'missing_destination', 'translation_mismatch']),
  ...storyAddress.entries,
  destinationId: v.exactOptional(hostedId),
});
export type GamebookProblem = v.InferOutput<typeof problem>;

export function gamebookProblemText(locale: keyof typeof gamebookReleaseCopy, problem: GamebookProblem) {
  const copy = gamebookReleaseCopy[locale];
  return problem.reason === 'empty_entry' && problem.choicePointId ? copy.blockedEntry : copy[problem.reason];
}

export function gamebookFailure(error: unknown, locale = getLocale()): StudioResult<never> | null {
  const parsed = v.safeParse(v.object({ value: v.object({ gamebook: problem }) }), error);
  if (!parsed.success) return null;
  const { gamebook } = parsed.output.value;
  return { ok: false, error: { kind: 'invalid', message: gamebookProblemText(locale, gamebook), gamebook } };
}
