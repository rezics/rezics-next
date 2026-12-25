import { expect, test } from 'bun:test';
import { defaults, learn, parseDirection, rank, readRecipe, recipe, type Candidate } from './tuning';

const items = ['动漫新番', '电影幕后与动漫幕后', '古代建筑', '音乐'].map((title, i): Candidate => ({
  title,
  detail: '',
  id: String(i),
  group: 'discussion',
  label: '讨论',
}));
const describe = (item: Candidate) => item;

test('less keeps an exception, even when earlier clicks would favor a demoted topic', () => {
  const phrases = parseDirection('多看建筑，少看动漫，保留幕后');
  expect(phrases).toEqual({ more: ['建筑'], less: ['动漫'], keep: ['幕后'], variety: false });
  const interests = new Map<string, number>();
  learn(interests, items[0]!);
  const rule = { ...defaults('home'), ...phrases, learning: 'private' as const };
  const ordered = rank(items, describe, rule, interests);
  expect(ordered.map((x) => x.id)).toEqual(['2', '1', '3', '0']);
  expect(rank(items, describe, defaults('following'), interests)).toEqual(items);
  expect(readRecipe('```json\n' + recipe(rule) + '\n```')).toEqual(phrases);
  expect(readRecipe('Apply ' + recipe(rule))).toBeUndefined();
});

test('a model order can permute only a complete matching prefix of this response', () => {
  const rule = defaults('following');
  const order = ['2', '0', '1'];
  expect(rank(items, describe, rule, undefined, order).map((x) => x.id)).toEqual(['2', '0', '1', '3']);
  expect(rank(items.slice(1), describe, rule, undefined, order)).toEqual(items.slice(1));
  expect(rank(items, describe, rule, undefined, ['2', '2', '1'])).toEqual(items);
  expect(rank(items, describe, rule, undefined, ['2', '0', 'removed'])).toEqual(items);
});

test('a break expires independently of lasting directions and is omitted from shared recipes', () => {
  const rule = { ...defaults('home'), less: ['幕后'], pause: { phrases: ['新番'], until: Date.now() + 60_000 } };
  expect(rank(items, describe, rule).map((x) => x.id)).toEqual(['2', '3', '0', '1']);
  expect(rank(items, describe, { ...rule, pause: { ...rule.pause, until: 1 } }).map((x) => x.id)).toEqual([
    '0',
    '2',
    '3',
    '1',
  ]);
  expect(readRecipe(recipe(rule))).toEqual({ more: [], less: ['幕后'], keep: [], variety: false });
});
