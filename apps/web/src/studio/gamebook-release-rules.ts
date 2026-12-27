import type { DocumentSnapshot } from '@rezics/document';
import { choiceMemoryKey, readChoice, type Condition, type Effect } from '@rezics/narrata';
import type { Locale } from '../paraglide/runtime.js';
import { gamebookReleaseCopy } from './gamebook-release-copy';
import { authorCopy } from './narrata-author-copy';
import { choiceCopy } from './narrata-choice-copy';
import { describeRememberedRule, ruleText } from './narrata-rule-text';

type Rule = Condition | Effect;
type Chapter = { title: string; body: DocumentSnapshot };

/** Name both references in the default language so translated wording cannot imply a different choice. */
export async function compareReleaseRules(
  locale: Locale,
  before: Rule | undefined,
  after: Rule | undefined,
  read: (occurrenceId: string) => Promise<Chapter | undefined>,
) {
  const words = authorCopy[locale];
  const choice = choiceCopy[locale];
  const chapters = new Map<string, Chapter | undefined>();
  async function reference(rule?: Rule) {
    if (!rule?.key.startsWith('picked:')) return;
    const [id] = rule.key.slice('picked:'.length).split('/');
    if (!id) return;
    if (!chapters.has(id)) chapters.set(id, await read(id));
    const chapter = chapters.get(id);
    if (!chapter) return;
    let number = 0;
    for (const block of chapter.body.doc.content ?? []) {
      const decision = readChoice(block);
      if (!decision) continue;
      number++;
      for (const [index, option] of decision.options.entries()) {
        if (!option.remember || choiceMemoryKey(id, option.id) !== rule.key) continue;
        return {
          name: (chapter.title && chapter.title !== id ? chapter.title + ' · ' : '') + '“' + option.label + '”',
          position: choice.title + ' ' + number + ' · ' + choice.option + ' ' + (index + 1),
        };
      }
    }
  }

  const a = await reference(before);
  const b = await reference(after);
  const ambiguous =
    before?.key.startsWith('picked:') &&
    after?.key.startsWith('picked:') &&
    before.key !== after.key &&
    a?.name.replace(/\s+/gu, ' ') === b?.name.replace(/\s+/gu, ' ');
  function format(rule: Rule | undefined, ref: typeof a, side: string) {
    if (!rule) return gamebookReleaseCopy[locale].missingRule;
    if (!rule.key.startsWith('picked:')) return ruleText(rule);
    let name = ref?.name ?? words.prior;
    if (ambiguous) name += ' · ' + (ref && a?.position !== b?.position ? ref.position : side);
    return describeRememberedRule(locale, rule, name);
  }
  return { before: format(before, a, 'A'), after: format(after, b, 'B') };
}
