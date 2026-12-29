import { afterEach, expect, test } from 'bun:test';
import { normalizeServerAddress, type Session } from '@rezics/launcher-contract';
import { createGameServers } from '../src/plugins/game-servers.ts';
import { serverCatalogue } from '../src/plugins/server-catalogue.ts';
import { publicServerIp, readStatusReply } from '../src/plugins/minecraft-status.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('game-servers-');
afterEach(directories.cleanup);
const endpoint = 'https://catalogue.example/v1/';
const gameId = '018943aa-abcd-4abc-9abc-0123456789ab';
const server = { name: 'Valley', address: 'PLAY.example:25565', gameId };

test('saved edits use the reviewed revision, while only an opted-in successful launch updates Recent', async () => {
  const root = await directories.create();
  const starts: string[] = [];
  const open = () =>
    createGameServers(root, {
      endpoint,
      website: new URL('https://www.example'),
      sources: async () => [],
      open: async () => {},
      async start(instanceId, address): Promise<Session> {
        starts.push(address);
        if (instanceId === 'offline') throw new Error('Choose a Microsoft player.');
        return {
          instanceId,
          startedAt: starts.length,
          sessionId: 'session',
          title: 'Valley',
          destinations: [],
          pid: 17,
        };
      },
    });
  const browser = open();
  const { revision } = await browser.read();
  const before = await browser.change({ action: 'save', revision, server });
  const id = before.saved[0]!.id;
  await expect(
    browser.change({ action: 'save', revision: before.revision, server: { ...server, address: 'play.example:25565' } }),
  ).rejects.toThrow('already saved');
  const join = { instanceId: 'river', server, remember: true };
  await expect(browser.join({ ...join, instanceId: 'offline' })).rejects.toThrow('Microsoft');
  await browser.join({ ...join, remember: false });
  expect(await open().read()).toEqual(before);
  await browser.join(join);
  await browser.join(join);
  await expect(browser.change({ action: 'remove', revision: before.revision, id })).rejects.toThrow('Refresh');
  const updated = await open().read();
  expect(updated.recent).toEqual([{ at: 4, instanceId: 'river', server: updated.saved[0]!.server }]);
  const after = await browser.change({ action: 'clear-recent', revision: updated.revision });
  expect(after.recent).toEqual([]);
  expect(after.saved).toEqual(before.saved);
  expect(starts).toEqual(Array(4).fill('play.example:25565'));
});

test('a sparse server page preserves its cursor and game filter without guessing withheld or ambiguous addresses', async () => {
  const requests: unknown[] = [];
  const code = (value: string) => ({ kind: 'code', value });
  const hit = (suffix: string, addresses: unknown[]) => ({
    id: '018943aa-abcd-4abc-9abc-0123456789a' + suffix,
    type: 'schema:GameServer',
    labels: { en: 'Valley' },
    facts: { 'schema:game': [{ kind: 'item', id: gameId, labels: { en: 'Game' } }], 'rezics:serverAddress': addresses },
  });
  const fetcher = (async (_input: string | URL, init?: RequestInit) => {
    expect(init?.credentials).toBe('omit');
    requests.push(JSON.parse(String(init?.body)));
    return Response.json(
      requests.length === 1
        ? { subjects: [], next: 'later' }
        : {
            subjects: [
              hit('1', []),
              hit('2', [code('one.example'), code('two.example')]),
              hit('3', [code('https://invalid.example')]),
              hit('4', [code(server.address)]),
            ],
            next: null,
          },
    );
  }) as typeof fetch;
  const search = serverCatalogue(endpoint, 'en', fetcher);
  const first = await search({ gameId });
  expect(first).toEqual({ items: [], next: 'later' });
  const page = await search({ gameId, cursor: first.next! });
  expect(requests[1]).toMatchObject({
    cursor: 'later',
    filter: {
      and: [{ type: { in: ['schema:GameServer'] } }, { statement: { property: 'schema:game', in: [gameId] } }],
    },
  });
  expect(page.items.map((item) => item.server?.address)).toEqual([
    undefined,
    undefined,
    undefined,
    'play.example:25565',
  ]);
  expect(page.items[0]?.listing).toEqual({ gameId, game: 'Game' });
});

test('one Java status reply requires its own pong and drops player samples and descriptive text', () => {
  const body = Buffer.from(
    JSON.stringify({
      version: { name: '1.21' },
      players: { online: 2, max: 8, sample: [{ name: 'private' }] },
      description: 'private',
    }),
  );
  const pong = Buffer.from([9, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const reply = Buffer.concat([Buffer.from([body.length + 2, 0, body.length]), body, pong]);
  expect(readStatusReply(reply.subarray(0, -1), pong, 20)).toBeUndefined();
  const status = readStatusReply(reply, pong, 20.6);
  expect(status).toEqual({ checkedAt: expect.any(Number), latencyMs: 21, version: '1.21', online: 2, maximum: 8 });
  expect(() => readStatusReply(reply, Buffer.alloc(pong.length), 2)).toThrow();
  expect(() => readStatusReply(Buffer.from([255, 255, 127]), pong, 0)).toThrow();
});

test('manual LAN entries remain valid without permitting live checks against local or reserved destinations', () => {
  expect(normalizeServerAddress('[::1]:25565')).toBe('[::1]:25565');
  for (const address of [
    '127.1',
    '127.0.0.1:0',
    'server:65536',
    'user@host',
    'api.example/invite',
    '--server',
    '127.0.0.1\n',
  ])
    expect(() => normalizeServerAddress(address)).toThrow();
  for (const ip of ['127.0.0.1', '192.168.1.8', '169.254.0.2', '::ffff:127.0.0.1', '2001:db8::1', 'fe80::1'])
    expect(publicServerIp(ip)).toBe(false);
});
