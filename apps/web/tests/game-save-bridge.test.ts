import { expect, test } from 'bun:test';
import type { GameSaveRecord } from '@rezics/client';
import * as v from 'valibot';
import { gameSaveKey, registeredGames } from '../src/game-saves/registration';
import { gameCommand, performGameCommand, resolveGame } from '../src/game-saves/operations';
import { connectPopup } from '../public/sdk/save-connection.js';

const website = 'https://rezics.com';
const target = { game: 'lantern', origin: 'https://lantern.example' };
const registration = { ...target, name: 'Lantern' };
const key = 'a04c93c0-ae21-4852-bf53-f4f72f91fe97';
const record: GameSaveRecord = {
  generation: 4,
  revision: 6,
  writable: true,
  value: {
    slots: [
      { name: 'start', data: '' },
      { name: 'night', data: 'AQI=' },
    ],
  },
};

test('a dedicated origin and game, independent of display name, identify the private record', async () => {
  const games = registeredGames(JSON.stringify([registration]), website);
  expect(games).toEqual([{ ...registration, retired: false }]);
  expect(registeredGames(undefined, website)).toEqual([]);
  const id = await gameSaveKey(games[0]!);
  expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  const renamed = { ...registration, name: 'Chapter 2' };
  expect(await gameSaveKey(renamed)).toBe(id);
  expect(await gameSaveKey({ ...target, origin: 'https://next.example' })).not.toBe(id);
  expect(await gameSaveKey({ ...target, game: 'other' })).not.toBe(id);
  for (const origin of [
    'http://other.example',
    'https://lantern.example/one',
    'https://user@lantern.example',
    'https://lantern.example#game',
    'https://itch.zone',
    'https://localhost',
    'https://127.0.0.1',
    website,
  ]) {
    expect(() => registeredGames(JSON.stringify([{ ...registration, origin }]), website)).toThrow();
  }
  for (const item of [
    { ...registration, game: 'second' },
    { ...registration, origin: 'https://other.example' },
  ])
    expect(() => registeredGames(JSON.stringify([registration, item]), website)).toThrow();
});

test('retirement keeps personal inspection and erasure while ending game connections', () => {
  const games = [{ ...registration, retired: true }];
  expect(resolveGame(games, { ...target, op: 'list' })).toBe(games[0]);
  expect(resolveGame(games, { ...target, op: 'clear', generation: 4, revision: 6, key })).toBe(games[0]);
  expect(resolveGame(games, { ...target, op: 'list', generation: 4 })).toBeUndefined();
  expect(resolveGame(games, { ...target, op: 'read', generation: 4, name: 'night' })).toBeUndefined();
  expect(resolveGame(games, { ...target, op: 'list', origin: 'https://other.example' })).toBeUndefined();
  expect(v.safeParse(gameCommand, { op: 'games', accountId: 'other' }).success).toBe(false);
  expect(v.safeParse(gameCommand, { op: 'list', ...target, url: 'https://other.example' }).success).toBe(false);
});

test('slot reads disclose the selected data only, and every mutation uses the reviewed counters', async () => {
  const changes: unknown[] = [];
  const save = async (change: unknown) => {
    changes.push(change);
    return { generation: 4, revision: 7 };
  };
  const read = (name: string) => performGameCommand({ op: 'read', name, ...target, generation: 4 }, record, save);
  expect(await read('night')).toEqual({ generation: 4, revision: 6, data: 'AQI=' });
  expect(await read('start')).toMatchObject({ data: '' });
  expect(await read('missing')).toMatchObject({ data: null });
  expect(await performGameCommand({ op: 'list', ...target }, record, save)).toEqual({
    generation: 4,
    revision: 6,
    writable: true,
    slots: [
      { name: 'start', bytes: 0 },
      { name: 'night', bytes: 2 },
    ],
  });
  const change = { ...target, generation: 4, revision: 6, key };
  const write = { ...change, op: 'write' as const, name: 'night', data: 'Aw==' };
  await expect(performGameCommand({ ...write, revision: 5 }, record, save)).rejects.toMatchObject({ status: 409 });
  await expect(performGameCommand({ ...write, generation: 3 }, record, save)).rejects.toMatchObject({ status: 403 });
  await expect(performGameCommand(write, { ...record, writable: false }, save)).rejects.toMatchObject({ status: 403 });
  await expect(performGameCommand({ ...write, data: 'AB==' }, record, save)).rejects.toMatchObject({ status: 400 });
  await expect(
    performGameCommand({ ...write, name: 'full', data: 'AAAA'.repeat(32768) }, record, save),
  ).rejects.toMatchObject({ status: 413 });
  expect(changes).toHaveLength(0);
  await performGameCommand(write, record, save);
  await performGameCommand({ ...change, op: 'remove', name: 'night' }, record, save);
  await performGameCommand({ ...change, op: 'clear' }, record, save);
  expect(changes).toEqual([
    {
      generation: 4,
      expectedRevision: 6,
      key,
      value: {
        slots: [
          { name: 'start', data: '' },
          { name: 'night', data: 'Aw==' },
        ],
      },
    },
    { generation: 4, expectedRevision: 6, key, value: { slots: [{ name: 'start', data: '' }] } },
    { generation: 4, expectedRevision: 6, key, value: null },
  ]);
});

