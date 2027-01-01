import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { EVENT_LIMITS, type EventCard, type EventCriteria } from '@rezics/filter';
import { normalizeSourceStatement } from '../../src/semantic/scope-leaf-selection.ts';
import type { SelectedEvent } from '../../src/semantic/index.ts';
import { DEFAULT_CATALOGUE_PROPERTIES, publishedCatalogueProperties } from '../../src/search/catalogue-properties.ts';
import { parseEventRequest } from '../../src/search/event-admission.ts';
import { eventCard, eventEvidence } from '../../src/search/event-cards.ts';
import { openEventCursor } from '../../src/search/event-cursor.ts';
import { readGlobalEventPage, type EventPage } from '../../src/search/event-page.ts';
import { projectEventTime, resolveEventDate } from '../../src/search/event-projection.ts';
import { eventHitPlan, eventOrderBytes } from '../../src/search/event-query.ts';
import { EVENT_BATCH } from '../../src/search/event-selections.ts';
import { subjectPartition } from '../../src/search/source.ts';
import { parseText } from '../../src/search/text.ts';

const id = (n: number) => '018f0000-0000-7000-8000-' + String(n).padStart(12, '0');
const card = (id: string): EventCard => ({
  type: 'schema:Event',
  id,
  name: 'Recorded event',
  date: null,
  relations: [],
  sources: [],
});

test('story projection requires a single exact progress qualifier and keeps reveal order separate from chronology', () => {
  const property = 'rezics:storyWork';
  const work = id(1);
  const qualifier = (property: string, content: unknown) => ({ property, value: { type: 'value', content } });
  const revealed = qualifier('rezics:revealAt', { unit: '1', amount: '+3' });
  function story(...qualifiers: ReturnType<typeof qualifier>[]) {
    return normalizeSourceStatement(
      property,
      {
        value: { type: 'value', content: work },
        qualifiers,
      },
      bundledRelease.properties,
    )!;
  }
  const dated = story(revealed, qualifier('rezics:storyDate', '08-30'), qualifier('rezics:storyPeriod', 'night'));
  expect(projectEventTime([dated])).toEqual({
    work,
    order: 'd08-30-4',
    reveal_order: '0000000003-d08-30-4',
    reveal_at: 3,
  });
  for (const bad of [
    story(),
    story(revealed, revealed),
    story(qualifier('rezics:revealAt', { unit: '1', amount: '+3', lowerBound: '+2', upperBound: '+4' })),
    story(qualifier('rezics:revealAt', { unit: '1', amount: '+3.000000000000001' })),
    story(revealed, qualifier('rezics:storyPeriod', 'night')),
  ])
    expect(projectEventTime([bad])).toBeUndefined();
  expect(projectEventTime([dated, dated])).toBeUndefined();
  expect(projectEventTime([dated, { property: 'wdt:P585', value: 'ambiguous' }])).toBeUndefined();
  expect(resolveEventDate([{ property, content: work, qualifiers: [] }])).toBeUndefined();
  expect(resolveEventDate([])).toBeNull();

  const desc: EventCriteria = { axis: 'calendar', direction: 'desc' };
  const earlier = eventOrderBytes({ axis: 'calendar', start: { year: -299 } }, desc);
  const later = eventOrderBytes({ axis: 'calendar', start: { year: 1620 } }, desc);
  expect(Buffer.compare(later, earlier)).toBeLessThan(0);
  expect(Buffer.compare(earlier, eventOrderBytes(null, desc))).toBeLessThan(0);
});

test('Zone and visitor clauses on one property both need proof, including matches beyond the card limit', () => {
  const property = 'wdt:P921';
  const relations = Array.from({ length: EVENT_LIMITS.cardRelations + 2 }, (_, i) => ({
    property,
    subjectId: id(i + 1),
    name: 'Topic ' + i,
  }));
  const event = { ...card(id(100)), relations };
  const criteria: EventCriteria = {
    axis: 'calendar',
    relations: [
      { property, in: [id(1)] },
      { property, in: [id(101)], concept: { scheme: id(102), includeChildren: true } },
    ],
  };
  const child = relations.at(-1)!;
  const membership = new Map([[1, new Set([child.subjectId])]]);
  expect(eventCard(event, criteria, new Map())).toBeUndefined();
  expect(eventCard({ ...event, relations: relations.slice(1) }, criteria, membership)).toBeUndefined();
  const result = eventCard(event, criteria, membership)!;
  expect(result.relations).toHaveLength(EVENT_LIMITS.cardRelations);
  expect(result.relations.slice(0, 2)).toEqual([relations[0]!, child]);
});

