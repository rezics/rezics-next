import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Catalog } from '../src/catalog.ts';
import { Instances } from '../src/instances.ts';
import { applyStorage, storageReview } from '../src/open-source-release/storage.ts';
import { packGame } from '../src/open-source-release/pack.ts';
import { OpenSourceGames } from '../src/open-source-release/verified-artifact.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('native-game-zip-');
afterEach(directories.cleanup);

test('restart during extraction and again before publication recovers both verified files', async () => {
  const root = await directories.create();
  const content = join(root, 'content');
  await mkdir(content);
  await writeFile(join(content, 'play'), 'game');
  const archive = join(root, 'build.zip');
  const url = 'https://games.example.invalid/build.zip';
  const artifact = await packGame(content, archive, 'linux', 'x64', url, url + '.index');
  const install = { packageId: 'studio.light', releaseId: 'one', version: '1', artifact };
  const offer = {
    package: { id: install.packageId, kind: 'native-game' as const, publisher: 'Studio', title: 'Light', summary: '' },
    release: {
      id: install.releaseId,
      packageId: install.packageId,
      version: install.version,
      compatibility: { kind: 'native-game' as const },
      provenance: { repository: 'https://github.com/studio/light', commit: '1'.repeat(40), license: 'MIT' as const },
      artifacts: [artifact],
      requires: [] as [],
    },
    artifact,
  };
  let requests = 0;
  const fetcher = (async (input) => {
    requests++;
    return new Response(await readFile(archive + (String(input) === url ? '' : '.index')));
  }) as typeof fetch;
  const reopen = () => new Instances(join(root, 'profile')).gameDownloads;
  for (const archiveInStage of [false, true]) {
    const downloads = reopen();
    const stage = await downloads.createStage(install);
    await downloads.transfer(offer, fetcher, async (file) => {
      await rename(file + '.index', join(stage, 'verified-game.index'));
      if (archiveInStage) await rename(file, join(stage, 'verified-game'));
    });
    const paused = await reopen().list();
    expect(paused.items).toMatchObject([{ bytes: artifact.size, indexBytes: artifact.payload!.size }]);
    expect(requests).toBe(2);
  }
});

