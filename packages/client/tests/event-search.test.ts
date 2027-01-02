import { expect, test } from 'bun:test';
import { rezicsAgent } from '../src/agent/index.ts';
import { createKernelClient } from '../src/index.ts';
import { EventSearchError, searchEvents } from '../src/event-search.ts';

test('timeline readers preserve a sparse cut across callers and reject a later disclosure as a whole', async () => {
  const work = Bun.randomUUIDv7();
  const contextId = Bun.randomUUIDv7();
  const events = { axis: 'story', work, through: 18, contextId } as const;
  const requests: Request[] = [];
  const origin = 'https://kernel.test';
  const as_of = '2026-01-02T01:08:15Z';
  const representation = 'events-v1';
  const visible = {
    id: Bun.randomUUIDv7(),
    type: 'schema:Event',
    name: 'The invitation',
    date: { axis: 'story', work, revealAt: 18, date: '08-31' },
    relations: [],
    sources: [],
  };
  const hidden = { ...visible, id: Bun.randomUUIDv7(), date: { ...visible.date, date: '08-30', revealAt: 19 } };
  const fetcher = (async (url, init) => {
    requests.push(new Request(url, init));
    if (requests.length === 1) return Response.json({ representation, state: 'preparing', next: 'cut-a' });
    if (requests.length === 2)
      return Response.json({ representation, state: 'ready', events: [], as_of, next: 'cut-b' });
    return Response.json({ representation, state: 'ready', events: [hidden, visible], as_of, next: 'cut-c' });
  }) as typeof fetch;
  const agent = rezicsAgent({ origin, topics: ['subjects'], fetch: fetcher });
  const client = createKernelClient(origin, { fetch: fetcher });
  const first = await searchEvents(client, { events, languages: ['en'] });
  expect(first.state).toBe('preparing');
  expect(await agent.call('subject_search_events', { events, cursor: first.next })).toMatchObject({
    events: [],
    next: 'cut-b',
  });
  expect(await requests[1]!.json()).toEqual({ representation, events, cursor: first.next, languages: ['en'] });
  await expect(searchEvents(client, { events, languages: ['en'], cursor: 'cut-b' })).rejects.toBeInstanceOf(
    EventSearchError,
  );
  await expect(agent.call('subject_search_events', { events, cursor: 'cut-b' })).rejects.toThrow();
  expect(requests.map((r) => new URL(r.url).pathname)).toEqual(Array(4).fill('/v1/subjects:search'));
});
