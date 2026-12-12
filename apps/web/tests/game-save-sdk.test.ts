import { afterEach, expect, test } from 'bun:test';
import { connectGameSaves, GameSaveError } from '../public/sdk/game-saves.js';

const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'window', original);
  else Reflect.deleteProperty(globalThis, 'window');
});

const rezics = 'https://rezics.com';
const ready = { type: 'rezics.game-saves.ready', version: 1 };

function game() {
  const opened: string[] = [];
  const transfers: unknown[] = [];
  const requests: unknown[] = [];
  const timers = new Set<() => void>();
  const schedule = (fn: () => void) => {
    const timer = () => fn();
    timers.add(timer);
    return timer;
  };
  const port = Object.assign(new EventTarget(), {
    onmessage: undefined as ((event: { data: unknown }) => void) | undefined,
    postMessage: (message: unknown) => requests.push(message),
    closed: false,
    close() {
      this.closed = true;
    },
  });
  const peer = { postMessage: (data: unknown) => port.onmessage?.({ data }) };
  const popup = {
    closed: false,
    close() {
      this.closed = true;
    },
    postMessage(message: unknown, target: string, ports: unknown[]) {
      transfers.push({ message, target, ports });
    },
  };
  const page = Object.assign(new EventTarget(), {
    origin: 'https://night.example',
    location: new URL('https://night.example/start'),
    navigator: { userActivation: { isActive: true } },
    MessageChannel: class {
      port1 = port;
      port2 = peer;
    },
    open(url: string) {
      opened.push(url);
      return popup;
    },
    setTimeout: schedule,
    clearTimeout: (fn: () => void) => timers.delete(fn),
    setInterval: schedule,
    clearInterval: (fn: () => void) => timers.delete(fn),
  });
  Object.defineProperty(page, 'top', { configurable: true, value: page });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: page });

  function announce(origin = rezics, source: object = popup, data: unknown = ready) {
    page.dispatchEvent(Object.assign(new Event('message'), { origin, source, data }));
  }
  function connect(access = 'write') {
    const promise = connectGameSaves('night-train', 'write');
    announce();
    peer.postMessage({ type: 'connected', access });
    return promise;
  }
  return { page, popup, port, peer, transfers, requests, opened, timers, announce, connect };
}

test('only the requested popup on the exact REZICS origin receives a single port', async () => {
  const { announce, transfers, opened, peer, requests } = game();
  const approval = connectGameSaves('night-train');
  expect(opened).toEqual(['https://rezics.com/game-saves/connect?game=night-train']);
  announce('https://rezics.com.example');
  announce(rezics, {});
  announce(rezics, undefined, { ...ready, version: 2 });
  expect(transfers).toHaveLength(0);
  announce();
  announce();
  expect(transfers).toEqual([
    { message: { type: 'rezics.game-saves.connect', version: 1, access: 'read' }, target: rezics, ports: [peer] },
  ]);
  peer.postMessage({ type: 'connected', access: 'write' });
  await expect(approval).rejects.toMatchObject({ code: 'unavailable' });
  expect(requests).toEqual([{ op: 'disconnect', id: 1 }]);
});

test('invalid game, insecure or framed pages and lost activation never open an approval', async () => {
  const { page, opened } = game();
  await expect(connectGameSaves('night&game=other')).rejects.toMatchObject({ code: 'invalid' });
  page.navigator.userActivation.isActive = false;
  await expect(connectGameSaves('night')).rejects.toBeInstanceOf(GameSaveError);
  page.navigator.userActivation.isActive = true;
  page.location.protocol = 'http:';
  page.origin = page.location.origin;
  await expect(connectGameSaves('night')).rejects.toMatchObject({ code: 'unavailable' });
  page.location.protocol = 'https:';
  page.origin = page.location.origin;
  Object.defineProperty(page, 'top', { value: {} });
  await expect(connectGameSaves('night')).rejects.toMatchObject({ code: 'unavailable' });
  expect(opened).toHaveLength(0);
});

test('a downgraded grant can distinguish absent and empty slots but cannot change them', async () => {
  const { connect, peer, requests } = game();
  const saves = await connect('read');
  expect(saves.access).toBe('read');
  await expect(saves.write('slot', new Uint8Array(), 0)).rejects.toMatchObject({ code: 'denied' });
  await expect(saves.remove('slot', 0)).rejects.toMatchObject({ code: 'denied' });
  const empty = saves.read('empty');
  const missing = saves.read('missing');
  expect(requests).toEqual([
    { id: 1, op: 'read', name: 'empty' },
    { id: 2, op: 'read', name: 'missing' },
  ]);
  peer.postMessage({ id: 2, ok: true, data: null, revision: 4 });
  peer.postMessage({ id: 1, ok: true, data: '', revision: 4 });
  expect(await missing).toEqual({ data: null, revision: 4 });
  expect(await empty).toEqual({ data: new Uint8Array(), revision: 4 });
  saves.disconnect();
});

