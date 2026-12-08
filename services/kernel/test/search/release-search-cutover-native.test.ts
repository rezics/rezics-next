import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { routeOf } from '../../src/route/route.ts';
import { discoveryDocumentActions, discoveryIndexDefinition } from '../../src/search/discovery-documents.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { documentActions } from '../../src/search/document.ts';
import { compileFilter } from '../../src/search/filter.ts';
import { discoveryAliasMatches } from '../../src/search/generations.ts';
import { readSearchWriterPhysicalTarget } from '../../src/search/identity-epoch-participant-physical.ts';
import {
  createDiscoveryIndex,
  createSubjectIndex,
  discoveryAlias,
  discoveryIndexName,
  discoveryPhysicalTargetMatches,
  markSubjectCalendarReady,
  readCalendarPhysicalIndexUuid,
  readDiscoveryPhysicalIdentity,
  readSubjectCalendarFormat,
  subjectAlias,
  subjectGenerations,
  subjectIndexDefinition,
  subjectIndexName,
  subjectRebuildFormatCurrent,
} from '../../src/search/indices.ts';
import { createOpenSearch, type OpenSearch } from '../../src/search/opensearch.ts';
import { CALENDAR_INDEX_FORMAT, LEGACY_CALENDAR_INDEX_FORMAT } from '../../src/search/release-search-calendar.ts';
import { subjectPartition } from '../../src/search/source.ts';
import { writeIndexActions } from '../../src/search/write-actions.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { createSemanticDriver } from '../semantic/outcome-driver.ts';

function oldCalendarMapping(mappings: unknown) {
  const current = mappings as { _meta: Readonly<Record<string, unknown>> };
  return { ...current, _meta: { ...current._meta, calendar_range_format: LEGACY_CALENDAR_INDEX_FORMAT } };
}