function popup() {
  const replies: unknown[] = [];
  const notices: unknown[] = [];
  const calls: { path: string; init: RequestInit }[] = [];
  const handlers = new Map<string, (event: unknown) => Promise<void> | void>();
  const timers = new Map<number, () => void>();
  type Control = {
    hidden?: boolean;
    disabled?: boolean;
    textContent?: string;
    onclick?: (event: unknown) => Promise<void>;
    focus: () => void;
  };
  const controls = new Map<string, Control>();
  const control = (id: string) => {
    if (!controls.has(id)) controls.set(id, { focus() {} });
    return controls.get(id)!;
  };
  const opener = {
    closed: false,
    postMessage: (message: unknown, origin: string) => notices.push({ message, origin }),
  };
  Object.assign(opener, { top: opener });
  const port = Object.assign(new EventTarget(), {
    onmessage: undefined as undefined | ((event: unknown) => Promise<void>),
    postMessage: (message: unknown) => replies.push(message),
    close() {},
  });
  let status = 200;
  let settle: (() => void) | undefined;
  const host = {
    opener,
    navigator: { userActivation: { isActive: true } },
    document: { hasFocus: () => true, visibilityState: 'visible' },
    addEventListener: (name: string, listener: (event: unknown) => void) => handlers.set(name, listener),
    removeEventListener: (name: string) => handlers.delete(name),
    setTimeout: (fn: () => void, ms: number) => {
      timers.set(ms, fn);
      return ms;
    },
    clearTimeout: (ms: number) => timers.delete(ms),
    setInterval: () => 1,
    clearInterval() {},
    async fetch(path: string, init: RequestInit) {
      calls.push({ path, init });
      if (status !== 200) return new Response(null, { status });
      if (!init.body) return Response.json({ accountId: 'owner', csrf: 'private', generation: 4, writable: true });
      const op = JSON.parse(String(init.body)).op;
      if (op === 'read')
        await new Promise<void>((resolve) => {
          settle = resolve;
        });
      return Response.json({
        generation: 4,
        revision: 6,
        writable: true,
        slots: [{ name: 'night', bytes: 2 }],
        data: 'AQI=',
      });
    },
  };
  Object.assign(host, { top: host });
  connectPopup(host, { dataset: target, querySelector: (id: string) => control(id.slice(1)) });
  return {
    calls,
    replies,
    notices,
    control,
    hello: (origin = target.origin, source: unknown = opener) =>
      handlers.get('message')?.({
        origin,
        source,
        ports: [port],
        data: { type: 'rezics.game-saves.connect', version: 1, access: 'write' },
      }),
    approve: (access: string, trusted = true) => control('allow-' + access).onclick?.({ isTrusted: trusted }),
    send: (data: unknown) => port.onmessage?.({ data, ports: [] }),
    enable: () => timers.get(600)?.(),
    exit: () => handlers.get('pagehide')?.({}),
    settle: () => settle?.(),
    status: (code: number) => {
      status = code;
    },
  };
}

test('the exact opener sees no session state, chooses no privilege and cannot send a Settings command', async () => {
  const page = popup();
  expect(page.notices).toEqual([{ message: { type: 'rezics.game-saves.ready', version: 1 }, origin: target.origin }]);
  await page.hello('https://other.example');
  await page.hello(target.origin, {});
  expect(page.calls).toHaveLength(0);
  await page.hello();
  await page.approve('write');
  page.enable();
  await page.approve('write', false);
  expect(page.replies).toHaveLength(0);
  expect(page.calls).toHaveLength(1);
  await page.approve('read');
  await page.send({ id: 1, op: 'write', name: 'night', data: 'Ag==', revision: 6 });
  await page.send({ id: 2, op: 'clear' });
  await page.send({ id: 3, op: 'list', game: 'other' });
  await page.send({ id: 4, op: 'list' });
  expect(page.calls).toHaveLength(3);
  const { path, init } = page.calls[2]!;
  expect(path).toBe('/api/game-saves');
  expect(init).toMatchObject({
    mode: 'same-origin',
    referrerPolicy: 'strict-origin',
    credentials: 'same-origin',
    redirect: 'error',
    headers: { 'x-csrf-token': 'private' },
  });
  expect(JSON.parse(String(init.body))).toEqual({ ...target, generation: 4, op: 'list' });
  expect(page.replies).toEqual([
    { type: 'connected', access: 'read' },
    { id: 1, ok: false, error: 'invalid' },
    { id: 2, ok: false, error: 'invalid' },
    { id: 3, ok: false, error: 'invalid' },
    { id: 4, ok: true, revision: 6, slots: [{ name: 'night', bytes: 2 }] },
  ]);
  const pending = page.send({ id: 5, op: 'read', name: 'night' });
  page.exit();
  page.settle();
  await pending;
  expect(page.replies.slice(5)).toEqual([{ type: 'closed', reason: 'disconnected' }]);
  expect(init.signal?.aborted).toBe(true);
});

test('a rejected stale command gets no blind retry and loss of the live grant ends the session', async () => {
  const page = popup();
  await page.hello();
  page.enable();
  await page.approve('write');
  page.status(409);
  await page.send({ id: 1, op: 'remove', name: 'night', revision: 5 });
  page.status(403);
  await page.send({ id: 2, op: 'list' });
  await page.send({ id: 3, op: 'list' });
  expect(page.calls).toHaveLength(4);
  expect(page.replies).toEqual([
    { type: 'connected', access: 'write' },
    { id: 1, ok: false, error: 'conflict' },
    { type: 'closed', reason: 'denied' },
  ]);
});