test('a stale write preserves the local bytes and the latest cloud state for explicit review', async () => {
  const { connect, peer, requests } = game();
  const saves = await connect();
  const list = saves.list();
  peer.postMessage({ id: 1, ok: true, slots: [{ name: 'A', bytes: 1 }], revision: 5 });
  const { slots, revision } = await list;
  expect(slots).toEqual([{ name: 'A', bytes: 1 }]);
  const bytes = Uint8Array.of(0, 255);
  const write = saves.write('A', bytes, revision);
  peer.postMessage({ id: 2, ok: false, error: 'conflict' });
  await expect(write).rejects.toMatchObject({ code: 'conflict' });
  expect(bytes).toEqual(Uint8Array.of(0, 255));
  expect(requests).toEqual([
    { id: 1, op: 'list' },
    { id: 2, op: 'write', name: 'A', data: 'AP8=', revision: 5 },
  ]);
  const latest = saves.read('A');
  peer.postMessage({ id: 3, ok: true, data: '/w==', revision: 6 });
  expect(await latest).toEqual({ data: Uint8Array.of(255), revision: 6 });
  const copy = saves.write('B', bytes, 6);
  peer.postMessage({ id: 4, ok: true, revision: 7 });
  const remove = saves.remove('B', (await copy).revision);
  expect(requests.at(-1)).toEqual({ id: 5, op: 'remove', name: 'B', revision: 7 });
  peer.postMessage({ id: 5, ok: true, revision: 8 });
  expect(await remove).toEqual({ revision: 8 });
  saves.disconnect();
});

test('invalid requests stay local and server quota errors never trigger retries', async () => {
  const { connect, peer, requests } = game();
  const saves = await connect();
  await expect(saves.read('../A')).rejects.toMatchObject({ code: 'invalid' });
  await expect(saves.remove('A', -1)).rejects.toMatchObject({ code: 'invalid' });
  await expect(saves.write('A', new Uint8Array(96 * 1024 + 1), 0)).rejects.toMatchObject({ code: 'quota' });
  expect(requests).toHaveLength(0);
  const write = saves.write('A', new Uint8Array(), 7);
  peer.postMessage({ id: 1, ok: false, error: 'quota' });
  await expect(write).rejects.toMatchObject({ code: 'quota' });
  expect(requests).toEqual([{ id: 1, op: 'write', name: 'A', data: '', revision: 7 }]);
  saves.disconnect();
});

test('blocked popup leaves no timers or pending approval', async () => {
  const { page, timers } = game();
  Object.defineProperty(page, 'open', { value: () => null });
  await expect(connectGameSaves('night')).rejects.toMatchObject({ code: 'unavailable' });
  expect(timers.size).toBe(0);
});

test('approval timeout retires the listener before a late ready message', async () => {
  const { announce, transfers, timers, popup } = game();
  const approval = connectGameSaves('night');
  timers.forEach((fn) => fn());
  await expect(approval).rejects.toMatchObject({ code: 'unavailable' });
  expect(popup.closed).toBe(true);
  announce();
  expect(transfers).toHaveLength(0);
  expect(timers.size).toBe(0);
});

test('denial releases approval and never opens another popup', async () => {
  const { announce, timers, opened, peer } = game();
  const approval = connectGameSaves('night');
  announce();
  peer.postMessage({ type: 'closed', reason: 'denied' });
  await expect(approval).rejects.toMatchObject({ code: 'denied' });
  expect(timers.size).toBe(0);
  expect(opened).toHaveLength(1);
});

for (const cause of ['disconnect', 'popup', 'pagehide', 'timeout', 'revoked', 'bad base64', 'wrong id', 'bad slots']) {
  test(`${cause} ends access and settles pending calls`, async () => {
    const { connect, timers, page, popup, port, peer, requests, opened } = game();
    const saves = await connect();
    const read = saves.read('A');
    const list = saves.list();
    if (cause === 'disconnect') saves.disconnect();
    if (cause === 'pagehide') page.dispatchEvent(new Event('pagehide'));
    if (cause === 'popup') popup.close();
    if (cause === 'popup' || cause === 'timeout') timers.forEach((fn) => fn());
    if (cause === 'revoked') peer.postMessage({ type: 'closed', reason: 'denied' });
    if (cause === 'bad base64') peer.postMessage({ id: 1, ok: true, revision: 1, data: '/x==' });
    if (cause === 'wrong id') peer.postMessage({ id: 3, ok: true, revision: 1, data: null });
    if (cause === 'bad slots') {
      peer.postMessage({ id: 2, ok: true, revision: 1, slots: [{ name: 'A', bytes: 96 * 1024 + 1 }] });
    }
    const code = ['disconnect', 'popup', 'pagehide'].includes(cause)
      ? 'disconnected'
      : cause === 'revoked'
        ? 'denied'
        : 'unavailable';
    await expect(read).rejects.toMatchObject({ code });
    await expect(list).rejects.toMatchObject({ code });
    expect(await saves.closed).toBe(code);
    await expect(saves.list()).rejects.toMatchObject({ code: 'disconnected' });
    saves.disconnect();
    expect(requests.slice(2)).toEqual([{ id: 3, op: 'disconnect' }]);
    expect(timers.size).toBe(0);
    expect(port.closed && popup.closed).toBe(true);
    expect(opened).toHaveLength(1);
  });
}
