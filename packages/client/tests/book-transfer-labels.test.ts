import { expect, test } from 'bun:test';
import { transferBookLabels } from '../src/book-transfer/labels.ts';
import { json, recordingClient } from './recording-client.ts';

const subjectId = crypto.randomUUID();
const input = { subjectId, key: crypto.randomUUID(), consent: true, names: ['Map', 'Map', 'Map  case'] };
const label = { id: crypto.randomUUID(), revision: 1 };
const assignment = { id: crypto.randomUUID(), revision: 1 };
const assigned = { ...assignment, labelId: label.id, subjectId, label: { name: 'Map' } };
const exact = () => json(200, { labels: [{ ...label, name: 'Map' }], next: 'more' });
const empty = () => json(200, { assignments: [], next: null });
const present = () => json(200, { assignments: [assigned], next: null });

test('a lost assignment reuses the command without recreating the label or adopting a longer prefix', async () => {
  const { client, sent } = recordingClient([
    empty(),
    json(200, { labels: [{ name: 'Maps', id: crypto.randomUUID(), revision: 1 }], next: null }),
    json(201, { label }),
    exact(),
    new Response(null, { status: 503, headers: { 'retry-after': '15' } }),
    empty(),
    exact(),
    json(200, { labels: [], next: null }),
    json(200, { assignment }),
    present(),
    present(),
  ]);
  await transferBookLabels(client, { ...input, consent: false });
  expect(sent).toHaveLength(0);
  expect(await transferBookLabels(client, input)).toMatchObject({
    issue: 'uncertain',
    status: 503,
    retryAfter: '15',
    assigned: [],
  });
  expect(await transferBookLabels(client, input)).toEqual({ assigned: ['Map'], existing: [], skipped: ['Map  case'] });
  expect(await transferBookLabels(client, input)).toEqual({ assigned: [], existing: ['Map'], skipped: ['Map  case'] });
  const writes = sent.filter((request) => request.method === 'POST');
  const path = '/v1/libraryLabels/' + label.id + ':assign';
  expect(writes.map((request) => new URL(request.url).pathname)).toEqual(['/v1/libraryLabels', path, path]);
  expect(await Promise.all(writes.map((request) => request.json()))).toEqual([
    { name: 'Map' },
    { subjectId, expectedLabelRevision: label.revision },
    { subjectId, expectedLabelRevision: label.revision },
  ]);
  const keys = writes.map((request) => request.headers.get('idempotency-key'));
  expect(keys[1]).toBeTruthy();
  expect(keys[1]).toBe(keys[2]);
  expect(keys[1]).not.toBe(keys[0]);
});

test('exclude the wish list and count only assignments still matching their receipts', async () => {
  const wishlist = { id: crypto.randomUUID(), name: 'Map', revision: 1 };
  const atlas = { id: crypto.randomUUID(), name: 'Atlas', revision: 2 };
  const receipt = { id: crypto.randomUUID(), revision: 1 };
  const { client, sent } = recordingClient([
    empty(),
    json(200, { labels: [wishlist], next: null }),
    json(200, { labels: [wishlist], next: null }),
    empty(),
    exact(),
    json(200, { labels: [], next: null }),
    json(200, { assignment }),
    json(200, { labels: [atlas], next: null }),
    json(200, { labels: [], next: null }),
    json(200, { assignment: receipt }),
    json(200, {
      assignments: [{ ...receipt, subjectId, labelId: atlas.id, label: { name: atlas.name } }],
      next: null,
    }),
  ]);
  const reviewed = { ...input, names: ['Map'] };
  expect(await transferBookLabels(client, reviewed)).toEqual({ assigned: [], existing: [], skipped: ['Map'] });
  expect(sent.some((request) => request.method !== 'GET')).toBe(false);
  expect(new URL(sent.at(-1)!.url).searchParams.get('purpose')).toBe('wishlist');
  expect(await transferBookLabels(client, { ...input, names: ['Map', 'Atlas'] })).toMatchObject({
    issue: 'conflict',
    assigned: ['Atlas'],
    skipped: ['Map'],
  });
});

test('a full edition still recognizes existing labels without creating an unusable definition', async () => {
  const assignments = Array.from({ length: 32 }, (_, i) => ({
    subjectId,
    labelId: crypto.randomUUID(),
    id: crypto.randomUUID(),
    revision: 1,
    label: { name: String(i) },
  }));
  const { client, sent } = recordingClient((request) => {
    const limit = Number(new URL(request.url).searchParams.get('limit'));
    return json(200, { assignments, next: limit > assignments.length ? null : 'more' });
  });
  expect(await transferBookLabels(client, { ...input, names: ['Map', '31'] })).toEqual({
    issue: 'capacity',
    assigned: [],
    existing: ['31'],
    skipped: ['Map'],
  });
  expect(sent).toHaveLength(1);
});
