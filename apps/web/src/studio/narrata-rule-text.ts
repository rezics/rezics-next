import type { DocumentSnapshot } from '@rezics/document';
import {
  choiceMemoryKey,
  readChoice,
  readVariant,
  type Condition,
  type Effect,
  type StoryLocation,
} from '@rezics/narrata';
import type { Locale } from '../paraglide/runtime.js';
import { authorCopy } from './narrata-author-copy';
import { choiceCopy } from './narrata-choice-copy';

export const comparisons = { eq: '=', ne: '≠', lt: '<', le: '≤', gt: '>', ge: '≥' };
const operations = { ...comparisons, add: '+=', set: '←' };

export function ruleLabel(locale: Locale, group: NonNullable<StoryLocation['ruleGroup']>) {
  if (group === 'when') return authorCopy[locale].when;
  if (group === 'effects') return authorCopy[locale].effect;
  return choiceCopy[locale][group];
}

export function ruleText(rule: Condition | Effect, name = rule.key) {
  return name + ' ' + operations[rule.op] + ' ' + rule.value;
}

/** Resolve remembered options only within the exact placement of the supplied chapter. */
export function chapterRuleVocabulary(body: DocumentSnapshot | null, occurrenceId?: string) {
  const names = new Map<string, 'flag' | 'counter'>();
  const remembered = new Map<string, string>();
  const add = (rules?: (Condition | Effect)[]) =>
    rules?.forEach(({ key, op, value }) => {
      if (key.startsWith('picked:') || names.get(key) === 'counter') return;
      names.set(key, (op === 'set' || op === 'eq') && (value === 0 || value === 1) ? 'flag' : 'counter');
    });
  for (const block of body?.doc.content ?? []) {
    for (const option of readChoice(block)?.options ?? []) {
      if (occurrenceId && option.remember) remembered.set(choiceMemoryKey(occurrenceId, option.id), option.label);
      add(option.visibleIf);
      add(option.enabledIf);
      add(option.effects);
    }
    for (const alt of readVariant(block)?.alternatives ?? []) add(alt.when);
  }
  return { names, remembered };
}

export function describeRememberedRule(locale: Locale, rule: Condition | Effect, name: string) {
  const words = authorCopy[locale];
  if (rule.op === 'eq' && (rule.value === 0 || rule.value === 1)) {
    return name + ' = ' + (rule.value ? words.chosen : words.skipped);
  }
  return ruleText(rule, name);
}

export function describeRule(
  locale: Locale,
  rule: Condition | Effect,
  { names, remembered }: ReturnType<typeof chapterRuleVocabulary>,
) {
  const words = authorCopy[locale];
  const { key, op, value } = rule;
  if (key.startsWith('picked:')) {
    const option = remembered.get(key);
    return describeRememberedRule(locale, rule, option ? '“' + option + '”' : words.prior);
  }
  if (op === 'eq' && (value === 0 || value === 1) && names.get(key) === 'flag') {
    return key + ' = ' + (value ? words.yes : words.no);
  }
  return ruleText(rule);
}
