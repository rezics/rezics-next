import { expect, test } from 'bun:test';
import { fixture, statement } from '../semantic/support/public-filter-source.ts';
import { relationSource } from '../../src/semantic/search-relations.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import {
  COMPLETE_BOOK_GENRES,
  COMPLETE_BOOK_KEYWORDS,
  matchesBookShelf,
  pruneBookKeywordCandidates,
  pruneBookShelfCandidates,
} from '../../src/search/book-keyword-pruning.ts';
import { bookShelfSelection } from '../../src/search/discovery-request.ts';
import { discoveryNameSort } from '../../src/search/discovery-query.ts';
import {
  discoveryBulkBody,
  discoveryDocumentActions,
  discoveryIndexDefinition,
} from '../../src/search/discovery-documents.ts';
import { compileDiscoveryCapture, compileDiscoveryFilter } from '../../src/search/discovery-filter.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';

test('Book shelf pruning preserves unknowns and ordered continuations independently of ranked keywords', async () => {
  const url = process.env.OPENSEARCH_URL;
  if (!url) throw new Error('OPENSEARCH_URL must name the configured native engine');
  const search = createOpenSearch(url);
  const index = `test-book-keywords-${crypto.randomUUID().slice(0, 8)}-discovery-g1`;
  const f = await fixture({ isolated: true, bookSearchFacets: true });
  let installed = false;
  try {
    const subjects = subjectSource(f.db.pool, f.config.routeKey);
    const relations = relationSource(f.db.pool, f.config.routeKey);
    async function unused(): Promise<never> {
      throw new Error('The candidate query does not hydrate documents');
    }
    const registry = createDiscoveryRegistry({
      release: f.meaning.release,
      semantic: {
        source: subjects,
        hydrate: unused,
        icons: Object.fromEntries(Object.keys(f.meaning.release.types).map((kind) => [kind, 'catalogue'])),
      },
      accounts: {
        source: { read: unused, page: unused, count: unused },
        hydrate: unused,
        labels: { en: 'Accounts' },
        icon: 'account',
      },
    });
    const keyword = await f.create('skos:Concept');
    const other = await f.create('skos:Concept');
    const property = 'schema:keywords';
    const genre = await f.create('skos:Concept');
    const book = (value?: string, category?: string) =>
      f.create('schema:Book', {
        'schema:wordCount': [statement('schema:wordCount', { amount: '+100000', unit: '1' })],
        ...(value === undefined ? {} : { [property]: [statement(property, value)] }),
        ...(category === undefined ? {} : { 'schema:genre': [statement('schema:genre', category)] }),
      });
    const matching = await book(keyword, genre);
    const wrong = await book(other, other);
    const empty = await book();
    const legacy = await book(other, other);
    const withheld = await book(keyword, other);
    const withheldGenre = await book(other, genre);
    async function action(id: string) {
      const route = routeOf(id)!;
      const snapshot = await subjects.read(partitionOf(route), [id]);
      if (id === legacy) {
        delete snapshot.subjects[0]!.completeBookKeywords;
        delete snapshot.subjects[0]!.completeBookGenres;
      }
      const [action] = discoveryDocumentActions(registry, { owner: 'semantic', snapshot }, [
        { owner: 'semantic', kind: 'schema:Book', id, route },
      ]);
      if (action?.op !== 'index' || action.document.owner !== 'semantic') throw new Error('Expected Book action');
      return { ...action, document: action.document };
    }
    const visible = await Promise.all([matching, wrong, empty, legacy].map(action));

    await f.post(`/v1/subjects/${keyword}:hide`, { reason: 'Withdraw the selected Book tag' });
    await f.post(`/v1/subjects/${genre}:hide`, { reason: 'Withdraw the selected Book genre' });
    const hidden = await action(withheld);
    const hiddenGenre = await action(withheldGenre);
    expect(hiddenGenre.document.statements).not.toContain(`schema:genre=${genre}`);
    expect(hiddenGenre.document.relation_facet_overflow).not.toContain(COMPLETE_BOOK_GENRES);
    expect(hiddenGenre.document.relation_facet_overflow).toContain(COMPLETE_BOOK_KEYWORDS);
    expect(hidden.document.relation_facet_overflow).toContain(COMPLETE_BOOK_GENRES);
    expect(hidden.document.statements).not.toContain(`${property}=${keyword}`);
    expect(hidden.document.relation_facet_overflow).toContain(property);
    expect(hidden.document.relation_facet_overflow).not.toContain(COMPLETE_BOOK_KEYWORDS);
    expect(
      visible.slice(0, 3).every(({ document }) => document.relation_facet_overflow?.includes(COMPLETE_BOOK_KEYWORDS)),
    ).toBe(true);
    expect(
      visible.slice(0, 3).every(({ document }) => document.relation_facet_overflow?.includes(COMPLETE_BOOK_GENRES)),
    ).toBe(true);
    expect(visible[3]!.document.relation_facet_overflow).not.toContain(COMPLETE_BOOK_GENRES);
    expect(visible[3]!.document.relation_facet_overflow).toContain(property);
    expect(visible[3]!.document.relation_facet_overflow).not.toContain(COMPLETE_BOOK_KEYWORDS);

    expect((await search.request('PUT', `/${index}`, discoveryIndexDefinition())).status).toBe(200);
    installed = true;
    expect(await search.bulkRaw!(discoveryBulkBody(registry, index, [...visible, hidden, hiddenGenre]))).toMatchObject({
      errors: false,
    });
    await search.request('POST', `/${index}/_refresh`);

    const { query: stock } = compileDiscoveryFilter(
      {
        and: [
          { type: { in: ['schema:Book'] } },
          { statement: { property, in: [keyword] } },
          { statement: { property: 'schema:wordCount', range: { gte: 100000, unit: '1' } } },
        ],
      },
      registry,
      f.meaning.release,
    );
    const query = { bool: { must: [{ match: { search_text: 'Native' } }], filter: [stock] } };
    const pruned = pruneBookKeywordCandidates(query, keyword);
    async function ranked(filter: Record<string, unknown>, after?: [number, string]) {
      const response = await search.request<{ hits: { hits: { _source: { id: string }; sort: [number, string] }[] } }>(
        'POST',
        `/${index}/_search`,
        { query: filter, size: 10, sort: [{ _score: 'desc' }, { id: 'asc' }], search_after: after },
      );
      expect(response.status).toBe(200);
      return response.body.hits.hits.map(({ _source: { id }, sort }) => ({ id, sort }));
    }
    const stockHits = await ranked(query);
    expect(stockHits.map(({ id }) => id).sort()).toEqual(
      [matching, wrong, empty, legacy, withheld, withheldGenre].sort(),
    );
    const prunedHits = await ranked(pruned);
    expect(prunedHits).toEqual(stockHits.filter(({ id }) => id !== wrong && id !== empty && id !== withheldGenre));
    expect(await ranked(pruned, prunedHits[0]!.sort)).toEqual(prunedHits.slice(1));

    // Restoration changes native disclosure without replacing the frozen index copy.
    await f.post(`/v1/subjects/${keyword}:restore`, { reason: 'Restore the selected Book tag' });
    await f.post(`/v1/subjects/${genre}:restore`, { reason: 'Restore the selected Book genre' });
    for (const [property, value, unavailable] of [
      ['schema:keywords', keyword, withheld],
      ['schema:genre', genre, withheldGenre],
    ] as const) {
      const filter = { and: [{ type: { in: ['schema:Book'] } }, { statement: { property, in: [value] } }] };
      const request = { representation: 'discovery-v1', filter, limit: 10, kindPage: { limit: 8 } } as const;
      const shelf = bookShelfSelection(request, {}, filter)!;
      expect(shelf).toEqual({ property, value });
      expect(bookShelfSelection({ ...request, realmId: other }, {}, filter)).toBeUndefined();
      expect(bookShelfSelection({ ...request, kindCountLeaf: 0 }, {}, filter)).toBeUndefined();
      expect(bookShelfSelection({ ...request, text: 'Native' }, {}, filter)).toBeUndefined();
      expect(bookShelfSelection(request, { feedWindow: {} }, filter)).toBeUndefined();
      const plan = compileDiscoveryCapture(
        {
          representation: 'discovery-v1',
          comparator: 'mixed-public-v1',
          sort: 'name',
          filterDocument: filter,
          text: undefined,
          size: 21,
          pageSize: 10,
        },
        registry,
        f.meaning.release,
      );
      expect(matchesBookShelf(plan, shelf)).toBe(true);
      expect(matchesBookShelf(plan, { ...shelf, value: other })).toBe(false);
      expect(matchesBookShelf({ ...plan, sort: 'id' }, shelf)).toBe(false);
      const { query } = compileDiscoveryFilter(filter, registry, f.meaning.release);
      const narrowed = pruneBookShelfCandidates(query, shelf);
      async function ordered(after?: unknown[]) {
        const response = await search.request<{ hits: { hits: { _source: { id: string }; sort: unknown[] }[] } }>(
          'POST',
          `/${index}/_search`,
          {
            query: narrowed,
            size: 10,
            sort: discoveryNameSort,
            search_after: after,
          },
        );
        return response.body.hits.hits.map(({ _source: { id }, sort }) => ({ id, sort }));
      }
      const rows = await ordered();
      expect(rows.map((row) => row.id).sort()).toEqual([matching, legacy, unavailable].sort());
      expect(await ordered(rows[0]!.sort)).toEqual(rows.slice(1));
    }
    async function current(hits: typeof stockHits) {
      const page = await relations.prepareBookKeywords(
        hits.map(({ id }) => id),
        [keyword],
        Date.now() + 5000,
      );
      expect(await page.revalidate()).toBe(true);
      return hits.filter((_, i) => page.matches[i] === true);
    }
    expect(await current(await ranked(pruned))).toEqual(await current(stockHits));
    expect((await current(prunedHits)).map(({ id }) => id).sort()).toEqual([matching, withheld].sort());
  } finally {
    try {
      if (installed) await search.request('DELETE', `/${index}`);
    } finally {
      await f.close();
    }
  }
}, 180_000);
