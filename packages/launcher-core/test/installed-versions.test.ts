import { afterEach, expect, test } from 'bun:test';
import { join } from 'node:path';
import { Catalog } from '../src/catalog.ts';
import { Instances } from '../src/instances.ts';
import { OpenSourceGames } from '../src/open-source-release/verified-artifact.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const dirs = fixtureDirectories('installed-channel-');
afterEach(dirs.cleanup);

test('published originals offer stable builds separately, respecting pin, test opt-in and paused rollouts', async () => {
  if (
    (process.platform !== 'win32' && process.platform !== 'linux') ||
    (process.arch !== 'x64' && process.arch !== 'arm64')
  )
    return;
  const root = await dirs.create();
  const instances = new Instances(root);
  const packageId = 'studio.voyage';
  const id = 'game-voyage-first';
  const saves = { directory: 'saves/linux', format: 'voyage-v1', portable: true };
  const artifact = {
    platform: process.platform,
    arch: process.arch,
    url: 'https://example.org/play',
    sha256: '1'.repeat(64),
    size: 100,
    payload: { url: 'https://example.org/play.index', size: 32, sha256: '1'.repeat(64) },
    saves,
  } as const;
  const releases = [3, 2, 1].map((n) => ({
    packageId,
    id: 'release-' + n,
    version: String(n),
    channel: n === 3 ? 'test' : 'stable',
    provenance: { repository: 'https://github.com/sample/voyage', commit: 'a'.repeat(40), license: 'MIT' },
    // The second build revises the ZIP index without repacking the archive.
    artifacts: [{ ...artifact, payload: { ...artifact.payload, sha256: String(n).repeat(64) } }],
    compatibility: { kind: 'native-game' },
    requires: [],
  }));
  let paused = false;
  let promoted = false;
  const fetcher = (async (input: URL) => {
    const part = input.pathname.split('/').at(-1);
    if (part === packageId)
      return Response.json({ id: packageId, kind: 'native-game', title: 'Voyage', publisher: 'Studio', summary: '' });
    if (part === 'releases') return Response.json({ items: releases, nextCursor: null });
    if (part === 'stable' || part === 'test')
      return Response.json({
        packageId,
        releaseId: part === 'stable' && !promoted ? 'release-2' : 'release-3',
        channel: part,
        paused,
        rollout: 100,
        revision: promoted ? 2 : 1,
        compatibilityNotes: 'Update to the new save format.',
        ...(promoted && { previousReleaseId: 'release-2', previousCompatibilityNotes: 'Use the old save format.' }),
      });
    return Response.json(releases.find((release) => release.id === part));
  }) as typeof fetch;
  const games = new OpenSourceGames(new Catalog('https://example.org', fetcher), instances, fetcher);
  await instances.write({
    id,
    kind: 'local',
    name: 'Voyage',
    workingDirectory: root,
    executable: join(root, 'play'),
    openSource: { packageId, releaseId: 'release-1', version: '1', artifact },
  });
  const stable = await games.readInstalledRelease(id);
  expect(stable.status).toBe('published');
  expect(stable.replacements?.items.map((item) => item.id)).toEqual(['release-2']);
  expect(stable.recommendation?.releaseId).toBe('release-2');
  await games.setChannel(id, 'test');
  expect((await games.readInstalledRelease(id)).recommendation?.releaseId).toBe('release-3');
  paused = true;
  expect((await games.readInstalledRelease(id)).recommendation).toBeUndefined();
  paused = false;
  promoted = true;
  await games.setChannel(id, 'stable');
  expect((await games.readInstalledRelease(id)).recommendation?.releaseId).toBe('release-3');
  paused = true;
  const fallback = await games.readInstalledRelease(id);
  expect(fallback.recommendation).toEqual({ releaseId: 'release-2', notes: 'Use the old save format.' });
  expect(fallback.replacements?.items.map((item) => item.id)).toEqual(['release-2']);
  await games.setChannel(id, 'pinned');
  expect((await games.readInstalledRelease(id)).recommendation).toBeUndefined();
  expect((await instances.list())[0]?.openSource?.releaseId).toBe('release-1');
  // Identical program bytes cannot silently redirect a pinned game's progress.
  releases.at(-1)!.artifacts[0]!.saves = { ...saves, directory: 'saves/other' };
  const changed = await games.readInstalledRelease(id);
  expect(changed.status).toBe('metadata-changed');
  expect(changed.installed.saves).toEqual(artifact.saves);
  expect(changed.installed.artifact).not.toHaveProperty('saves');
});
