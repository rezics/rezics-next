import { expect, test } from 'bun:test';
import { isEventSearchPage, type EventSearchRequest } from '@rezics/filter';
import {
  createReleasedDiscoveryFixture,
  discoveryKey,
  discoveryStatement,
  type CreatedSubject,
  type ReleasedDiscoveryFixture,
} from '../support/released-discovery.ts';
import { acceptEventZones } from '../zones/event-acceptance.ts';

const path = '/v1/subjects:search';
const time = (year: number) => ({
  time: '+' + year + '-00-00T00:00:00Z',
  precision: 9,
  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
});
const qualifier = (id: string, content: string | { amount: string; unit: string }) => ({
  property: { id },
  value: { type: 'value' as const, content },
});

async function earlierDate(fixture: ReleasedDiscoveryFixture, event: CreatedSubject) {
  const room = await fixture.request(
    'editor',
    'POST',
    '/v1/contexts',
    { labels: { en: 'Earlier edition' } },
    discoveryKey(),
  );
  expect(room.status, JSON.stringify(room.body)).toBe(201);
  const context = (room.body.context as { id: string }).id;
  await fixture.grant('acceptor', ['context:accept', 'context:adopt'], context);
  const target = '/v1/subjects/' + event.id;
  const property = 'wdt:P585';
  const proposed = await fixture.request(
    'editor',
    'POST',
    target + '/candidates',
    { statement: discoveryStatement(property, time(1579)) },
    discoveryKey(),
  );
  expect(proposed.status, JSON.stringify(proposed.body)).toBe(201);
  const candidate = proposed.body.candidate;
  const accepted = await fixture.request(
    'acceptor',
    'POST',
    target + '/candidates/' + candidate + ':accept',
    { context, expected_head: null },
    discoveryKey(),
  );
  expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
  const adopted = await fixture.request(
    'acceptor',
    'POST',
    target + ':adopt',
    {
      context,
      property,
      expected_head: null,
      mode: 'replace',
      selection: [{ candidate, rank: 'normal' }],
    },
    discoveryKey(),
  );
  expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
  return context;
}

async function ready(
  fixture: ReleasedDiscoveryFixture,
  request: EventSearchRequest,
  reader: 'anonymous' | 'alice' = 'anonymous',
) {
  const until = Date.now() + 60_000;
  let cursor = request.cursor;
  let steps = 0;
  for (;;) {
    const response = await fixture.request(reader, 'POST', path, { ...request, ...(cursor && { cursor }) });
    if (Date.now() >= until) throw new Error('Timeline did not finish: ' + JSON.stringify(response.body));
    if (response.status === 503 && ['index_not_ready', 'semantic_not_ready'].includes(String(response.body.code))) {
      await Bun.sleep(100);
      continue;
    }
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const page: unknown = response.body;
    if (!isEventSearchPage(page, request.events, request.limit, cursor)) throw new Error('Invalid timeline receipt');
    if (page.state === 'ready') return { ...page, steps };
    if (++steps > 8) throw new Error('A small source did not complete in its paid slices');
    cursor = page.next;
  }
}