test('a Context term stays local and a grouped citation cannot reveal an undisclosed Event', () => {
  const contextId = id(1);
  const property = 'c' + contextId.replaceAll('-', '') + ':related-work';
  const work = id(2);
  const future = id(3);
  const query = {
    representation: 'events-v1' as const,
    events: {
      axis: 'story' as const,
      contextId,
      work,
      through: 2,
      relations: [{ property, in: [work] }],
    },
  };
  expect(() =>
    parseEventRequest(
      {
        ...query,
        events: { ...query.events, contextId: id(9) },
      },
      bundledRelease,
    ),
  ).toThrow();
  const plan = parseEventRequest(query, bundledRelease);
  const event: SelectedEvent = {
    id: id(4),
    revision: 1,
    type: 'schema:Event',
    labels: { en: 'Return' },
    aliases: {},
    descriptions: {},
    related: {
      [work]: { type: 'schema:Book', labels: { en: 'Departure' } },
      [future]: { type: 'schema:Event', labels: { en: 'Future' } },
    },
    propertyLabels: { [property]: { en: 'Related work' } },
    statements: {
      [property]: [
        {
          id: id(5),
          rank: 'normal',
          property: { id: property, data_type: 'wikibase-item' },
          value: { type: 'value', content: work },
          qualifiers: [],
          rezics: { release: 'fixture', revision: 1 },
          references: [
            {
              hash: 'fixture',
              parts: [
                {
                  property: { id: 'schema:citation', data_type: 'wikibase-item' },
                  value: { type: 'value', content: future },
                },
                {
                  property: { id: 'schema:url', data_type: 'url' },
                  value: { type: 'value', content: 'https://example.org/future' },
                },
              ],
            },
          ],
        },
      ],
    },
  };
  const date = { axis: 'story' as const, work, revealAt: 1 };
  const read = (links: string[]) =>
    eventCard(eventEvidence(plan, event, date, new Set(links))!, plan.criteria, new Map());
  expect(read([])?.relations[0]?.propertyLabel).toBe('Related work');
  expect(read([])?.sources).toEqual([]);
  expect(read([future])?.sources).toHaveLength(2);
  event.statements[property]![0]!.qualifiers.push({
    property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
    value: { type: 'value', content: { amount: '+2', unit: '1' } },
  });
  expect(read([future])).toBeUndefined();
});

test('the ordered index uses only covered positive inputs and leaves negation and roles to the live matcher', () => {
  const request = {
    representation: 'events-v1' as const,
    events: {
      axis: 'calendar' as const,
      range: { gte: '1620' },
      relations: [{ property: 'wdt:P710', in: [id(1)], role: id(2) }],
    },
  };
  const enrolled = publishedCatalogueProperties(bundledRelease, DEFAULT_CATALOGUE_PROPERTIES);
  expect(enrolled).toEqual(DEFAULT_CATALOGUE_PROPERTIES);
  const plan = parseEventRequest({ ...request, text: parseText('title -unpublished') }, bundledRelease);
  const narrowed = eventHitPlan(plan, 1, 10);
  expect(narrowed.query).toBeUndefined();
  const filter = JSON.stringify(narrowed.filter);
  expect(filter).toContain('event.upper');
  expect(filter).toContain(id(1));
  expect(filter).not.toContain(id(2));
  expect(eventHitPlan({ ...plan, text: parseText('title') }, 1, 10).query).toBeDefined();
});

test('a sparse chronological stream reopens pending IDs, preserves lookahead and rejects a changed observation', async () => {
  const query = { representation: 'events-v1', events: { axis: 'calendar' }, limit: 2 } as const;
  const plan = parseEventRequest(query, bundledRelease);
  const ring = { current: 0, keys: new Map([[0, new Uint8Array(32).fill(1)]]) };
  const binding = { operation: 'subjects.search.events-v1', request: query, principal: 'anonymous' };
  const generation = { generation: 1, indexUuid: 'physical' };
  const rows = 2 * EVENT_BATCH;
  const visible = new Set([id(2), id(rows + 1), id(rows + 3)]);
  const all = Array.from({ length: rows + 3 }, (_, i) => ({
    id: id(i + 1),
    sort: [null, id(i + 1)],
    partition: subjectPartition(id(i + 1)),
    securityRevision: 1,
    index: 'physical',
    matched: [],
  }));
  const now = Date.now();
  const watermark = 'a'.repeat(64) + '.10';
  const close = async () => watermark;
  const reader = { basis: 'viewer', latest: now, validUntil: now + 10_000, current: () => true };
  async function read(token?: string, observation = 'observation', verified = true) {
    const page: EventPage = {
      plan,
      cursor: await openEventCursor(ring, binding, generation, observation, now, token),
      asOf: new Date(now).toISOString(),
      async coverage(previous) {
        expect(previous).toBe(token ? watermark : null);
        return { watermark, reader, close, requireLive() {} };
      },
      finish: close,
      selections: {
        basis: [],
        async confirm() {},
        async select(ids) {
          return { cards: ids.filter((key) => visible.has(key)).map(card), async confirm() {} };
        },
      },
    };
    return readGlobalEventPage(page, async (size, after) => {
      const hits = all.filter((row) => !after || row.id > after[1]).slice(0, size);
      return {
        asOf: page.asOf,
        hits,
        async confirm(ids) {
          expect(ids.slice(-hits.length)).toEqual(hits.map(({ id }) => id));
          return verified;
        },
      };
    });
  }
  expect(await read(undefined, 'observation', false)).toBeNull();
  const pending = await read();
  if (pending?.state !== 'preparing') throw new Error('A partial page escaped before exhaustion');
  expect(pending.next).not.toContain(id(2));
  const first = await read(pending.next);
  if (first?.state !== 'ready' || !first.next) throw new Error('Missing authorized lookahead');
  expect(first.events.map((event) => event.id)).toEqual([id(2), id(rows + 1)]);
  const last = await read(first.next);
  if (last?.state !== 'ready') throw new Error('Expected paid EOF');
  expect(last.events.map((event) => event.id)).toEqual([id(rows + 3)]);
  expect(last.next).toBeNull();
  await expect(read(first.next, 'changed')).rejects.toMatchObject({ code: 'search_restart_required' });
  visible.delete(id(2));
  await expect(read(pending.next)).rejects.toMatchObject({ code: 'search_restart_required' });
});
