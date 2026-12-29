import { fixtureAccess } from '../../scripts/device-access-fixture';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { CloudContext } from './cloud-context';
import { createCloud } from './activity-cloud';
import { TaskHub } from './task-hub';

const subjectId = randomUUID();
const account = randomUUID();
const entryId = randomUUID();
const game = { id: 'copy-a', kind: 'local', subjectId, name: 'secret local title' };
const run = {
  originId: randomUUID(),
  targetId: subjectId,
  startedAt: '2026-10-01T00:00:00.000Z',
  endedAt: '2026-10-01T00:00:31.900Z',
  durationSeconds: 31,
};

async function fixture() {
  const scratch = resolve(import.meta.dir, '../../.temp');
  await mkdir(scratch, { recursive: true });
  const dataDir = await mkdtemp(join(scratch, 'activity-'));
  const device = { accountId: account, controller: new AbortController(), linked: subjectId as string, revoked: false };
  const grants: string[][] = [];
  const tasks = new TaskHub(dataDir);
  const ctx = {
    tasks,
    dataDir,
    catalogUrl: 'https://catalog.example.invalid/v1/',
    currentAccount: () => ({ accountId: device.accountId, signal: device.controller.signal }),
    async authorize(scopes: string[]) {
      grants.push(scopes);
      if (device.revoked) throw new Error('secret authorization details');
      return {
        accountId: device.accountId,
        signal: device.controller.signal,
        ...fixtureAccess('https://catalog.example.invalid', 'private-token'),
      };
    },
    core: { listInstances: async () => [{ ...game, subjectId: device.linked }] },
  } as unknown as CloudContext;
  const requests: Request[] = [];
  const replies: Response[] = [];
  const open = () =>
    createCloud(ctx, (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(new Request(input, init));
      const reply = replies.shift();
      if (!reply) throw new Error('private network exception');
      return reply;
    }) as typeof fetch).handlers;
  return {
    dataDir,
    device,
    open,
    requests,
    replies,
    grants,
    async capture() {
      const directory = join(dataDir, 'footprints');
      await mkdir(directory);
      const malformed = { ...run, originId: randomUUID(), notes: 'private note' };
      for (const row of [run, malformed, { ...run, originId: randomUUID(), targetId: randomUUID() }])
        await writeFile(join(directory, row.originId + '.json'), JSON.stringify(row));
    },
    async [Symbol.asyncDispose]() {
      await tasks.close();
      await rm(dataDir, { recursive: true, force: true });
    },
  };
}

test('only a reviewed run leaves the profile and an interrupted upload retries the same identity after restart', async () => {
  await using f = await fixture();
  await f.capture();
  const api = f.open();
  const page = await api.reviewActivity(account, game.id, subjectId, 'runs');
  expect(page).toMatchObject({ kind: 'runs', runs: [run], skipped: 1 });
  const choice = { kind: 'upload' as const, originId: run.originId, notes: 'private note' };
  const items = await api.queueActivity(account, page.review, choice);
  await expect(api.queueActivity(account, page.review, choice)).rejects.toThrow('already');
  expect(items).toHaveLength(1);
  expect(f.grants).toEqual([]);
  expect(f.requests).toEqual([]);
  const key = items[0]!.key;
  expect((await api.resolveActivity(account, key, 'send'))[0]?.status).toBe('uncertain');
  const file = (await readdir(f.dataDir)).find((name) => name.startsWith('activity-'))!;
  const stored = await readFile(join(f.dataDir, file), 'utf8');
  expect(stored).not.toMatch(/private-token|secret local title|private note|private network/);
  f.device.controller.abort();
  f.device.controller = new AbortController();
  f.device.accountId = randomUUID();
  const next = f.open();
  expect(await next.pendingActivity(f.device.accountId)).toEqual([]);
  await expect(next.resolveActivity(account, key, 'send')).rejects.toThrow();
  await expect(next.queueActivity(f.device.accountId, page.review, choice)).rejects.toThrow();
  expect(f.requests).toHaveLength(1);
  f.device.accountId = account;
  f.replies.push(
    Response.json({ id: entryId, revision: 1 }, { status: 201 }),
    Response.json({ record: { ...run, id: entryId, measurement: 'process_elapsed' } }),
  );
  expect(await next.resolveActivity(account, key, 'send')).toEqual([]);
  expect(f.requests).toHaveLength(3);
  for (const request of f.requests.slice(0, 2)) {
    expect(request.url).toBe('https://catalog.example.invalid/v1/footprints');
    expect(request.method).toBe('POST');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify('launcher-run-' + run.originId));
    expect(request.headers.get('authorization')).toBe('DPoP private-token');
    expect(request.redirect).toBe('error');
    expect(await request.json()).toEqual(run);
  }
  expect(f.requests[2]?.method).toBe('GET');
  expect(f.requests[2]?.url).toEndWith('/footprints/' + entryId);
});

