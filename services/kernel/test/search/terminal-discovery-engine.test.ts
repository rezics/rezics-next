import { expect, spyOn, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { discoveryDocumentActions } from '../../src/search/discovery-documents.ts';
import {
  createDiscoveryIndex,
  discoveryAlias,
  discoveryIndexName,
  readDiscoveryPhysicalIdentity,
} from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import {
  prepareTerminalDiscoveryWindow,
  readTerminalDiscoveryRows,
} from '../../src/search/terminal-discovery-window.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { compileDiscoveryCapture } from '../../src/search/discovery-filter.ts';
import { compileText, parseText } from '../../src/search/text.ts';
import { compileMatchEvidence } from '../../src/search/match-evidence.ts';
import { queryDiscoveryCandidates } from '../../src/search/discovery-query.ts';
import { releasedMultilingualSubject } from './support/released-names.ts';

test('mixed postings bind every examined row to START and yield to retained custody when an excluded owner is examined', async () => {
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const requests = spyOn(search, 'request');
  const prefix = 'terminal-mixed-' + crypto.randomUUID().slice(0, 8) + '-';
  const target = discoveryIndexName(prefix, 1);
  const unneeded = async (): Promise<never> => {
    throw new Error('Engine proof must not consult disclosure');
  };
  const registry = createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: { read: unneeded, count: unneeded },
      hydrate: unneeded,
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
    accounts: {
      source: { read: unneeded, count: unneeded, page: unneeded },
      hydrate: unneeded,
      labels: { en: 'Accounts' },
      icon: 'account',
    },
  });
  const route = 1234,
    partition = partitionOf(route),
    deadline = Date.now() + 30_000;
  const query = 'Lucent 北海';
  const plan = compileDiscoveryCapture(
    {
      representation: 'discovery-v1',
      comparator: 'mixed-public-v1',
      text: parseText(query),
      filterDocument: { kind: { in: ['schema:Book'] } },
      sort: 'relevance',
      boost: query,
      size: 7,
      pageSize: 3,
    },
    registry,
    bundledRelease,
  );
  try {
    const incarnation = crypto.randomUUID();
    await createDiscoveryIndex(search, prefix, 1, incarnation);
    const identity = await readDiscoveryPhysicalIdentity(search, target);
    const scope = { prefix, generation: 1, uuid: identity!.uuid, incarnation };
    await search.request('POST', '/_aliases', { actions: [{ add: { index: target, alias: discoveryAlias(prefix) } }] });
    const book = newId(route),
      series = newId(route);
    for (const [id, kind] of [
      [book, 'schema:Book'],
      [series, 'schema:BookSeries'],
    ] as const) {
      const subject = releasedMultilingualSubject({
        id,
        type: kind,
        labels: [{ language: 'en', value: query }],
        aliases: [],
        descriptions: [],
      });
      const [action] = discoveryDocumentActions(
        registry,
        { owner: 'semantic', snapshot: { partition, position: 7n, subjects: [subject] } },
        [{ owner: 'semantic', kind, route, id }],
      );
      if (action?.op !== 'index') throw new Error('Missing native Subject projection');
      await search.request('PUT', '/' + target + '/_doc/' + encodeURIComponent(action.id), action.document, {
        query: { refresh: true },
      });
    }
    await search.request('POST', '/' + target + '/_flush');
    expect(
      await prepareTerminalDiscoveryWindow(
        search,
        { ...scope, incarnation: crypto.randomUUID() },
        plan,
        registry,
        deadline,
      ),
    ).toBeUndefined();
    const window = await prepareTerminalDiscoveryWindow(search, scope, plan, registry, deadline);
    const start = {},
      result = await window?.execute(start);
    if (!result || !window) throw new Error('Missing real complete mixed window');
    expect(result.hits.map((h) => h.key.id)).toEqual([book]);
    const evidence = compileMatchEvidence(compileText(plan.text!, { field: 'search_text', prefix: 't' }));
    const pit = await search.request<{ pit_id: string }>('POST', '/' + target + '/_search/point_in_time', undefined, {
      query: { keep_alive: '30s', allow_partial_pit_creation: false },
    });
    let rankedPit = pit.body.pit_id;
    try {
      const ranked = await queryDiscoveryCandidates(search, registry, target, rankedPit, {
        size: 4,
        sort: 'relevance',
        query: evidence.query,
        filter: plan.filter!,
        boost: query,
        matchEvidence: evidence,
      });
      const { candidates } = ranked;
      rankedPit = ranked.pit;
      expect(
        result.hits.map((hit) => [hit.key, hit.sort, hit.engineEvidence?.highlight, hit.engineEvidence?.atoms]),
      ).toEqual(candidates.map((hit) => [hit.key, hit.sort, hit.engineEvidence?.highlight, hit.engineEvidence?.atoms]));
      expect(result.hits.map((hit) => [...(hit.matched ?? [])].sort())).toEqual(
        candidates.map((hit) => [...(hit.matched ?? [])].sort()),
      );
      const byName = await queryDiscoveryCandidates(search, registry, target, rankedPit, {
        size: 4,
        sort: 'name',
        filter: plan.filter!,
      });
      rankedPit = byName.pit;
      expect(byName.candidates.map(({ key, document, sort }) => [key.id, document.name_sort, sort[0]])).toEqual([
        [book, query, 'lucent 北海'],
      ]);
    } finally {
      await search.request('DELETE', '/_search/point_in_time', { pit_id: [rankedPit] });
    }
    const own = readTerminalDiscoveryRows(result.receipt, start, target, window.incarnation, plan);
    expect(own?.map((h) => h.id).sort()).toEqual([book, series].sort());
    expect(own?.every((h) => h.partition === partition)).toBe(true);
    expect(readTerminalDiscoveryRows(result.receipt, {}, target, window.incarnation, plan)).toBeUndefined();
    expect(
      readTerminalDiscoveryRows(result.receipt, start, target, window.incarnation, { ...plan, pageSize: 2 }),
    ).toBeUndefined();
    const single = { ...plan, pageSize: 1 };
    const one = await prepareTerminalDiscoveryWindow(search, scope, single, registry, deadline);
    const exactStart = {};
    const exact = await one?.execute(exactStart);
    expect(exact?.hits.map((hit) => hit.key.id)).toEqual([book]);
    expect(
      readTerminalDiscoveryRows(exact!.receipt, exactStart, target, one!.incarnation, single)
        ?.map((row) => row.id)
        .sort(),
    ).toEqual([book, series].sort());

    const both = compileDiscoveryCapture(
      {
        representation: 'discovery-v1',
        comparator: 'mixed-public-v1',
        text: parseText(query),
        filterDocument: { kind: { in: ['schema:Book', 'schema:BookSeries'] } },
        sort: 'relevance',
        boost: query,
        size: 7,
        pageSize: 1,
      },
      registry,
      bundledRelease,
    );
    const continued = await prepareTerminalDiscoveryWindow(search, scope, both, registry, deadline);
    expect(continued).toBeDefined();
    expect(await continued!.execute({})).toBeUndefined();

    const mixedPit = await search.request<{ pit_id: string }>(
      'POST',
      '/' + target + '/_search/point_in_time',
      undefined,
      {
        query: { keep_alive: '30s', allow_partial_pit_creation: false },
      },
    );
    let retainedPit = mixedPit.body.pit_id;
    try {
      const page = { size: 1, sort: 'relevance' as const, query: evidence.query, filter: both.filter!, boost: query };
      const first = await queryDiscoveryCandidates(search, registry, target, retainedPit, page);
      retainedPit = first.pit;
      expect(first.candidates).toHaveLength(1);
      const second = await queryDiscoveryCandidates(search, registry, target, retainedPit, {
        ...page,
        after: first.candidates[0]!.sort,
      });
      retainedPit = second.pit;
      expect(
        first.candidates
          .concat(second.candidates)
          .map(({ key }) => [key.kind, key.id])
          .sort(),
      ).toEqual([
        ['schema:Book', book],
        ['schema:BookSeries', series],
      ]);
    } finally {
      await search.request('DELETE', '/_search/point_in_time', { pit_id: [retainedPit] });
    }

    const id = newId(route);
    const [account] = discoveryDocumentActions(
      registry,
      {
        owner: 'accounts',
        snapshot: {
          partition,
          position: 8n,
          accounts: [{ id, accountKind: 'actor', displayName: query, handle: null, revision: 1n }],
        },
      },
      [{ owner: 'accounts', kind: 'account', id, route }],
    );
    if (account?.op !== 'index') throw new Error('Missing native Account projection');
    await search.request('PUT', '/' + target + '/_doc/' + encodeURIComponent(account.id), account.document, {
      query: { refresh: true },
    });
    const mixed = await prepareTerminalDiscoveryWindow(search, scope, plan, registry, deadline);
    expect(mixed).toBeDefined();
    expect(await mixed!.execute({})).toBeUndefined();

    const rankedReplies = await Promise.all(
      requests.mock.calls.flatMap(([, path, body], index) =>
        path === `/${target}/_search` && (body as { profile?: boolean } | undefined)?.profile
          ? [requests.mock.results[index]!.value]
          : [],
      ),
    );
    expect(rankedReplies).toHaveLength(4);
    for (const reply of rankedReplies) {
      if (!reply || typeof reply !== 'object' || !('body' in reply)) throw Error('Expected a ranked engine reply');
      const { body } = reply;
      const { hits } = body as { hits: { hits: { matched_queries: string[] }[] } };
      expect(hits.hits.length).toBeGreaterThan(0);
      for (const hit of hits.hits) {
        expect(hit.matched_queries).toContain('terminal_anchor');
        expect(hit.matched_queries.filter((name) => name.startsWith('terminal_k'))).toEqual([]);
      }
    }

    await search.request('PUT', '/' + target + '/_mapping', {
      properties: {
        search_text: { type: 'text', analyzer: 'cjk_bigram_v2', search_analyzer: 'standard' },
      },
    });
    expect(await prepareTerminalDiscoveryWindow(search, scope, plan, registry, deadline)).toBeUndefined();
  } finally {
    await search.request('DELETE', '/' + target);
  }
}, 45000);
