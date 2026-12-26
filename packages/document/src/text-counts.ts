// SPDX-License-Identifier: Apache-2.0

/** These scripts require more than a letter run for a useful word estimate. */
export const unspacedScript =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}]/u;

const unit = /[\p{L}\p{N}]/u;
const whitespace = /\s/u;

/** Count Unicode code points and runs in one pass, without a list of matches.
 * A single straight or curly apostrophe can join two letter/number runs.
 * If segmentation is needed, the run count is only an editor fallback. */
export function countDocumentText(text: string) {
  let characters = 0;
  let runs = 0;
  let needsSegmentation = false;
  let continuesRun = false;
  let previousUnit = false;
  for (const character of text) {
    if (!whitespace.test(character)) characters++;
    const currentUnit = unit.test(character);
    if (currentUnit && !continuesRun) runs++;
    if (!needsSegmentation && character.charCodeAt(0) > 127 && unspacedScript.test(character)) needsSegmentation = true;
    continuesRun = currentUnit || (previousUnit && (character === "'" || character === '’'));
    previousUnit = currentUnit;
  }
  return { characters, runs, needsSegmentation };
}
