import { expect, test } from 'bun:test';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient';
import { requestGameSaves, type SaveRequest, type SaveTransport } from '../src/settings/adapters/game-saves';

const target = { game: 'lake', origin: 'https://lake.example', name: 'The Lake', retired: true };
const reviewed = { generation: 2, revision: 7, writable: true, slots: [{ name: 'camp', bytes: 24 }] };
const clear = { op: 'clear', target, reviewed } as const;

function send(request: SaveRequest, transport: SaveTransport) {
  const ambient = createBrowserSettingsAmbient({ now: () => 1000 });
  return requestGameSaves(request, 'player-csrf', ambient, new AbortController().signal, transport);
}

test('Account inspects only the chosen game and deletes only the reviewed version with a fresh command key', async () => {
  const bodies: Record<string, unknown>[] = [];
  const transport: SaveTransport = async (path, init) => {
    expect(path).toBe('/api/game-saves');
    expect(init).toMatchObject({
      method: 'POST',
      mode: 'same-origin',
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'player-csrf' },
    });
    const body = JSON.parse(String(init.body));
    bodies.push(body);
    if (body.op === 'games') return Response.json({ games: [target] });
    if (body.op === 'list') return Response.json(reviewed);
    return Response.json({ generation: 2, revision: 8 });
  };
  expect(await send({ op: 'games' }, transport)).toEqual({ state: 'games', games: [target] });
  expect(await send({ op: 'list', target }, transport)).toEqual({ state: 'listed', listing: reviewed });
  expect(await send(clear, transport)).toEqual({ state: 'cleared' });
  expect(await send(clear, transport)).toEqual({ state: 'cleared' });
  const { game, origin } = target;
  const deletion = {
    op: 'clear',
    game,
    origin,
    generation: 2,
    revision: 7,
    key: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
  };
  expect(bodies).toEqual([{ op: 'games' }, { op: 'list', game, origin }, deletion, deletion]);
  expect(bodies[2]!.key).not.toBe(bodies[3]!.key);
});

test('the transport sends one operation and preserves refusals or retry deadlines for the review', async () => {
  for (const [status, state] of [
    [401, 'denied'],
    [403, 'denied'],
    [404, 'denied'],
    [409, 'conflict'],
    [422, 'conflict'],
    [429, 'failed'],
    [503, 'uncertain'],
  ]) {
    let calls = 0;
    const result = await send(clear, async () => {
      calls++;
      return Response.json(reviewed, { status: Number(status), headers: { 'Retry-After': '4' } });
    });
    expect(calls).toBe(1);
    expect(result).toEqual({ state, retryAt: 5000 });
  }
  for (const receipt of [null, {}, { generation: 3, revision: 8 }, { generation: 2, revision: 7 }]) {
    expect((await send(clear, async () => Response.json(receipt))).state).toBe('uncertain');
  }
});

test('fail closed on invalid registry, payload leakage and ambiguous or oversized slot lists', async () => {
  for (const games of [[{ ...target, origin: 'https://lake.example/play' }], [target, target], Array(65).fill(target)]) {
    expect((await send({ op: 'games' }, async () => Response.json({ games }))).state).toBe('failed');
  }
  const slot = reviewed.slots[0]!;
  for (const slots of [[{ ...slot, data: 'private' }], [slot, slot], Array(17).fill(slot), [{ ...slot, bytes: -1 }]]) {
    expect((await send({ op: 'list', target }, async () => Response.json({ ...reviewed, slots }))).state).toBe('failed');
  }
});

test('timeout releases a stalled clear into unknown outcome even if a receipt arrives later', async () => {
  const late = Promise.withResolvers<Response>();
  let expire!: () => void;
  const ambient = createBrowserSettingsAmbient({
    timer: {
      schedule(callback) {
        expire = callback;
        return { cancel() {} };
      },
    },
  });
  const pending = requestGameSaves(clear, 'player-csrf', ambient, new AbortController().signal, () => late.promise);
  expire();
  expect((await pending).state).toBe('uncertain');
  late.resolve(Response.json({ generation: 2, revision: 8 }));
  expect((await pending).state).toBe('uncertain');
});