test('native Search and Discovery refuse old calendar PITs after physical alias cutover', async () => {
  const driver = await createSemanticDriver();
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const suffix = crypto.randomUUID().slice(0, 8);
  const subjectPrefix = `calendar-subject-${suffix}-`;
  const discoveryPrefix = `calendar-discovery-${suffix}-`;
  const oldSubject = subjectIndexName(subjectPrefix, 1);
  const newSubject = subjectIndexName(subjectPrefix, 2);
  const oldDiscovery = discoveryIndexName(discoveryPrefix, 1);
  const newDiscovery = discoveryIndexName(discoveryPrefix, 2);
  const writeAlias = `${oldSubject}-writer-${crypto.randomUUID().replaceAll('-', '')}`;
  const oldAllocation = crypto.randomUUID();
  const newAllocation = crypto.randomUUID();
  const created: string[] = [];
  const pits = new Set<string>();
  const source = subjectSource(driver.fixtures.pool, Buffer.from(driver.fixtures.runtime.routeKey, 'base64url'));
  const property = 'schema:datePublished';
  const type = 'schema:Recipe';
  const rawDate = {
    time: '-0001-02-00T00:00:00Z',
    precision: 10,
    calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
  };
  const query = compileFilter(
    { statement: { property, range: { type: 'time', gte: '0000-02-29', lte: '0000-02-29' } } },
    { prefix: 'calendar', calendarFormat: CALENDAR_INDEX_FORMAT },
  ).query;
  async function openPit(target: string) {
    const { body } = await search.request<{ pit_id: string }>('POST', `/${target}/_search/point_in_time`, undefined, {
      query: { keep_alive: '1m' },
    });
    pits.add(body.pit_id);
    return body.pit_id;
  }
  async function exactHits(pit: string) {
    const { body } = await search.request<{
      pit_id?: string;
      timed_out: boolean;
      _shards: { failed: number };
      hits: { hits: { _id: string; _index: string }[] };
    }>('POST', '/_search', { pit: { id: pit }, query }, { query: { allow_partial_search_results: false } });
    if (body.pit_id) pits.add(body.pit_id);
    expect(body.timed_out).toBe(false);
    expect(body._shards.failed).toBe(0);
    return body.hits.hits.map((hit) => [hit._index, hit._id]);
  }
  try {
    await driver.grant('steward', ['subject:create', 'statement:propose'], driver.globalContext);
    const written = await driver.request(
      'steward',
      'POST',
      '/v1/subjects',
      {
        type,
        labels: { en: 'Historical recipe' },
        statements: { [property]: [{ property: { id: property }, value: { type: 'value', content: rawDate } }] },
      },
      { 'Idempotency-Key': JSON.stringify(crypto.randomUUID()) },
    );
    expect(written.status, JSON.stringify(written.body)).toBe(201);
    const { id } = written.body.subject as { id: string };
    const partition = subjectPartition(id);
    const current = await source.read(partition, [id]);
    const selected = current.subjects[0]!;
    expect(selected?.statements).toContainEqual({
      property,
      value: rawDate.time,
      facet: { kind: 'time', year: 0, month: 2 },
    });
    const old = {
      ...current,
      subjects: [
        {
          ...selected,
          statements: selected.statements.map((statement) =>
            statement.property === property
              ? { ...statement, facet: { kind: 'time' as const, year: -1, month: 2 } }
              : statement,
          ),
        },
      ],
    };
    const noHydration = async (): Promise<never> => {
      throw new Error('Native calendar candidate proof requires no hydration');
    };
    const registry = createDiscoveryRegistry({
      release: bundledRelease,
      semantic: {
        source,
        hydrate: noHydration,
        icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
      },
      accounts: {
        source: { read: noHydration, count: noHydration, page: noHydration },
        hydrate: noHydration,
        labels: { en: 'Accounts' },
        icon: 'account',
      },
    });
    const subject = subjectIndexDefinition();
    const discovery = discoveryIndexDefinition();
    await search.request('PUT', `/${oldSubject}`, {
      ...subject,
      mappings: oldCalendarMapping(subject.mappings),
      aliases: { [writeAlias]: { is_write_index: true }, [subjectAlias(subjectPrefix)]: {} },
    });
    created.push(oldSubject);
    const oldMixedMappings = oldCalendarMapping(discovery.mappings);
    await search.request('PUT', `/${oldDiscovery}`, {
      ...discovery,
      mappings: { ...oldMixedMappings, _meta: { ...oldMixedMappings._meta, incarnation: oldAllocation } },
      aliases: { [discoveryAlias(discoveryPrefix)]: {} },
    });
    created.push(oldDiscovery);
    await createSubjectIndex(search, subjectPrefix, 2);
    created.push(newSubject);
    await createDiscoveryIndex(search, discoveryPrefix, 2, newAllocation);
    created.push(newDiscovery);
    const subjectKey = { owner: 'semantic' as const, kind: type, route: routeOf(id)!, id };
    let discoveryId = '';
    for (const [snapshot, subjectTarget, discoveryTarget] of [
      [old, oldSubject, oldDiscovery],
      [current, newSubject, newDiscovery],
    ] as const) {
      const [ordinary] = documentActions(snapshot, [id]);
      const [mixed] = discoveryDocumentActions(registry, { owner: 'semantic', snapshot }, [subjectKey]);
      if (ordinary?.op !== 'index' || mixed?.op !== 'index')
        throw new Error('Calendar candidate projection is missing');
      discoveryId = mixed.id;
      for (const [target, action] of [
        [subjectTarget, ordinary],
        [discoveryTarget, mixed],
      ] as const)
        await search.request('PUT', `/${target}/_doc/${encodeURIComponent(action.id)}`, action.document, {
          query: { refresh: true },
        });
    }
    const retainedSubject = await openPit(oldSubject);
    const retainedDiscovery = await openPit(oldDiscovery);
    const uuid = await markSubjectCalendarReady(search, subjectPrefix, 2);
    const mixed = await readDiscoveryPhysicalIdentity(search, newDiscovery);
    if (!mixed) throw new Error('Discovery successor is missing');
    const requests: string[] = [];
    const observedSearch: OpenSearch = {
      ...search,
      request<T>(...args: Parameters<OpenSearch['request']>) {
        const [method, path] = args;
        requests.push(`${method} ${path}`);
        return search.request<T>(...args);
      },
    };
    const binding = {
      prefix: discoveryPrefix,
      generation: 2,
      uuid: mixed.uuid,
      incarnation: newAllocation,
    };
    expect(await discoveryPhysicalTargetMatches(observedSearch, binding, 'canonical')).toBe(true);
    expect(requests).toEqual([`GET /${newDiscovery}`]);
    expect(await discoveryPhysicalTargetMatches(search, { ...binding, incarnation: oldAllocation }, 'canonical')).toBe(
      false,
    );
    await search.request('POST', '/_aliases', {
      actions: [
        { remove: { index: oldSubject, alias: subjectAlias(subjectPrefix) } },
        { add: { index: newSubject, alias: subjectAlias(subjectPrefix) } },
        { remove: { index: oldDiscovery, alias: discoveryAlias(discoveryPrefix) } },
        { add: { index: newDiscovery, alias: discoveryAlias(discoveryPrefix) } },
      ],
    });

    expect((await subjectGenerations(search, subjectPrefix)).active).toBe(2);
    expect(await readSubjectCalendarFormat(search, subjectPrefix, 2)).toBe(CALENDAR_INDEX_FORMAT);
    expect(
      await discoveryAliasMatches(search, {
        prefix: discoveryPrefix,
        generation: 2,
        uuid: mixed.uuid,
        incarnation: newAllocation,
      }),
    ).toBe(true);
    expect(await readCalendarPhysicalIndexUuid(search, newSubject)).toBe(uuid);
    expect(await readCalendarPhysicalIndexUuid(search, newDiscovery)).toBe(mixed.uuid);
    expect(await exactHits(await openPit(newSubject))).toEqual([[newSubject, id]]);
    expect(await exactHits(await openPit(newDiscovery))).toEqual([[newDiscovery, discoveryId]]);
    for (const [target, pit] of [
      [oldSubject, retainedSubject],
      [oldDiscovery, retainedDiscovery],
    ] as const) {
      await expect(readCalendarPhysicalIndexUuid(search, target)).rejects.toThrow('rebuilt generation');
      // The engine alone would still report zero through the valid old PIT.
      expect(await exactHits(pit)).toEqual([]);
    }
    expect(await subjectRebuildFormatCurrent(search, subjectPrefix, 1)).toBe(false);
    const custody = await readSearchWriterPhysicalTarget(search, oldSubject);
    expect(await readSearchWriterPhysicalTarget(search, oldSubject, 'calendar')).toEqual({
      ...custody,
      calendarCurrent: false,
    });
    expect(custody.writeAlias).toBe(writeAlias);
    await writeIndexActions(search, oldSubject, [{ op: 'delete', id, version: 2n }], {
      rejectConflicts: true,
      writeAlias,
    });
    expect(await exactHits(await openPit(newSubject))).toEqual([[newSubject, id]]);
  } finally {
    try {
      if (pits.size) await search.request('DELETE', '/_search/point_in_time', { pit_id: [...pits] });
    } finally {
      const cleanup = await Promise.allSettled(created.map((index) => search.request('DELETE', `/${index}`)));
      await driver.close();
      expect(cleanup.every((result) => result.status === 'fulfilled')).toBe(true);
    }
  }
}, 120_000);
