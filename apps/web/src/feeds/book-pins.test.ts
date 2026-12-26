import { expect, test } from 'bun:test';
import { isSidebarSettings, type SidebarSettings } from '@rezics/client';
import { bookShelfWindow, pinnedBookPlans, toggleBookShelfPin } from './book-pins';
import { saveSearchFeed } from './search-query';
import { bookPlans, changePlans, topicKey, type BookPlan, type Interest } from './topics';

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
  const feed = { id, title: 'Two kinds of travel', terms: [genre, tag], zone, pinned: true };
  const settings = { ...base, topicFeeds: [feed], feedTabs: ['home', id] };
  const topic = { zone, terms: [tag, genre] };
  const saved = pin(settings, { key: topicKey(topic), kind: 'interest', topic });
  expect(saved).toEqual({ ...settings, bookShelfPins: [id] });
  expect(pinnedBookPlans(saved)).toEqual([]);
  expect(pinnedBookPlans(saved, { ...host, available: [genre] })).toEqual([]);
  expect(pinnedBookPlans(saved, { ...host, zone: { ...zone, group: 'other' } })).toEqual([]);
  expect(pinnedBookPlans({ ...saved, hiddenBookInterests: [tag] }, host)).toEqual([]);
  const [fixed] = pinnedBookPlans(saved, { ...host, revision: '2' });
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
