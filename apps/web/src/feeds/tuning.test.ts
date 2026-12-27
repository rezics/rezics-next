import { expect, test } from 'bun:test';
import { forgetLearning, learningKey, readingInterests, rememberLearning, type LearningHistory } from './learning';
import {
  defaults,
  learn,
  otherHomeTopics,
  parseDirection,
  rank,
  rankPage,
  discoveryFocus,
  readFormula,
  readRecipe,
  recipe,
  reservationPreview,
  type Candidate,
} from './tuning';

const items = ['动漫新番', '电影幕后与动漫幕后', '古代建筑', '音乐'].map((title, i): Candidate => ({
  title,
  detail: '',
  id: String(i),
  group: 'discussion',
  label: '讨论',
}));
const describe = (item: Candidate) => item;

test('a return rechecks the page without applying the open to the page it came from', () => {
  const current = new Map<string, number>();
  const history: LearningHistory = new Map();
  const page = learningKey('reader', 'home', items);
  rememberLearning(history, 'home', new Map([[page, readingInterests(history, page, 'home', current)]]));
  learn(current, items[2]!);
  const returned = learningKey(
    'reader',
    'home',
    items.map(({ id }) => ({ id })),
  );
  expect(readingInterests(history, returned, 'home', current).size).toBe(0);
  const next = learningKey('reader', 'home', items.slice(1));
  expect(readingInterests(history, next, 'home', current).get('建筑')).toBe(1);
  expect(readingInterests(history, returned, 'shared', current).get('建筑')).toBe(1);
  forgetLearning(history, 'home');
  expect(readingInterests(history, returned, 'home', current).get('建筑')).toBe(1);
});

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

test('a natural direction retains percentage and exception semantics in a portable preview', () => {
  const intent = parseDirection('最近想多看计算机、建筑和音乐。二次元最多占两成，动画制作幕后可以保留。')!;
  expect(intent).toEqual({
    more: ['计算机', '建筑', '音乐'],
    less: [],
    keep: ['动画制作幕后'],
    caps: [{ phrase: '二次元', percent: 20 }],
    variety: false,
  });
  expect(parseDirection('我想看点建筑，但不要二次元')?.exclude).toEqual(['二次元']);
  expect(parseDirection('多看和平与发展')?.more).toEqual(['和平', '发展']);
  expect(parseDirection('More music, at most 17% anime')).toBeUndefined();
  const rule = {
    ...defaults('home'),
    ...intent,
    exclude: ['spoilers'],
    anyOf: ['城市'],
    weights: readFormula('80*more - 2*less')!,
  };
  expect(readRecipe(recipe(rule))).toEqual({
    ...intent,
    exclude: rule.exclude,
    anyOf: rule.anyOf,
    weights: rule.weights,
  });
  expect(discoveryFocus(rule)).toBe('城市,计算机,建筑,音乐');
  expect(readFormula('5*more + 20*more')).toBeUndefined();
  expect(readFormula('90*more + alert(1)')).toBeUndefined();
  expect(readFormula('2*less')).toBeUndefined();
});

test('a reserved byline only affects other Home recommendations and stays out of recipes', () => {
  const privateMix = { ...defaults('reading'), homeOnly: ['Inez'] };
  const settings = {
    sections: [],
    favorites: [],
    hidden: [],
    directories: {},
    feedMixes: [{ id: 'reading', stream: 'home' as const, title: 'Reading' }],
    feedTuning: [privateMix],
  };
  const rows = [items[0]!, { ...items[1]!, bylines: ['Inez Martin'] }];
  expect(discoveryFocus(privateMix)).toBe('Inez');
  expect(rank(rows, describe, privateMix)[0]).toBe(rows[1]!);
  const reserved = otherHomeTopics(settings, 'home').flatMap((owner) => owner.phrases);
  expect(rank(rows, describe, defaults('home'), undefined, undefined, { reserved })).toEqual([rows[0]!]);
  expect(otherHomeTopics(settings, 'following')).toEqual([]);
  expect(otherHomeTopics(settings, 'reading')).toEqual([]);
  expect(recipe(privateMix)).not.toContain('Inez');
});

