import type { SidebarSettings } from '@rezics/client';
import type { ListSelection as PageSelection } from '@rezics/composition';
import type { SubjectSummary } from '../media/summary';
import type { SearchLoaderDeps } from '../search/search-params';

export type Interest = NonNullable<SidebarSettings['interests']>[number];
export type DiscoveryTerm = NonNullable<SidebarSettings['hiddenBookInterests']>[number];
export type BookFacet = Omit<Interest, 'scheme'>;
export const bookFacetProperties = ['schema:keywords', 'schema:genre'] as const;
export const bookFacetSize = 8;
export type TopicFeed = NonNullable<SidebarSettings['topicFeeds']>[number];
export type ZoneFeed = NonNullable<SidebarSettings['zoneFeeds']>[number];
export type ZoneList = Pick<ZoneFeed, 'zone'>;
export type SavedList = TopicFeed | ZoneFeed;
export type ListSelection = Topic | ZoneList;
export type TopicZone = NonNullable<TopicFeed['zone']>;
export type Topic = Pick<TopicFeed, 'terms' | 'zone'>;
type Predicate = Omit<Interest, 'label'>;
export type TopicQuery = Pick<TopicFeed, 'zone'> & { terms: Predicate[] };
export type TopicBook = {
  id: string;
  type?: string;
  withheldTarget?: true;
  medium?: string;
  title: string;
  language?: string;
  author?: string;
  sampleTopics?: BookFacet[];
  summary: SubjectSummary;
};
export type BookReadFailure = {
  state: 'preparing' | 'restart' | 'unavailable' | 'limited' | 'denied' | 'unsupported';
  cursor?: string;
  retryAt?: number | undefined;
};
export type BookFacets = { state: 'ready'; facets: BookFacet[] } | BookReadFailure;
export type TopicPage =
  | { state: 'ready'; books: TopicBook[]; next: string | null; source?: string; primaryRoute?: string }
  | BookReadFailure;

export function interestKey({ property, scheme, concept }: Omit<DiscoveryTerm, 'label'>) {
  return [property, scheme, concept].join('/');
}

export function topicKey(input: TopicQuery | ZoneList) {
  const { zone } = input;
  const terms = 'terms' in input ? input.terms.map(interestKey).sort() : null;
  return JSON.stringify([zone?.id, zone?.route, zone?.node, zone?.group, terms]);
}

// Keep the editable name, private feed ID and display labels out of source requests.
export function topicQuery({ terms, zone }: Topic): TopicQuery {
  return {
    ...(zone ? { zone } : {}),
    terms: terms.map(({ property, scheme, concept }) => ({ property, scheme, concept })),
  };
}

export function zoneListSelection(zone: TopicZone): PageSelection | undefined {
  return zone.group ? { tabs: { [zone.group]: zone.node } } : undefined;
}

export function topicSelection(zone: TopicZone, terms: Predicate[]): PageSelection {
  return {
    ...zoneListSelection(zone),
    filters: terms.map(({ property, scheme, concept }) => ({ property, scheme, concept, node: zone.node })),
  };
}

export function bookSearch(terms: Predicate[], locale: string, cursor?: string): SearchLoaderDeps {
  return {
    query: '',
    type: 'schema:Book',
    facets: {},
    condition: {
      and: terms.map(({ property, scheme, concept }) => ({
        statement: { property, in: [concept], concept: { scheme } },
      })),
    },
    sort: undefined,
    languages: [locale],
    cursor,
  };
}

/** A Zone can offer only terms represented in this list's own disclosed menu. */
export function matchingInterests(interests: Interest[], available?: Interest[]) {
  if (!available) return interests;
  const choices = new Map(available.map((term) => [interestKey(term), term]));
  return interests.flatMap((term) => choices.get(interestKey(term)) ?? []);
}

export type TopicHost = { zone: TopicZone; revision: string; available: Interest[]; listTitle?: string };

export type TextPlan = { key: string; kind: 'text'; query: string; language: string };

export function textPlan(query: string, language: string): TextPlan {
  return { kind: 'text', query, language, key: JSON.stringify(['text', language, query]) };
}

