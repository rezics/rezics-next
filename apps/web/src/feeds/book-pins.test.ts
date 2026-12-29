import { expect, test } from 'bun:test';
import { isSidebarSettings, type SidebarSettings } from '@rezics/client';
import { pinnedBookPlans } from './pinned-book-plans';
import { bookShelfWindow, toggleBookShelfPin } from './book-pins';
import { bookDirection, bookSearchChoices } from './book-directions';
import { readSearchFeedQuery, saveSearchFeed, searchFeedQuery } from './search-query';
import type { Interest } from './topic-selection';
import { bookPlans, changePlans, topicKey, type BookPlan } from './topics';

const scheme = '019344aa-bbbb-7ccc-8ddd-000000000001';
const concept = '019344aa-bbbb-7ccc-8ddd-000000000002';
const id = '019344aa-bbbb-7ccc-8ddd-000000000003';
const zone = { id, route: 'works', node: 'latest', group: 'shelves' };
const tag: Interest = { property: 'schema:keywords', label: 'Travel', scheme, concept };
const genre: Interest = { ...tag, property: 'schema:genre' };
const base: SidebarSettings = { sections: [], favorites: [], hidden: [], directories: {} };

function pin(settings: SidebarSettings, plan: BookPlan) {
  const next = toggleBookShelfPin(settings, plan, 'ja', 'Travel');
  if (!isSidebarSettings(next)) throw new Error('Expected a valid saved shelf');
  return next;
}

test('a pinned pair on a Zone tab never degrades to one term, another tab or the public catalogue', () => {
  const host = { zone, available: [tag, genre], revision: '1' };
  const feed = {
    id,
    title: 'Two kinds of travel',
    terms: [genre, tag],
    zone,
    pinned: true,
    characterBands: ['100k-200k', '500k-1m'],
  } satisfies NonNullable<SidebarSettings['topicFeeds']>[number];
  const settings = { ...base, topicFeeds: [feed], feedTabs: ['home', id] };
  const topic = { zone, terms: [tag, genre], characterBands: feed.characterBands.toReversed() };
  const saved = pin(settings, { key: topicKey(topic), kind: 'interest', topic });
  expect(saved).toEqual({ ...settings, bookShelfPins: [id] });
  expect(pinnedBookPlans(saved)).toEqual([]);
  expect(pinnedBookPlans(saved, { ...host, available: [genre] })).toEqual([]);
  expect(pinnedBookPlans(saved, { ...host, zone: { ...zone, group: 'other' } })).toEqual([]);
  expect(pinnedBookPlans({ ...saved, hiddenBookInterests: [tag] }, host)).toEqual([]);
  const [fixed] = pinnedBookPlans(saved, { ...host, revision: '2' });
  expect(fixed).toMatchObject({ topic: { characterBands: feed.characterBands } });
  expect(pin(saved, fixed!)).toEqual(settings);
});

test('a saved catalogue shelf keeps its display language and exploration slot through a shuffle and tab removal', () => {
  const interests = [tag, genre];
  const choices = bookPlans({ interests, hidden: [], facets: [{ ...genre, concept: id }], day: 0 });
  const saved = pin(pin(base, choices[0]!), { key: 'rating', kind: 'rating' });
  const search = saved.searchFeeds![0]!;
  expect(search).toMatchObject({ query: 'language=ja&sort=rating&type=schema%3ABook', pinned: false });
  expect(saved.feedTabs).toBeUndefined();
  const updated = saveSearchFeed({ ...saved, feedTabs: ['home', search.id] }, search.id, { ...search, title: 'Stars' });
  const pins = pinnedBookPlans(updated);
  expect(pins[1]?.pin).toEqual({ id: search.id, title: 'Stars', language: 'ja' });
  const { candidates, visible } = bookShelfWindow(choices, pins, []);
  expect(visible.map((plan) => plan.kind)).toEqual(['facet']);
  const next = bookShelfWindow(choices, pins, changePlans(candidates, visible));
  expect(next.visible).toHaveLength(1);
  expect(next.visible[0]?.key).not.toBe(visible[0]!.key);
  expect(toggleBookShelfPin(updated, next.visible[0]!, 'en', 'More')).toBe('pin-limit');
  for (const replacement of [undefined, { ...search, query: 'language=en&type=schema%3ABook' }]) {
    const changed = saveSearchFeed(updated, search.id, replacement);
    expect(changed.bookShelfPins).toEqual([saved.topicFeeds![0]!.id]);
    expect(isSidebarSettings(changed)).toBe(true);
  }
});

test('literal shelves keep saved Search language and cannot escape into an authored list', () => {
  const phrases = bookDirection('想看音乐和建筑', 'zh-Hans')!;
  const browse = { interests: [], hidden: [], day: 0, facets: [], phrases };
  const choices = bookPlans(browse);
  expect(choices.map(({ kind }) => kind)).toEqual(['text', 'text', 'all']);
  const saved = pin(pin(base, choices[0]!), choices[1]!);
  const pins = pinnedBookPlans(saved);
  expect(pins).toMatchObject([
    { kind: 'text', query: '音乐', language: 'zh-Hans' },
    { kind: 'text', query: '建筑', language: 'zh-Hans' },
  ]);
  for (const { query } of saved.searchFeeds!) {
    expect(searchFeedQuery(readSearchFeedQuery(query)!)).toBe(query);
  }
  expect(bookShelfWindow(choices, pins, []).visible).toEqual([choices[2]!]);
  const host = { zone, available: [tag], revision: '1' };
  expect(pinnedBookPlans(saved, host)).toEqual([]);
  expect(bookPlans({ ...browse, host }).map(({ kind }) => kind)).toEqual(['explore']);
  const unpinned = pin(saved, pins[0]!);
  expect(unpinned.searchFeeds).toEqual(saved.searchFeeds);
  expect(bookSearchChoices(unpinned).saved.map(({ plan }) => plan)).toEqual(phrases);
  expect(pin(unpinned, phrases[0]!).searchFeeds).toEqual(saved.searchFeeds);
});

test('the explicit For You shortcut omits private phrases even inside longer suggestions', () => {
  const neutral = { less: [], keep: [], variety: false, learning: 'off' as const };
  const settings: SidebarSettings = {
    ...base,
    feedMixes: [{ id, title: 'Reserved', stream: 'home', pinned: false }],
    feedTuning: [
      { ...neutral, id: 'home', more: ['音乐', '建筑', 'Tide', 'High tide', '天文学'], homeOnly: ['ＴＩＤＥ'] },
      { ...neutral, id, more: [], homeOnly: ['天文'] },
    ],
  };
  expect(isSidebarSettings(settings)).toBe(true);
  expect(bookSearchChoices(settings).home).toEqual(['音乐', '建筑']);
  expect(bookDirection('more tide, less history', 'en')).toBeUndefined();
  expect(bookDirection('one, two, three', 'en')).toBeUndefined();
});
