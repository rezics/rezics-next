import { expect, test } from 'bun:test';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import {
  discoveryPhysicalTargetMatches,
  readCalendarPhysicalIndexUuid,
  readSubjectCalendarFormat,
  readSubjectCalendarMappingFormat,
  readSubjectCalendarQueryFormat,
  markSubjectCalendarReady,
  SUBJECT_SORT_FORMAT,
  subjectIndexDefinition,
  subjectRebuildFormatCurrent,
} from '../../src/search/indices.ts';
import {
  CALENDAR_INDEX_FORMAT,
  LEGACY_CALENDAR_INDEX_FORMAT,
  calendarIndexDefinition,
} from '../../src/search/release-search-calendar.ts';

test('calendar readiness belongs to the completed physical incarnation', async () => {
  const index = 'test-subjects-g2';
  const definition = calendarIndexDefinition(subjectIndexDefinition()) as {
    mappings: Record<string, unknown> & { _meta: Record<string, unknown> };
  };
  let uuid = 'physical-a';
  let writes = 0;
  const reads: string[] = [];
  const search = {
    async request(method: string, path: string, body?: unknown) {
      if (method === 'GET') reads.push(path);
      if (path.endsWith('/_mapping')) {
        if (method === 'PUT') {
          writes++;
          const metadata = (body as { _meta: Record<string, unknown> })._meta;
          definition.mappings._meta = metadata;
          return { status: 200, body: { acknowledged: true } };
        }
        return { status: 200, body: { [index]: { mappings: definition.mappings } } };
      }
      if (path.endsWith('/_settings')) return { status: 200, body: { [index]: { settings: { index: { uuid } } } } };
      throw new Error(`Unexpected Search request: ${path}`);
    },
  } as unknown as OpenSearch;

  expect(await readSubjectCalendarMappingFormat(search, 'test-', 2)).toBe(CALENDAR_INDEX_FORMAT);
  expect(await readSubjectCalendarFormat(search, 'test-', 2)).toBeNull();
  expect(await markSubjectCalendarReady(search, 'test-', 2)).toBe(uuid);
  expect(await markSubjectCalendarReady(search, 'test-', 2)).toBe(uuid);
  expect(writes).toBe(1);
  expect(await readSubjectCalendarFormat(search, 'test-', 2)).toBe(CALENDAR_INDEX_FORMAT);
  reads.length = 0;
  expect(await readSubjectCalendarQueryFormat(search, 'test-', 2)).toEqual({
    sortFormat: SUBJECT_SORT_FORMAT,
    calendarFormat: CALENDAR_INDEX_FORMAT,
    indexUuid: 'physical-a',
  });
  expect(reads).toEqual([`/${index}/_mapping`, `/${index}/_settings`]);
  uuid = 'physical-b';
  expect(await readSubjectCalendarFormat(search, 'test-', 2)).toBeNull();
  expect(await readSubjectCalendarQueryFormat(search, 'test-', 2)).toEqual({
    sortFormat: SUBJECT_SORT_FORMAT,
    calendarFormat: null,
    indexUuid: null,
  });
  expect(await markSubjectCalendarReady(search, 'test-', 2)).toBe(uuid);
  expect(writes).toBe(2);
  expect(await readSubjectCalendarFormat(search, 'test-', 2)).toBe(CALENDAR_INDEX_FORMAT);
});

test('a retained physical cursor refuses old coordinates while a successor serves and the old partial remains', async () => {
  const legacy = calendarIndexDefinition(subjectIndexDefinition()) as {
    mappings: { _meta: Record<string, unknown> };
  };
  legacy.mappings._meta.calendar_range_format = LEGACY_CALENDAR_INDEX_FORMAT;
  const requests: string[] = [];
  const search = {
    async request(method: string, path: string) {
      requests.push(`${method} ${path}`);
      if (method !== 'GET') throw new Error('The original physical copy must remain untouched');
      const index = path.split('/')[1]!;
      if (path.endsWith('/_mapping')) return { status: 200, body: { [index]: legacy } };
      const format = index.endsWith('-g2') ? CALENDAR_INDEX_FORMAT : LEGACY_CALENDAR_INDEX_FORMAT;
      return {
        status: 200,
        body: {
          [index]: {
            settings: { index: { uuid: index } },
            mappings: { _meta: { incarnation: 'allocation', calendar_range_format: format } },
          },
        },
      };
    },
  } as unknown as OpenSearch;

  await expect(readCalendarPhysicalIndexUuid(search, 'test-subjects-g1')).rejects.toThrow('rebuilt generation');
  expect(await readCalendarPhysicalIndexUuid(search, 'test-subjects-g2')).toBe('test-subjects-g2');
  expect(await subjectRebuildFormatCurrent(search, 'test-', 1)).toBe(false);
  await expect(markSubjectCalendarReady(search, 'test-', 1)).rejects.toThrow('canonical calendar');
  const retained = { prefix: 'test-', generation: 1, uuid: 'test-discovery-g1', incarnation: 'allocation' };
  expect(await discoveryPhysicalTargetMatches(search, retained, 'historical')).toBe(true);
  expect(await discoveryPhysicalTargetMatches(search, retained)).toBe(false);
  expect(await discoveryPhysicalTargetMatches(search, { ...retained, generation: 2, uuid: 'test-discovery-g2' })).toBe(
    true,
  );
  expect(requests.every((value) => value.startsWith('GET '))).toBe(true);
});
