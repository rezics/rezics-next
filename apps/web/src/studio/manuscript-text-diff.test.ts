import { expect, test } from 'bun:test';
import { comparePassages } from './manuscript-text-diff';

type Passage = ReturnType<typeof comparePassages>['before'];
const marked = (runs: Passage) => runs.filter((run) => run.changed).map((run) => run.text);
const visible = (runs: Passage) => runs.map((run) => run.text).join('');

test('one replacement and a later insertion leave the intervening sentence unmarked on both sides', () => {
  const a = 'She held a blue ticket. The door stayed closed.';
  const b = 'She held a brass key. The door stayed closed. It was midnight.';
  const diff = comparePassages(a, b, 'en', true);
  expect(marked(diff.before)).toEqual(['blue ticket']);
  expect(marked(diff.after)).toEqual(['brass key', ' It was midnight.']);
  expect(visible(diff.before)).toBe(a);
  expect(visible(diff.after)).toBe(b);
});

test('a late conflict keeps complete graphemes at the change and excerpt edges', () => {
  const prefix = '👩🏽‍🎨'.repeat(2000);
  const tail = ' 👩🏽‍🎨'.repeat(100);
  const diff = comparePassages(prefix + ' cafe\u0301.' + tail, prefix + ' cafe.' + tail, 'en', true);
  expect(marked(diff.before)).toEqual(['cafe\u0301']);
  expect(marked(diff.after)).toEqual(['cafe']);
  expect(visible(diff.before)).toMatch(/^…(?:👩🏽‍🎨)+ cafe\u0301\.(?: 👩🏽‍🎨)+ ?…$/u);
});

test('unmatched long inputs retain both complete paragraphs without one misleading highlight', () => {
  const a = 'north '.repeat(300);
  const b = 'south '.repeat(300);
  const diff = comparePassages(a, b, 'en');
  expect(diff.limited).toBe(true);
  expect(marked(diff.before)).toEqual([]);
  expect(marked(diff.after)).toEqual([]);
  expect(visible(diff.before)).toBe(a);
  expect(visible(diff.after)).toBe(b);
});