export type BookPlan = {
  pin?: { id: string; title: string; language?: string };
} & (
  | { key: string; kind: 'interest' | 'explore'; topic: Topic }
  | TextPlan
  | { key: string; kind: 'facet'; facet: BookFacet }
  | { key: string; kind: 'all' | 'rating' }
);

export type CataloguePlan = Exclude<BookPlan, { topic: Topic }>;
export type CatalogueQuery =
  | { kind: 'all' }
  | { kind: 'rating' }
  | { kind: 'text'; query: string }
  | { kind: 'facet'; facet: Omit<BookFacet, 'label'> };
export type CataloguePreviewQuery = Exclude<CatalogueQuery, { kind: 'all' }> | { kind: 'all'; bookPreviewDay: number };

export function catalogueQuery(plan: CataloguePlan): CatalogueQuery {
  if (plan.kind === 'text') return { kind: 'text', query: plan.query };
  if (plan.kind !== 'facet') return { kind: plan.kind };
  const { property, concept } = plan.facet;
  return { kind: 'facet', facet: { property, concept } };
}

/** The visit day belongs to the sample only. Saved searches and catalogue links keep the predicate. */
export function cataloguePreviewQuery(plan: CataloguePlan, day: number): CataloguePreviewQuery {
  const query = catalogueQuery(plan);
  return query.kind === 'all' ? { ...query, bookPreviewDay: day } : query;
}

export function catalogueSearch(plan: CatalogueQuery, locale: string): SearchLoaderDeps {
  return {
    query: plan.kind === 'text' ? plan.query : '',
    type: 'schema:Book',
    facets: plan.kind === 'facet' ? { [plan.facet.property]: [plan.facet.concept] } : {},
    sort: plan.kind === 'rating' ? 'rating' : undefined,
    languages: [locale],
    cursor: undefined,
  };
}

export function planLanguage(plan: BookPlan, locale: string) {
  return plan.kind === 'text' ? plan.language : (plan.pin?.language ?? locale);
}

export function visibleInterests<T extends DiscoveryTerm>(terms: T[], hidden: DiscoveryTerm[]) {
  return terms.filter(
    (term) =>
      !hidden.some(
        (other) =>
          other.property === term.property &&
          other.concept === term.concept &&
          (!other.scheme || !term.scheme || term.scheme === other.scheme),
      ),
  );
}

function rotate<T>(values: T[], step: number) {
  if (!values.length) return [];
  const start = step % values.length;
  return [...values.slice(start), ...values.slice(0, start)];
}

/** Plan in memory. The only combinations are adjacent interests, and only the displayed choices run.
 * A Zone never receives catalogue candidates. A global facet has no disclosed scheme and stays a facet. */
export function bookPlans({
  interests,
  hidden,
  host,
  facets,
  phrases,
  day,
}: {
  interests: Interest[];
  hidden: DiscoveryTerm[];
  host?: TopicHost | undefined;
  facets: BookFacet[];
  phrases?: readonly TextPlan[] | undefined;
  day: number;
}): BookPlan[] {
  const exact = (terms: Interest[], kind: 'interest' | 'explore'): BookPlan => {
    const topic = { terms, ...(host ? { zone: host.zone } : {}) };
    return { kind, topic, key: topicKey(topic) };
  };
  const chosen = visibleInterests(matchingInterests(interests, host?.available), hidden);
  const singles: BookPlan[] = [...(host ? [] : (phrases ?? [])), ...chosen.map((term) => exact([term], 'interest'))];
  const pairs = chosen.slice(1).map((term, index) => exact([chosen[index]!, term], 'interest'));
  const outside: BookPlan[] = host
    ? visibleInterests(host.available, hidden)
        .filter((term) => !chosen.some((item) => interestKey(item) === interestKey(term)))
        .map((term) => exact([term], 'explore'))
    : visibleInterests(facets, [...hidden, ...chosen]).map((facet) => ({
        kind: 'facet',
        facet,
        key: interestKey(facet),
      }));
  const discovery = rotate(outside, day);
  // Start with what the reader picked and keep one place for a different topic.
  const first = singles.slice(0, 2);
  const count = Math.max(1, 2 - first.length);
  const showBrowse = first.length < 2 || !discovery.length;
  const browse: BookPlan = { kind: 'all', key: 'all' };
  return [
    ...first,
    ...discovery.slice(0, count),
    ...(!host && showBrowse ? [browse] : []),
    ...pairs.slice(0, 1),
    ...singles.slice(2),
    ...discovery.slice(count),
    ...pairs.slice(1),
    ...(!host && !showBrowse ? [browse] : []),
  ];
}

