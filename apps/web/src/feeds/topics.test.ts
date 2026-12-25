import { expect, test } from 'bun:test';
import { parseBookSelection, typeListFilter } from '@rezics/composition';
import { appliesBookFilters } from '../zones/visit';
import {
  bookSearch,
  matchingInterests,
  topicKey,
  topicPlans,
  topicQuery,
  topicSelection,
  topicShelves,
  type Interest,
  type Topic,
  type TopicPage,
} from './topics';

const scheme = '019344aa-bbbb-7ccc-8ddd-000000000001';
const concept = '019344aa-bbbb-7ccc-8ddd-000000000002';
const zone = { id: '019344aa-bbbb-7ccc-8ddd-000000000003', route: 'works', node: 'latest', group: 'shelves' };
const tag: Interest = { property: 'schema:keywords', label: 'Travel', scheme, concept };
const genre: Interest = { ...tag, property: 'schema:genre' };

test('same-named tags in another scheme or property cannot start a Zone read', () => {
  const offList = [{ ...tag, scheme: zone.id }, genre];
  expect(topicPlans(matchingInterests([tag], offList), 0, zone)).toEqual([]);
  const localized = { ...tag, label: 'Voyage' };
  const [plan] = topicPlans(matchingInterests([tag], [localized, ...offList]), 0, zone);
  expect(plan).toEqual({ zone, terms: [localized] });
  expect(topicKey(plan!)).not.toBe(topicKey({ terms: [tag] }));
  expect(topicQuery(plan!)).toEqual({ zone, terms: [{ scheme, concept, property: tag.property }] });
});

test('a selected tab must retain both exact predicates after the fixed list restrictions', () => {
  const [pair] = topicPlans([tag, genre], 0, zone);
  const { tabs, filters } = parseBookSelection(topicSelection(zone, pair!.terms));
  expect(tabs).toEqual({ shelves: 'latest' });
  expect(filters!.map(({ node }) => node)).toEqual(['latest', 'latest']);
  const terms = [genre, tag];
  expect(topicKey({ zone, terms })).toBe(topicKey(pair!));
  const exact = bookSearch(terms, 'en').condition!;
  expect(appliesBookFilters(typeListFilter(['schema:Book'], exact), filters!)).toBe(true);
  expect(appliesBookFilters(typeListFilter(['schema:Book'], { not: exact }), filters!)).toBe(false);
  expect(appliesBookFilters(typeListFilter(['schema:Book'], bookSearch([tag], 'en').condition), filters!)).toBe(false);
});

function windowFor(plan: Topic, ...ids: string[]) {
  const page: TopicPage = { state: 'ready', books: ids.map((id) => ({ id, title: id, summary: null })), next: null };
  return { plan, page };
}

test('overlapping parents stay selectable with their own works instead of leaving empty shelves', () => {
  const [pair, a, b] = topicPlans([tag, genre], 0, zone);
  const grouped = topicShelves([windowFor(pair!, 'a'), windowFor(a!, 'a', 'b'), windowFor(b!, 'a')]);
  expect(grouped.map((group) => group.map(({ books }) => books.map(({ id }) => id)))).toEqual([
    [['a'], ['a', 'b'], ['a']],
  ]);
  const separate = topicShelves([windowFor(pair!), windowFor(a!, 'b'), windowFor(b!, 'c')]);
  expect(separate.map((group) => group[0]!.plan)).toEqual([a!, b!]);
});