test.skipIf(process.platform !== 'linux' || !['x64', 'arm64'].includes(process.arch))(
  'a resized asset keeps later blocks reusable, repairs from a pinned ZIP and never replaces saves',
  async () => {
    const root = await directories.create();
    const raw = join(root, 'content');
    await mkdir(join(raw, 'data'), { recursive: true });
    await writeFile(join(raw, 'play'), '#!/bin/sh\nexit 0\n');
    await writeFile(join(raw, 'data', 'map'), Buffer.alloc(2 * 1024 ** 2, 9));
    const pkg = { id: 'studio.light', kind: 'native-game', publisher: 'Studio', title: 'Light', summary: '' };
    const files = new Map<string, Buffer>();
    const releases = new Map<string, unknown>();
    for (const name of ['dawn', 'evening']) {
      await writeFile(join(raw, 'data', 'color'), name + '!');
      const path = join(root, name + '.zip');
      const url = 'https://games.example.invalid/' + name + '.zip';
      const build = await packGame(raw, path, 'linux', process.arch as 'x64' | 'arm64', url, url + '.index');
      files.set(url, await readFile(path));
      files.set(url + '.index', await readFile(path + '.index'));
      releases.set(name, {
        id: name,
        packageId: pkg.id,
        version: '1.0',
        compatibility: { kind: 'native-game' },
        provenance: { repository: 'https://github.com/studio/light', commit: '1'.repeat(40), license: 'MIT' },
        artifacts: [build],
        requires: [],
      });
    }
    let wire = 0;
    let ranges = 0;
    let offline = false;
    let withdrawn = false;
    let damagedRangeBytes = 0;
    let fullDawnRequests = 0;
    let interruptRepair = true;
    const fetcher = (async (input, init) => {
      if (offline) throw new Error('Offline');
      const url = new URL(String(input));
      if (url.hostname === 'catalog.example.invalid') {
        if (withdrawn && url.pathname.endsWith('/evening')) return new Response(null, { status: 404 });
        return Response.json(releases.get(url.pathname.split('/').at(-1)!) ?? pkg);
      }
      const bytes = files.get(url.href)!;
      const range = /^bytes=(\d+)-(\d*)$/u.exec(new Headers(init?.headers).get('Range') ?? '');
      if (!range) {
        wire += bytes.length;
        if (url.pathname === '/dawn.zip') {
          // A bad first map block must not cause a second full download.
          fullDawnRequests++;
          const interrupted = Buffer.from(bytes);
          interrupted[512] = 1;
          return new Response(interrupted);
        }
        return new Response(bytes);
      }
      ranges++;
      if (url.pathname === '/dawn.zip' && interruptRepair) {
        interruptRepair = false;
        throw new Error('Network disconnected during block repair.');
      }
      const start = Number(range[1]);
      const end = range[2] ? Number(range[2]) : bytes.length - 1;
      const body = bytes.subarray(start, end + 1);
      if (url.pathname === '/dawn.zip') damagedRangeBytes += body.byteLength;
      wire += body.length;
      return new Response(body, {
        status: 206,
        headers: { 'Content-Range': 'bytes ' + start + '-' + end + '/' + bytes.length },
      });
    }) as typeof fetch;
    const store = new Instances(join(root, 'profile'));
    const games = new OpenSourceGames(new Catalog('https://catalog.example.invalid', fetcher), store, fetcher);
    async function install(releaseId: string) {
      const ref = { packageId: pkg.id, releaseId };
      const { revision } = await games.review(ref);
      return games.install({ ...ref, revision });
    }
    await expect(install('dawn')).rejects.toThrow('Resume to retry the missing blocks');
    expect((await store.gameDownloads.list()).items).toMatchObject([
      { releaseId: 'dawn', bytes: files.get('https://games.example.invalid/dawn.zip')!.length },
    ]);
    const dawn = await install('dawn');
    expect(fullDawnRequests).toBe(1);
    expect(damagedRangeBytes).toBe(1024 ** 2);
    // A player-edited installed file may not cross the release boundary, even on a clone-capable disk.
    const previousMap = join(store.gamePath(dawn.id), 'data', 'map');
    const customMap = Buffer.alloc(2 * 1024 ** 2, 42);
    await writeFile(previousMap, customMap);
    wire = 0;
    ranges = 0;
    const candidate = { packageId: pkg.id, releaseId: 'evening' };
    const approved = await games.review(candidate);
    await expect(
      games.install(
        { ...candidate, revision: approved.revision },
        {
          report: ({ phase }) => {
            if (phase === 'staging') withdrawn = true;
          },
        },
      ),
    ).rejects.toThrow('no longer published');
    expect((await store.list()).map((item) => item.id)).toEqual([dawn.id]);
    expect((await store.gameDownloads.list()).items).toMatchObject([
      { ...candidate, bytes: approved.artifact.size, indexBytes: approved.artifact.payload!.size },
    ]);
    const retainedWire = wire;
    withdrawn = false;
    const evening = await install('evening');
    expect(wire).toBe(retainedWire);
    expect(wire).toBeLessThan(4096);
    expect(ranges).toBeGreaterThan(0);
    expect(await readFile(join(store.gamePath(dawn.id), 'data', 'color'), 'utf8')).toBe('dawn!');
    const game = store.gamePath(evening.id);
    expect(await readFile(previousMap)).toEqual(customMap);
    expect(await readFile(join(game, 'data', 'map'))).toEqual(Buffer.alloc(2 * 1024 ** 2, 9));
    expect(await readFile(join(game, 'data', 'color'), 'utf8')).toBe('evening!');
    await mkdir(join(game, 'saves'));
    await writeFile(join(game, 'saves', 'slot'), 'checkpoint');
    await rm(join(game, 'data', 'color'));
    offline = true;
    await games.repair(await store.find(evening.id));
    await games.verify(await store.find(evening.id));
    expect(await readFile(join(game, 'data', 'color'), 'utf8')).toBe('evening!');
    expect(await readFile(join(game, 'saves', 'slot'), 'utf8')).toBe('checkpoint');
    const shared = join(root, 'removable');
    await mkdir(shared);
    const instance = await store.find(evening.id);
    if (instance.kind !== 'local') throw new Error('Missing local game.');
    const home = store.directory(evening.id);
    const plan = await storageReview(instance, home, 'export', shared);
    await applyStorage(instance, home, plan, async () => {
      throw new Error('Export must not move the original game.');
    });
    expect((await readdir(plan.destination!)).sort()).toEqual(['verified-game', 'verified-game.index']);
    const other = new Instances(join(root, 'other'));
    const guest = new OpenSourceGames(new Catalog('https://catalog.example.invalid', fetcher), other, fetcher);
    offline = false;
    wire = 0;
    const ref = { packageId: pkg.id, releaseId: 'evening' };
    const { revision } = await guest.review(ref);
    const copied = await guest.install({ ...ref, revision }, { gameSourceFolder: plan.destination });
    expect(wire).toBe(0);
    await rm(shared, { recursive: true });
    offline = true;
    await guest.verify(await other.find(copied.id));
    expect(await readFile(join(other.gamePath(copied.id), 'data', 'color'), 'utf8')).toBe('evening!');
  },
);
