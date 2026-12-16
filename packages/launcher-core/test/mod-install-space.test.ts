import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { InstalledStore } from '../src/installed.ts';
import { ModrinthRequests } from '../src/modrinth-requests.ts';
import { Packages } from '../src/packages.ts';
import { fabricModJar } from './fixtures/mod-jar.ts';

test('reviews and rechecks the target volume before fetching a single new mod', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rezics-mod-install-space-'));
  try {
    const ledger = join(directory, 'installed-mods');
    const mods = join(directory, 'game', 'mods');
    await Promise.all([mkdir(ledger), mkdir(mods, { recursive: true })]);
    const playerFile = join(mods, 'player-owned.txt');
    await writeFile(playerFile, 'keep');
    const paths: string[] = [];
    let targetBlocks = 100n;
    const store = new InstalledStore(ledger, mods, async (path) => {
      paths.push(path);
      return { bsize: 4096n, bavail: path === mods ? targetBlocks : 100n };
    });
    const artifact = fabricModJar('fixture-mod', '1.0.0');
    const packageId = 'fixture.mod';
    const releaseId = 'one';
    const mod = { id: packageId, kind: 'minecraft-mod', title: 'Fixture Mod', publisher: 'Fixture', summary: '' };
    const release = {
      id: releaseId,
      packageId,
      version: '1.0.0',
      compatibility: { kind: 'minecraft-mod', loader: 'fabric', gameVersion: '1.21.1' },
      requires: [],
      artifact: {
        url: 'https://artifact.example.invalid/one.jar',
        mirrors: ['https://github.com/example/mirror/releases/download/v1/one.jar'],
        size: artifact.length,
        sha256: createHash('sha256').update(artifact).digest('hex'),
      },
    };
    let downloads = 0;
    const fetcher = (async (input) => {
      const url = new URL(String(input));
      if (url.href === release.artifact.url) {
        downloads++;
        return new Response(new Uint8Array(artifact.length));
      }
      if (url.href === release.artifact.mirrors[0]) {
        downloads++;
        return new Response(new Uint8Array(artifact));
      }
      const path = `/v1/launcher/packages/${packageId}`;
      if (url.pathname === path) return Response.json(mod);
      if (url.pathname === `${path}/releases/${releaseId}`) return Response.json(release);
      throw new Error(`Unexpected fixture request to ${url.href}.`);
    }) as typeof fetch;
    const packages = new Packages(
      'https://catalog.example.invalid',
      '0.1.0',
      fetcher,
      new ModrinthRequests(fetcher, '0.1.0'),
    );
    const ref = { packageId, releaseId };
    const target = { instanceId: 'game-space', loader: 'fabric', version: '1.21.1' } as const;
    expect(artifact.length).toBeLessThan(4096);
    const review = await packages.previewCatalog(store, ref, target);
    expect(review.space).toEqual({
      status: 'ready',
      requiredBytes: '12288',
      availableBytes: '409600',
    });
    expect(new Set(paths)).toEqual(new Set([ledger, mods]));

    targetBlocks = 2n;
    paths.length = 0;
    await expect(packages.installCatalog(store, ref, target, review)).rejects.toThrow('Not enough space');
    expect(new Set(paths)).toEqual(new Set([join(ledger, 'install-staging'), mods]));
    expect(downloads).toBe(0);
    expect(await store.list()).toEqual([]);
    expect(await readdir(mods)).toEqual(['player-owned.txt']);
    expect(await readdir(ledger)).toEqual([]);

    targetBlocks = 3n;
    expect(review.changes[0]?.sourceOrigins).toEqual(['https://artifact.example.invalid', 'https://github.com']);
    const mirror = release.artifact.mirrors[0]!;
    release.artifact.mirrors[0] = 'https://other.example.invalid/one.jar';
    await expect(packages.installCatalog(store, ref, target, review)).rejects.toThrow('Preview the installation again');
    expect(downloads).toBe(0);
    release.artifact.mirrors[0] = mirror;
    const verified: string[] = [];
    await packages.installCatalog(store, ref, target, {
      ...review,
      report: (event) => {
        if (event.phase === 'verifying' && event.sourceOrigin) verified.push(event.sourceOrigin);
      },
    });
    expect(downloads).toBe(2);
    expect(verified).toEqual(['https://artifact.example.invalid', 'https://github.com']);
    expect(await store.list()).toMatchObject([{ id: packageId, releaseId }]);
    const installed = (await readdir(mods)).find((name) => name.endsWith('.jar'));
    expect(await readFile(join(mods, installed!))).toEqual(artifact);
    expect(await readFile(playerFile, 'utf8')).toBe('keep');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
