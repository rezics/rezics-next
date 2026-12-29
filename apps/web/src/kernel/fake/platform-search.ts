import type { SubjectRead } from '@rezics/client';
import type { DiscoveryPage } from '../../search/discovery';
import type { FakeRoute } from '../fake-modules';
import release from '../recorded/definitions-release.json';
import { isRecord, languageList } from './languages';

type Platform = { id: string; labels: Record<string, string> };
type Property = 'rezics:distributedOn' | 'rezics:clientOf';
type Result = {
  summary: NonNullable<SubjectRead['summary']>;
  labels?: Record<string, string>;
  descriptions?: Record<string, string>;
};
const as_of = '2026-12-01T00:00:00.000Z';
const types: Record<string, { labels: Record<string, string> }> = release.release.types;

export function catalogueResults(results: Result[]): DiscoveryPage {
  return {
    hits: results.map(({ summary: value, ...text }) => ({
      key: { owner: 'semantic', kind: value.type, route: Number.parseInt(value.id.slice(24, 28), 16), id: value.id },
      matchEvidence: { state: 'unavailable' },
      summary: { kind: 'subject', value },
      ...text,
    })),
    kinds: {
      values: [...new Set(results.map(({ summary }) => summary.type))].map((id) => ({
        id,
        labels: types[id]!.labels,
        icon: 'catalogue',
      })),
      next: null,
    },
    applicability: { type: 'all', statement: 'all' },
    next: null,
    as_of,
  };
}

// The two links on a Platform page submit a single public facet. Keep every other search independent.
export function platformSearch(
  stores: readonly Platform[],
  lookup: (property: Property, id: string, locale: string) => Result[],
) {
  function selected(filter: unknown) {
    if (!isRecord(filter) || Object.keys(filter).length !== 1) return;
    const clause = Array.isArray(filter.and) && filter.and.length === 1 ? filter.and[0] : filter;
    if (!isRecord(clause) || !isRecord(clause.statement) || Object.keys(clause).length !== 1) return;
    const term = clause.statement;
    const property = term.property;
    if (
      (property !== 'rezics:distributedOn' && property !== 'rezics:clientOf') ||
      !Array.isArray(term.in) ||
      term.in.length !== 1 ||
      Object.keys(term).length !== 2
    )
      return;
    const [id] = term.in;
    const store = stores.find((store) => store.id === id);
    if (store) return { store, property } as const;
  }

  function discover(input: unknown): DiscoveryPage | undefined {
    if (
      !isRecord(input) ||
      input.representation !== 'discovery-v1' ||
      input.text ||
      input.cursor ||
      input.scope ||
      input.geo ||
      input.sort ||
      (isRecord(input.kindPage) && (input.kindPage.cursor || input.kindPage.metadataOnly))
    )
      return;
    const selection = selected(input.filter);
    if (!selection) return;
    const results = lookup(selection.property, selection.store.id, languageList(input.languages)[0] ?? 'en');
    if (typeof input.limit === 'number' && results.length > input.limit) return;
    return catalogueResults(results);
  }

  const routes: FakeRoute[] = [
    {
      method: 'POST',
      path: '/v1/subjects:search',
      story: async ({ request }) => {
        const results = discover(await request.json());
        if (results) return { status: 200, ...results };
      },
    },
    {
      method: 'POST',
      path: '/v1/subjects:facets',
      story: async ({ request }) => {
        const query: unknown = await request.json();
        if (!isRecord(query) || !Array.isArray(query.facets) || query.text || query.scope || query.geo) return;
        const selection = selected(query.filter);
        if (!selection) return;
        const { store } = selection;
        return {
          status: 200,
          facets: query.facets.filter(isRecord).map(({ property }) => ({
            property,
            values: property === selection.property ? [{ value: store.id, labels: store.labels }] : [],
            next: null,
          })),
          as_of,
        };
      },
    },
  ];
  return { discover, routes };
}