test('a corrected Footprint stays online, a revoked grant cannot send and discard remains local', async () => {
  await using f = await fixture();
  await f.capture();
  const api = f.open();
  const page = await api.reviewActivity(account, game.id, subjectId, 'runs');
  const [item] = await api.queueActivity(account, page.review, { kind: 'upload', originId: run.originId });
  f.device.revoked = true;
  expect(await api.resolveActivity(account, item!.key, 'send')).toMatchObject([{ status: 'denied' }]);
  expect(f.requests).toHaveLength(0);
  f.device.revoked = false;
  f.replies.push(
    Response.json({ id: entryId, revision: 2 }, { status: 201 }),
    Response.json({ record: { ...run, id: entryId, measurement: 'process_elapsed', durationSeconds: 12 } }),
  );
  expect(await api.resolveActivity(account, item!.key, 'send')).toMatchObject([{ status: 'conflict' }]);
  await expect(api.resolveActivity(account, item!.key, 'send')).rejects.toThrow();
  expect(await api.resolveActivity(account, item!.key, 'discard')).toEqual([]);
  expect(f.requests.map((req) => req.method)).toEqual(['POST', 'GET']);
});

test('Library, progress and rating use separate reviews, scopes, native versions and conflict resolutions', async () => {
  await using f = await fixture();
  const api = f.open();
  const sessionId = randomUUID();
  const session = {
    id: sessionId,
    subjectId,
    versionSubjectId: null,
    state: 'active',
    mode: 'scalar_amount',
    unit: 'percent',
    amount: '20',
    total: null,
    revision: 3,
    startedAt: run.startedAt,
  };
  f.replies.push(
    Response.json({ libraryEntry: { subjectId, revision: 4, state: 'planned', incarnationId: entryId } }),
    Response.json({ progressSessions: [session], next: null }),
    Response.json({ units: 0, revision: 8 }),
  );
  const library = await api.reviewActivity(account, game.id, subjectId, 'library');
  await expect(api.queueActivity(account, library.review, { kind: 'rating', units: 12 })).rejects.toThrow();
  const [entry] = await api.queueActivity(account, library.review, { kind: 'library', state: 'in_progress' });
  const progress = await api.reviewActivity(account, game.id, subjectId, 'progress');
  await expect(
    api.queueActivity(account, progress.review, { kind: 'record', sessionId, amount: '120' }),
  ).rejects.toThrow();
  const [, update] = await api.queueActivity(account, progress.review, { kind: 'record', sessionId, amount: '30' });
  const rating = await api.reviewActivity(account, game.id, subjectId, 'rating');
  const [, , vote] = await api.queueActivity(account, rating.review, { kind: 'rating', units: 13 });
  expect(f.requests.every((request) => request.method === 'GET')).toBe(true);
  f.replies.push(
    Response.json({ code: 'conflict' }, { status: 409 }),
    Response.json({ progressSession: { ...session, amount: '30', revision: 4 } }),
    Response.json({ units: 13, revision: 9 }),
  );
  expect((await api.resolveActivity(account, entry!.key, 'send'))[0]?.status).toBe('conflict');
  await api.resolveActivity(account, update!.key, 'send');
  expect(await api.resolveActivity(account, vote!.key, 'send')).toMatchObject([
    { status: 'conflict', key: entry!.key },
  ]);
  expect(await f.requests[3]!.json()).toEqual({ revision: 4, incarnationId: entryId, state: 'in_progress' });
  expect(f.requests[4]?.url).toEndWith('/progressSessions/' + sessionId + ':record');
  expect(await f.requests[4]!.json()).toEqual({ revision: 3, amount: '30' });
  expect(await f.requests[5]!.json()).toEqual({ units: 13 });
  expect(JSON.parse(f.requests[5]!.headers.get('x-rating-observation')!)).toMatchObject({
    subjectId,
    ownVoteRevision: 8,
  });
  expect(f.grants.slice(3)).toEqual([
    ['subject:read', 'library_entry:update'],
    ['subject:read', 'progress_session:update'],
    ['subject:read', 'rating:vote'],
  ]);
});

test('a new link or expired review cannot redirect a queued operation to a replacement Subject', async () => {
  await using f = await fixture();
  const api = f.open();
  f.replies.push(
    Response.json({
      entries: [{ id: entryId, targetId: subjectId, measurement: 'reported', day: '2026-12-01', revision: 2 }],
      next: null,
    }),
  );
  const history = await api.reviewActivity(account, game.id, subjectId, 'history');
  const choice = { kind: 'retire' as const, id: entryId };
  const [removal] = await api.queueActivity(account, history.review, choice);
  f.device.controller.abort();
  f.device.controller = new AbortController();
  await expect(api.queueActivity(account, history.review, choice)).rejects.toThrow('expired');
  f.device.linked = randomUUID();
  expect(await api.resolveActivity(account, removal!.key, 'send')).toMatchObject([{ status: 'conflict' }]);
  expect(f.requests).toHaveLength(1);
});