export const discoveryLimit = 3;
export const shelfSize = 6;

export function selectPlans(choices: BookPlan[], requested: string[] = []) {
  const index = new Map(choices.map((item) => [item.key, item]));
  const selected = new Set([...requested, ...index.keys()]);
  return [...selected].flatMap((key) => index.get(key) ?? []).slice(0, discoveryLimit);
}

/** Prefer off-screen candidates. If fewer than a full set remain, rotate the remaining slots too. */
export function changePlans(choices: BookPlan[], current: BookPlan[], replace?: string, prefer?: string) {
  const active = current.map((plan) => plan.key);
  const start = choices.findIndex((item) => item.key === (replace ?? active.at(-1))) + 1;
  const remaining = rotate(choices, start).filter((item) => !active.includes(item.key));
  if (replace) {
    const next = remaining.find((item) => item.key === prefer) ?? remaining[0];
    return active.map((key) => (key === replace && next ? next.key : key));
  }
  const next = remaining.map((item) => item.key);
  if (prefer && next.includes(prefer)) next.splice(next.indexOf(prefer), 1);
  if (prefer) next.unshift(prefer);
  return [
    ...next,
    ...rotate(
      active.filter((key) => key !== prefer),
      next.length ? 0 : 1,
    ),
  ].slice(0, current.length);
}

type Preview<T> = { plan: T; books: TopicBook[]; shared: TopicBook[]; source: string | undefined };

/** A second look at mostly the same titles belongs on the same shelf. Keep each choice's
 * own books and destination, including a sparse first window with a real continuation. */
export function topicShelves<T>(
  results: { plan: T; page: TopicPage | undefined }[],
  fixed: (plan: T) => boolean = () => false,
  keepEmpty: (plan: T) => boolean = () => false,
) {
  const shelves: Preview<T>[][] = [];
  const seen = new Set<string>();
  const pinned = new Set<string>();
  for (const { plan, page } of results) {
    if (page?.state !== 'ready' || (!page.books.length && !page.next && !fixed(plan) && !keepEmpty(plan))) continue;
    // Use this result's own disclosed title and destination for any match already shown as a cover.
    const entry = (books: TopicBook[]): Preview<T> => ({
      plan,
      books,
      shared: page.books.filter(({ id }) => pinned.has(id)).slice(0, shelfSize - books.length),
      source: page.source,
    });
    const available = page.books.filter(({ id }) => !pinned.has(id));
    const preview = available.slice(0, shelfSize);
    if (!preview.length && page.books.length) {
      const peers = shelves.find(([first]) => !first!.books.length && first!.shared.length && !fixed(first!.plan));
      if (peers && !fixed(plan)) peers.push(entry([]));
      else shelves.push([entry([])]);
      continue;
    }
    const fresh = preview.filter(({ id }) => !seen.has(id));
    // A pinned choice always has its own controls, even when two predicates share their first titles.
    const groups = shelves.filter(([first]) => !fixed(first!.plan) && !!first!.books.length);
    if (preview.length && !fixed(plan) && groups.length && fresh.length * 2 <= preview.length) {
      const byOverlap = groups.map(
        (group) => group[0]!.books.filter((item) => preview.some(({ id }) => item.id === id)).length,
      );
      const index = byOverlap.indexOf(Math.max(...byOverlap));
      groups[index]!.push(entry(preview));
    } else {
      const books = available.filter(({ id }) => !seen.has(id)).slice(0, shelfSize);
      shelves.push([entry(books)]);
      for (const { id } of books) {
        seen.add(id);
        if (fixed(plan)) pinned.add(id);
      }
    }
  }
  return shelves;
}
