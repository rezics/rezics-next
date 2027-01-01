import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { planReads, platformRegistry } from '@rezics/composition';
import { staticZoneHomeFake } from '../src/kernel/fixtures/static-zones';
import { readZonePage } from '../src/zones/read-page';
import { preview } from '../src/features/zones/editor/api';

test('the route and editor withhold the whole result before serializing a later chapter or a second hidden window', async () => {
  const work = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e11';
  const scope = { axis: 'story', work, maxThrough: 12, unit: 'chapter' };
  const document = {
    root: { props: {} },
    content: [{ type: 'EventTimeline', props: { id: 'events', scope, source: 'scope', limit: 5 } }],
  };
  const key = planReads(platformRegistry, document, { subject: null }).nodes.events!;
  const event = {
    id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e12',
    type: 'schema:Event',
    name: 'Hidden identity',
    date: { axis: 'story', work, revealAt: 3, position: 1 },
    sources: [],
    relations: [],
  };
  const body = {
    representation: 'events-v1',
    state: 'ready',
    events: [event],
    next: null,
    as_of: '2020-01-01T00:00:00Z',
  };
  const slot = { status: 200, body };
  const reads: Record<string, typeof slot> = { [key]: slot };
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async () => Response.json({ ...staticZoneHomeFake, document, reads })) as typeof fetch,
  });
  const id = staticZoneHomeFake.zone.id;
  const read = (through: number) =>
    readZonePage(client, id, { target: { route: '' }, selection: { events: { through } } });
  expect(await read(1)).toEqual({ kind: 'error' });
  const owner = await preview(client, 'Bearer owner', id, '', 'en');
  expect(owner.kind).toBe('failure');
  expect(JSON.stringify(owner)).not.toContain(event.name);
  const current = await read(3);
  expect(current.kind).toBe('page');
  if (current.kind === 'page') expect(current.page.reads[key]?.body).toEqual(body);
  reads.other = slot;
  expect(await read(3)).toEqual({ kind: 'error' });
});