test('native timeline orders complete sources before paging, proves roles and independently gates linked Events', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native' });
  try {
    await fixture.setup.openFeatures(['personal_library', 'search', 'search_advanced']);
    const scheme = await fixture.createSubject('skos:ConceptScheme', 'Topics');
    const math = await fixture.createSubject('skos:Concept', 'Mathematics');
    const topic = await fixture.createSubject('skos:Concept', 'Geometry');
    await fixture.adopt(math, discoveryStatement('skos:inScheme', scheme.id));
    await fixture.adopt(topic, discoveryStatement('skos:inScheme', scheme.id));
    await fixture.adopt(topic, discoveryStatement('skos:broader', math.id));
    const author = await fixture.createSubject('schema:Person', 'First author');
    const editor = await fixture.createSubject('schema:Person', 'Editor');
    const role = await fixture.createSubject('skos:Concept', 'Author');
    const span = await fixture.createSubject('schema:Event', 'Correspondence', {
      'schema:startDate': [discoveryStatement('schema:startDate', time(1580))],
      'schema:endDate': [discoveryStatement('schema:endDate', time(1620))],
      'wdt:P921': [discoveryStatement('wdt:P921', topic.id)],
      'wdt:P710': [
        { ...discoveryStatement('wdt:P710', author.id), qualifiers: [qualifier('wdt:P3831', role.id)] },
        discoveryStatement('wdt:P710', editor.id),
      ],
    });
    const circa = await fixture.createSubject('schema:Event', 'Draft', {
      'wdt:P585': [
        {
          ...discoveryStatement('wdt:P585', { ...time(1619), after: 1 }),
          qualifiers: [qualifier('rezics:approximate', 'circa')],
        },
      ],
      'wdt:P921': [discoveryStatement('wdt:P921', topic.id)],
    });
    const dated: CreatedSubject[] = [];
    for (let year = 1634; year >= 1620; year--) {
      dated.push(
        await fixture.createSubject('schema:Event', 'Publication ' + year, {
          'wdt:P585': [discoveryStatement('wdt:P585', time(year))],
          'wdt:P921': [discoveryStatement('wdt:P921', topic.id)],
        }),
      );
    }
    const publication = dated.at(-1)!;
    const contextId = await earlierDate(fixture, publication);
    const book = await fixture.createSubject('schema:Book', 'A voyage');
    const story = (at: number, position: number) => ({
      ...discoveryStatement('rezics:storyWork', book.id),
      qualifiers: [
        qualifier('rezics:revealAt', { amount: '+' + at, unit: '1' }),
        qualifier('rezics:storyPosition', { amount: '+' + position, unit: '1' }),
      ],
    });
    const earlier = await fixture.createSubject('schema:Event', 'Hidden departure', {
      'rezics:storyWork': [story(4, 1)],
    });
    const opening = await fixture.createSubject('schema:Event', 'Arrival', {
      'rezics:storyWork': [story(1, 2)],
      'rezics:previousEvent': [discoveryStatement('rezics:previousEvent', earlier.id)],
    });
    const collection = await fixture.request(
      'alice',
      'POST',
      '/v1/collections',
      {
        title: 'Private publishing chronology',
        visibility: 'private',
      },
      discoveryKey(),
    );
    expect(collection.status, JSON.stringify(collection.body)).toBe(201);
    const id = (collection.body.collection as { id: string }).id;
    // The earliest admitted member is last in placement order. Omit the intermediate Draft completely.
    for (const member of [...dated, book, span]) {
      const added = await fixture.request(
        'alice',
        'POST',
        '/v1/collections/' + id + '/members',
        { target: { family: 'subject', id: member.id } },
        discoveryKey(),
      );
      expect(added.status, JSON.stringify(added.body)).toBe(201);
    }
    await fixture.prepareCollectionSource('alice', id);
    await fixture.catchUp([scheme, math, topic, author, editor, role, span, circa, ...dated, book, earlier, opening]);

    const calendar = { axis: 'calendar', range: { gte: '1620', lte: '1620' } } as const;
    const request: EventSearchRequest = { representation: 'events-v1', events: calendar };
    const civil = await ready(fixture, request);
    expect(civil.events.map((row) => row.id)).toEqual([span.id, publication.id]);
    expect(civil.events[0]!.sources.some((entry) => entry.url?.startsWith('https://example.org/'))).toBe(true);
    const local = await ready(fixture, {
      ...request,
      events: { axis: 'calendar', contextId, range: { lte: '1580' } },
    });
    expect(local.events.map((row) => row.id)).toEqual([publication.id, span.id]);
    const widened = await ready(fixture, { ...request, events: { ...calendar, includeApproximate: true } });
    expect(widened.events.map((row) => row.id)).toEqual([span.id, circa.id, publication.id]);
    expect(widened.events[1]!.date).toEqual({ axis: 'calendar', start: { year: 1619, after: 1, approximate: true } });
    const participated = (person: string) =>
      ready(fixture, {
        ...request,
        events: { ...calendar, relations: [{ property: 'wdt:P710', in: [person], role: role.id }] },
      });
    expect((await participated(author.id)).events.map((row) => row.id)).toEqual([span.id]);
    expect((await participated(editor.id)).events).toEqual([]);
    const byTopic = (includeChildren: boolean) =>
      ready(fixture, {
        ...request,
        text: 'Correspondence',
        events: {
          ...calendar,
          relations: [{ property: 'wdt:P921', in: [math.id], concept: { scheme: scheme.id, includeChildren } }],
        },
      });
    expect((await byTopic(false)).events).toEqual([]);
    expect((await byTopic(true)).events.map((row) => row.id)).toEqual([span.id]);

    const narrative = { axis: 'story', work: book.id, through: 1 } as const;
    const beginning = await ready(fixture, { ...request, events: narrative });
    expect(beginning.events.map((row) => row.id)).toEqual([opening.id]);
    expect(JSON.stringify(beginning)).not.toContain(earlier.id);
    expect(JSON.stringify(beginning)).not.toContain('Hidden departure');
    const all = { ...narrative, through: 4 };
    const timeline = await ready(fixture, { ...request, events: all });
    expect(timeline.events.map((row) => row.id)).toEqual([earlier.id, opening.id]);
    expect(timeline.events[1]!.relations.some((r) => r.subjectId === earlier.id)).toBe(true);
    const revealed = await ready(fixture, { ...request, events: { ...all, order: 'reveal' } });
    expect(revealed.events.map((row) => row.id)).toEqual([opening.id, earlier.id]);

    const scoped: EventSearchRequest = {
      ...request,
      limit: 1,
      filter: { collection: { id } },
      events: { ...calendar, includeApproximate: true, relations: [{ property: 'wdt:P921', in: [topic.id] }] },
    };
    const first = await ready(fixture, scoped, 'alice');
    expect(first.steps).toBeGreaterThan(0);
    expect(first.events.map((row) => row.id)).toEqual([span.id]);
    if (!first.next) throw new Error('The sealed chronology lost its second page');
    const second = await ready(fixture, { ...scoped, cursor: first.next }, 'alice');
    expect(second.events.map((row) => row.id)).toEqual([publication.id]);
    expect(second.next).toBeNull();
    const changed = await fixture.request('alice', 'POST', path, { ...request, cursor: first.next });
    expect(changed.status).toBe(400);
    expect(changed.body).not.toHaveProperty('events');
    const guest = await fixture.request('anonymous', 'POST', path, scoped);
    expect([403, 404]).toContain(guest.status);
    expect(guest.body).not.toHaveProperty('events');
    await acceptEventZones(fixture, { work: book.id, opening: opening.id, hidden: earlier.id, collectionId: id });
  } finally {
    await fixture.close();
  }
}, 360_000);
