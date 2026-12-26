import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import { getLocale } from '../paraglide/runtime.js';
import type { StudioResult } from './contract';
import { hostedId } from './hosted-contract';
import { gamebookReleaseCopy } from './gamebook-release-copy';

const problem = v.strictObject({
  reason: v.picklist(['missing_entry', 'empty_entry', 'invalid_choice', 'missing_destination', 'translation_mismatch']),
  occurrenceId: hostedId,
  destinationId: v.exactOptional(hostedId),
  language: v.exactOptional(
    v.pipe(
      v.string(),
      v.check((language) => canonicalLanguageKey(language) === language),
    ),
  ),
});
export type GamebookProblem = v.InferOutput<typeof problem>;

export function gamebookFailure(error: unknown, locale = getLocale()): StudioResult<never> | null {
  const parsed = v.safeParse(v.object({ value: v.object({ gamebook: problem }) }), error);
  if (!parsed.success) return null;
  const { gamebook } = parsed.output.value;
  return { ok: false, error: { kind: 'invalid', message: gamebookReleaseCopy[locale][gamebook.reason], gamebook } };
}