test('Only here previews distinguish a second owner from another hit and a masked saved reservation', () => {
  const row = { ...items[0]!, title: '动画配乐', bylines: ['ＳＴＵＤＩＯ'] };
  const screen = { ...defaults('screen'), homeOnly: ['动画', 'Studio', '电影'] };
  const music = { ...defaults('music'), homeOnly: ['配乐'] };
  const settings = {
    sections: [],
    favorites: [],
    hidden: [],
    directories: {},
    feedMixes: [
      { id: screen.id, stream: 'home' as const, title: 'Screen' },
      { id: music.id, stream: 'home' as const, title: 'Music' },
    ],
    feedTuning: [screen],
  };
  const other = otherHomeTopics(settings, music.id);
  const preview = (draft: typeof music, elsewhere = other) =>
    reservationPreview([row], draft, elsewhere, settings, music.id);
  expect(preview({ ...music, homeOnly: [] })).toEqual([]);
  expect(preview(music)).toEqual([
    {
      item: row,
      owners: [
        { id: music.id, phrases: ['配乐'] },
        { id: screen.id, phrases: ['动画', 'Studio'] },
      ],
      scope: 'both',
    },
  ]);
  expect(preview({ ...music, exclude: ['动画配乐'], keep: ['配乐'] })).toEqual([]);
  const trial = new Map([[screen.id, defaults(screen.id)]]);
  expect(preview(music, otherHomeTopics(settings, music.id, trial))[0]?.scope).toBe('saved');
});

test('exceptions win the available cap slot while a title or date sort stays a subsequence', () => {
  const rule = { ...defaults('home'), keep: ['幕后'], caps: [{ phrase: '动漫', percent: 50 }] };
  const rows = [items[0]!, items[2]!, items[1]!];
  expect(rank(rows, describe, rule)).toEqual([items[2]!, items[1]!]);
  expect(rankPage(rows, describe, rule, undefined, undefined, { manual: true })).toMatchObject({
    items: [items[2]!, items[1]!],
    limited: 1,
  });
});

test('a hard limit survives partial windows and an exact model order, including manual sorting', () => {
  const rows = Array.from({ length: 120 }, (_, i) => ({
    ...items[0]!,
    id: String(i),
    title: i % 3 === 0 ? 'animation' : 'other',
  }));
  const rule = { ...defaults('following'), more: ['animation'], caps: [{ phrase: 'animation', percent: 20 }] };
  const output: Candidate[] = [];
  let previous: number[] = [];
  for (let i = 0; i < rows.length; i += 7) {
    const batch = rows.slice(i, i + 7);
    const result = rankPage(batch, describe, rule, undefined, batch.map((x) => x.id).reverse(), {
      previous,
      manual: i % 2 === 0,
    });
    output.push(...result.items);
    previous = result.tail;
  }
  expect(output.length).toBeGreaterThan(80);
  for (let end = 1; end <= output.length; end++) {
    const window = output.slice(Math.max(0, end - 20), end);
    expect(window.filter((row) => row.title === 'animation').length * 5).toBeLessThanOrEqual(window.length);
  }
  expect(
    rank(
      items,
      describe,
      { ...defaults('following'), allOf: ['讨论'], anyOf: ['动漫', '音乐'], exclude: ['新番'], keep: ['新番'] },
      undefined,
      ['0', '1', '2', '3'],
    ).map((row) => row.id),
  ).toEqual(['1', '3']);
});

test('opt-in learning distinguishes the synopses of books with the same title and group', () => {
  const books = ['二次元 Anime', '建筑 Architecture'].map((detail, i) => ({
    ...items[i]!,
    group: 'discovery:schema:Book',
    title: 'Book',
    detail,
  }));
  const interests = new Map<string, number>();
  for (let i = 0; i < 3; i++) learn(interests, books[1]!);
  expect(rank(books, describe, { ...defaults('home'), learning: 'off' }, interests)).toEqual(books);
  expect(rank(books, describe, { ...defaults('home'), learning: 'private' }, interests)).toEqual(books.toReversed());
});
