import type { SidebarSettings } from '@rezics/client';
import type { BookSelection } from '@rezics/composition';
import type { SubjectSummary } from '../media/summary';
import type { SearchLoaderDeps } from '../search/search-params';

export type Interest = NonNullable<SidebarSettings['interests']>[number];
export type TopicFeed = NonNullable<SidebarSettings['topicFeeds']>[number];
export type TopicZone = NonNullable<TopicFeed['zone']>;
export type Topic = Pick<TopicFeed, 'terms' | 'zone'>;
type Predicate = Omit<Interest, 'label'>;
export type TopicQuery = Pick<TopicFeed, 'zone'> & { terms: Predicate[] };
export type TopicBook = { id: string; title: string; language?: string; summary: SubjectSummary };
export type TopicPage =
  | { state: 'ready'; books: TopicBook[]; next: string | null; source?: string; primaryRoute?: string }
  | { state: 'preparing'; cursor?: string }
  | { state: 'restart' | 'unavailable' | 'denied' };

export function interestKey({ property, scheme, concept }: Predicate) {
  return [property, scheme, concept].join('/');
}

export function topicKey({ terms, zone }: TopicQuery) {
  return JSON.stringify([zone?.id, zone?.route, zone?.node, zone?.group, terms.map(interestKey).sort()]);
}

// Keep the editable name, private feed ID and display labels out of source requests.
export function topicQuery({ terms, zone }: Topic): TopicQuery {
  return {
    ...(zone ? { zone } : {}),
    terms: terms.map(({ property, scheme, concept }) => ({ property, scheme, concept })),
  };
}

export function topicSelection(zone: TopicZone, terms: Predicate[]): BookSelection {
  return {
    ...(zone.group ? { tabs: { [zone.group]: zone.node } } : {}),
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

/** Try one intersection and both of its parents. Never read the cartesian product.
 * Consecutive choices let the reader explore every interest without another preference write. */
export function topicPlans(choices: Interest[], offset: number, zone?: TopicZone): Topic[] {
  if (!choices.length) return [];
  const first = choices[offset % choices.length]!;
  const plan = (...terms: Interest[]): Topic => ({ terms, ...(zone ? { zone } : {}) });
  if (choices.length === 1) return [plan(first)];
  const second = choices[(offset + 1) % choices.length]!;
  return [plan(first, second), plan(first), plan(second)];
}

type Preview = { plan: Topic; books: TopicBook[]; source: string | undefined };

/** A second look at mostly the same titles belongs on the same shelf. Keep each choice's
 * own books and destination, including a sparse first window with a real continuation. */
export function topicShelves(results: { plan: Topic; page: TopicPage | undefined }[]) {
  const shelves: Preview[][] = [];
  const seen = new Set<string>();
  for (const { plan, page } of results) {
    if (page?.state !== 'ready' || (!page.books.length && !page.next)) continue;
    const preview = page.books.slice(0, 5);
    const fresh = preview.filter(({ id }) => !seen.has(id));
    if (shelves.length && fresh.length * 2 <= preview.length) {
      const byOverlap = shelves.map(
        (group) => group[0]!.books.filter((item) => preview.some(({ id }) => item.id === id)).length,
      );
      const index = byOverlap.indexOf(Math.max(...byOverlap));
      shelves[index]!.push({ plan, books: preview, source: page.source });
    } else {
      const books = page.books.filter(({ id }) => !seen.has(id)).slice(0, 5);
      shelves.push([{ plan, books, source: page.source }]);
      for (const { id } of books) seen.add(id);
    }
  }
  return shelves;
}
