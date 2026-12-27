import { expect, test } from 'bun:test';
import { parseBookSelection, typeListFilter } from '@rezics/composition';
import { appliesBookFilters } from '../zones/visit';
import { bookPreview, type PreviewPosition } from './book-directions';
import { topicFeedName } from './interest-label';
import {
  bookSearch,
  bookPlans,
  catalogueQuery,
  changePlans,
  selectPlans,
  topicKey,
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

test('a suggested Zone feed title keeps the list that distinguishes the same interests', () => {
  const topic = { terms: [tag], zone };
  expect(topicFeedName({ terms: [tag] }, 'Catalogue')).toBe('Travel');
  expect(topicFeedName(topic, '2026 releases')).toBe('2026 releases · Travel');
  const long = topicFeedName(topic, '2025 releases · ' + '文'.repeat(130), '🌍'.repeat(80));
  expect(long.startsWith('2025 releases')).toBe(true);
  expect(long.isWellFormed()).toBe(true);
  expect([...long]).toHaveLength(80);
});

function zoneChoices(interests: Interest[], available = interests, hidden: Interest[] = []) {
  const choices = bookPlans({ interests, hidden, facets: [genre], host: { zone, available, revision: '1' }, day: 0 });
  return choices.flatMap((choice) => ('topic' in choice && choice.kind === 'interest' ? choice.topic : []));
}

test('similar Zone terms can be explored without being presented as an exact match', () => {
  const offList = [{ ...tag, scheme: zone.id }, genre];
  expect(zoneChoices([tag], offList)).toEqual([]);
  expect(zoneChoices([tag], [tag], [tag])).toEqual([]);
  const localized = { ...tag, label: 'Voyage' };
  const [plan] = zoneChoices([tag], [localized, ...offList]);
  expect(plan).toEqual({ zone, terms: [localized] });
  expect(topicKey(plan!)).not.toBe(topicKey({ terms: [tag] }));
  expect(topicQuery(plan!)).toEqual({ zone, terms: [{ scheme, concept, property: tag.property }] });
});

test('a selected tab must retain both exact predicates after the fixed list restrictions', () => {
  const [, , pair] = zoneChoices([tag, genre]);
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
  const page = {
    state: 'ready',
    books: ids.map((id) => ({ id, title: id, summary: null })),
    next: null,
  } satisfies TopicPage;
  return { plan, page };
}

test('overlapping parents stay selectable with their own works instead of leaving empty shelves', () => {
  const [a, b, pair] = zoneChoices([tag, genre]);
  const grouped = topicShelves([windowFor(pair!, 'a'), windowFor(a!, 'a', 'b'), windowFor(b!, 'a')]);
  expect(grouped.map((group) => group.map(({ books }) => books.map(({ id }) => id)))).toEqual([
    [['a'], ['a', 'b'], ['a']],
  ]);
  const separate = topicShelves([windowFor(pair!), windowFor(a!, 'b'), windowFor(b!, 'c')]);
  expect(separate.map((group) => group[0]!.plan)).toEqual([a!, b!]);
  const fixed = topicShelves(
    [windowFor(a!, 'a'), windowFor(b!, 'a'), windowFor(pair!, 'a', 'b')],
    (plan) => plan === a,
  );
  expect(fixed.map(([first]) => first!.books.map(({ id }) => id))).toEqual([['a'], [], ['b']]);
  expect(fixed.map(([first]) => first!.shared.map(({ id }) => id))).toEqual([[], ['a'], ['a']]);
  const second = windowFor(b!, 'b');
  const other = windowFor(pair!, 'c');
  second.page.books[0]!.title = other.page.books[0]!.title = 'The same title';
  const pins = topicShelves([windowFor(a!, 'a', 'b'), second, other], (plan) => plan !== pair);
  expect(pins[1]![0]!.shared).toEqual(second.page.books);
  expect(pins[1]![0]!.books).toEqual([]);
  expect(pins[2]![0]!.shared).toEqual([]);
  expect(pins[2]![0]!.books).toEqual(other.page.books);
});

test('a temporary swap cannot widen a Zone or resurrect a hidden topic', () => {
  const third = { ...tag, concept: zone.id };
  const host = { zone, revision: '1', available: [tag, genre, third] };
  const input = { interests: [tag, genre], hidden: [], facets: [third], day: 0, host };
  const choices = bookPlans(input);
  expect(choices.map(({ kind }) => kind)).toEqual(['interest', 'interest', 'explore', 'interest']);
  const first = selectPlans(choices);
  const keys = changePlans(choices, first, first[1]!.key);
  expect(selectPlans(choices, keys)).toEqual([first[0]!, choices[3]!, first[2]!]);
  const muted = bookPlans({ ...input, hidden: [{ property: tag.property, concept: tag.concept, label: tag.label }] });
  expect(selectPlans(muted, keys)).toEqual([first[2]!, first[1]!]);
  expect(selectPlans(choices)).toEqual(first);
});

test('the initial browse has three reads at most, with no invented scheme or label in a facet request', () => {
  const facets = [tag, genre, { ...genre, concept: zone.id }];
  const choices = bookPlans({ interests: [], hidden: [], day: 0, facets });
  const first = selectPlans(choices);
  expect(first.map(({ kind }) => kind)).toEqual(['facet', 'facet', 'all']);
  const plan = first[0]!;
  if (plan.kind !== 'facet') throw new Error('Expected a facet');
  expect(catalogueQuery(plan)).toEqual({ kind: 'facet', facet: { property: tag.property, concept } });
  const shuffled = selectPlans(choices, changePlans(choices, first));
  expect(shuffled.map(({ kind }) => kind)).toEqual(['facet', 'facet', 'facet']);
  expect(selectPlans(choices)).toEqual(first);
});

test('All books rotates across a page while literal searches use every result in rank order', () => {
  const books = Array.from({ length: 20 }, (_, index) => ({
    id: String(index).padStart(2, '0'),
    title: index < 12 ? 'A shared title' : 'Other ' + index,
    summary: null,
  }));
  const distinct = books.map((book) => ({ ...book, title: book.id }));
  const visits = [18, 19, 20, 21].map((day) =>
    bookPreview(distinct, 'next', undefined, day).books.map(({ id }) => id),
  );
  expect(new Set(visits.slice(0, 3).flat()).size).toBe(18);
  expect(new Set(visits.flat()).size).toBe(20);

  const sample = bookPreview(books, 'next', undefined, 0);
  expect(new Set(sample.books.map(({ title }) => title)).size).toBe(6);
  expect(sample.books[0]?.id).toBe('00');
  expect(bookPreview(books, 'next', undefined, 1).books[0]?.id).toBe('01');
  expect(sample.more).toEqual({ cursor: 'next', offset: 0 });
  const last = books.slice(-11);
  const first = bookPreview(last, null, undefined, 0);
  expect(first.more).toEqual({ offset: 6 });
  const rest = bookPreview(last, null, first.more, 0);
  expect([...first.books, ...rest.books].map(({ id }) => id).sort()).toEqual(last.map(({ id }) => id));

  const seen: string[] = [];
  let position: PreviewPosition | undefined;
  for (let i = 0; i < 4; i++) {
    const preview = bookPreview(books, 'next', position);
    seen.push(...preview.books.map(({ id }) => id));
    position = preview.more;
  }
  expect(seen).toEqual(books.map(({ id }) => id));
  expect(position).toEqual({ cursor: 'next', offset: 0 });
});
