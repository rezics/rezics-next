import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { eventCriteriaFor, isEventSearchPage, type EventScope, type EventSelection } from '@rezics/filter';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { discoveryKey, type ReleasedDiscoveryFixture } from '../support/released-discovery.ts';

/** One Zone has a public work timeline and a separate private Collection. Neither grants access to the other. */
export async function acceptEventZones(
  fixture: ReleasedDiscoveryFixture,
  { work, opening, hidden, collectionId }: { work: string; opening: string; hidden: string; collectionId: string },
) {
  await fixture.setup.openFeatures(['zone_sources']);
  await fixture.grantAccount('alice', ['zone:create'], GLOBAL_CONTEXT);
  const story: EventScope = { axis: 'story', work, maxThrough: 4, unit: 'chapter' };
  const dates: EventScope = { axis: 'calendar' };
  function timeline(route: string, source: 'scope' | 'collection', scope: EventScope) {
    return {
      id: randomUUID(),
      route,
      document: {
        root: { props: {} },
        content: [{ type: 'EventTimeline', props: { id: 'timeline', source, scope, limit: 1 } }],
      },
    };
  }
  const configuration = {
    labels: { en: 'Reading room' },
    primaryLanguage: 'en',
    scope: ['event/all'],
    pages: [
      { id: randomUUID(), route: '', document: { root: { props: {} }, content: [] } },
      timeline('publication', 'collection', dates),
      timeline('story', 'scope', story),
    ],
  };
  const created = await fixture.request(
    'alice',
    'POST',
    '/v1/zones',
    { configuration, mounts: [collectionId], visibility: 'private' },
    discoveryKey(),
  );
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const { id, revision } = created.body.zone as { id: string; revision: string };
  const path = '/v1/zones/' + id;
  const published = await fixture.request(
    'alice',
    'POST',
    path + ':publish',
    { visibility: 'public' },
    { ...discoveryKey(), 'if-match': JSON.stringify(revision) },
  );
  expect(published.status, JSON.stringify(published.body)).toBe(200);

  const read = (route: string, events?: EventSelection, cursor?: string, reader: 'alice' | 'anonymous' = 'anonymous') =>
    fixture.request(reader, 'POST', path + ':readPage' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''), {
      target: { route },
      languages: ['en'],
      ...(events && { selection: { events } }),
    });
  async function window(route: string, scope: EventScope, events?: EventSelection, cursor?: string, reader?: 'alice') {
    for (let step = 0; step < 8; step++) {
      const response = await read(route, events, cursor, reader);
      const body = response.body;
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect(JSON.stringify(body)).not.toContain(collectionId);
      expect(JSON.stringify(body)).not.toContain('event/all');
      if (response.status === 202) {
        expect(body).not.toHaveProperty('reads');
        expect(body.next).toBeString();
        cursor = body.next as string;
        continue;
      }
      expect(response.status, JSON.stringify(body)).toBe(200);
      const { r0 } = body.reads as { r0: { status: number; body: unknown } };
      expect(r0.status).toBe(200);
      if (!isEventSearchPage(r0.body, eventCriteriaFor(scope, events ?? {}), 1, cursor) || r0.body.state !== 'ready')
        throw new Error('The routed timeline was outside its selected scope');
      return r0.body;
    }
    throw new Error('The small timeline did not finish');
  }
  const start = await window('story', story);
  expect(start.events.map((row) => row.id)).toEqual([opening]);
  expect(JSON.stringify(start)).not.toContain(hidden);
  const first = await window('story', story, { through: 4 });
  expect(first.events.map((row) => row.id)).toEqual([hidden]);
  if (!first.next) throw new Error('Expected a continuation for the other chapter');
  expect((await window('story', story, { through: 4 }, first.next)).events.map((row) => row.id)).toEqual([opening]);
  expect((await read('story', { through: 5 })).status).toBe(400);
  expect((await read('story', { through: 1 }, first.next)).status).toBe(400);

  const guest = await read('publication');
  expect([403, 404]).toContain(guest.status);
  expect(guest.body).not.toHaveProperty('reads');
  const own = await window('publication', dates, undefined, undefined, 'alice');
  expect(own.events).toHaveLength(1);
  expect(own.next).toBeString();
}
