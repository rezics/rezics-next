import type { Condition, Effect, StoryLocation } from '@rezics/narrata';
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
