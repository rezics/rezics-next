import {
  maxExtensionBytes,
  reviewExtensionPermissions,
  validateExtensionManifest,
  type ExtensionManifest,
} from '@rezics/launcher-contract';
import { afterEach, expect, test } from 'bun:test';
import { fixtureDirectories } from './fixtures/directories.ts';
import { createHash } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ExtensionRegistry } from '../src/extensions/registry.ts';

const id = 'test.stars';
const game = id + '/stars';
const original: ExtensionManifest = {
  schemaVersion: 1,
  id,
  version: '1.0.0',
  name: 'Stars',
  contributes: {
    games: [{ id: 'stars', title: 'Stars', executable: 'Stars.exe' }],
    commands: [{ id: 'show', title: 'Show game', game, script: '({ instance }) => instance.name' }],
    settings: [{ id: 'labels', title: 'Show labels', default: false }],
    surfaces: [
      {
        id: 'info',
        title: 'Information',
        game,
        slot: 'overview',
        mode: 'extend',
        blocks: [{ kind: 'text', text: 'Welcome' }],
      },
    ],
    loaders: [
      {
        id: 'mods',
        title: 'Mods',
        game,
        directory: 'Mods',
        strategy: 'list',
        stateFile: 'active.txt',
        extensions: ['.pak', '.mod'],
      },
    ],
  },
};
const next: ExtensionManifest = {
  ...original,
  version: '2.0.0',
  contributes: { views: [{ id: 'about', title: 'About', location: 'library', text: 'Stars' }] },
};

test('permission v1 compares concrete effects, including panel controls, collection and individual suffixes', () => {
  const update = structuredClone(original);
  const { games, commands, loaders, surfaces } = update.contributes;
  games![0].collection = true;
  commands![0].title = 'New title';
  commands![0].script = '() => "changed"';
  loaders![0].extensions = ['.mod', '.zip'];
  surfaces![0].blocks = [{ kind: 'open', slot: 'mods' }];
  const delta = reviewExtensionPermissions(validateExtensionManifest(update), original);
  expect(delta.version).toBe(1);
  expect(delta.added).toMatchObject([
    { kind: 'collection', executable: 'Stars.exe' },
    { kind: 'surfaces', control: 'link to mods', game },
    { kind: 'loaders', extensions: ['.zip'] },
  ]);
  expect(delta.removed).toMatchObject([{ kind: 'loaders', extensions: ['.pak'] }]);
  expect(delta.retained).toContainEqual(expect.objectContaining({ kind: 'commands', game }));
  expect(JSON.stringify(delta)).not.toContain('changed');
  const changed = structuredClone(original);
  changed.contributes.commands![0].game = 'rezics.minecraft';
  changed.contributes.surfaces![0].mode = 'replace';
  changed.contributes.loaders![0].directory = 'Other';
  expect(reviewExtensionPermissions(changed, original).added.map((permission) => permission.kind)).toEqual([
    'commands',
    'surfaces',
    'loaders',
  ]);
  expect(() => reviewExtensionPermissions({ ...next, id: 'test.other' }, original)).toThrow('same extension');
});

const directories = fixtureDirectories('trust-');
afterEach(directories.cleanup);

async function fixture() {
  const root = await directories.create();
  const offline = async (): Promise<never> => {
    throw new Error('Unexpected network request');
  };
  const open = () => new ExtensionRegistry(root, Object.assign(offline, { preconnect: offline }));
  const registry = open();
  const source = { kind: 'file' as const, file: join(root, 'test.rezext') };
  const record = join(root, 'workbench', 'extension-' + id + '.json');
  async function install(manifest: ExtensionManifest, padded = false) {
    const json = JSON.stringify(manifest);
    await writeFile(source.file, padded ? json.padEnd(maxExtensionBytes) : json);
    const preview = await registry.review(source);
    return registry.review(source, undefined, preview.revision);
  }
  return { root, open, registry, source, record, install };
}

test('offline rollback reviews returning access, restores previous settings once and preserves disable and safe mode', async () => {
  const { open, registry, source, install } = await fixture();
  await install(original, true);
  const [first] = (await registry.list()).extensions;
  await registry.edit({ action: 'configure', id, revision: first.revision, key: 'labels', value: true });
  const preview = await install(next, true);
  expect(preview.permissions?.added).toMatchObject([{ kind: 'views' }]);
  const repeated = await install(next, true);
  expect(repeated.replaces).toEqual({ version: next.version, enabled: true, identical: true });
  expect(repeated.permissions?.added).toEqual([]);
  const [second] = (await registry.list()).extensions;
  expect(second.rollback?.permissions.added.map(({ kind }) => kind)).toContain('loaders');
  await registry.edit({ action: 'safe-mode', enabled: true });
  const [disabled] = (await registry.edit({ action: 'disable', id, revision: second.revision })).extensions;
  await unlink(source.file);
  await expect(open().edit({ action: 'rollback', id, revision: second.revision })).rejects.toThrow('changed');
  const restored = await open().edit({ action: 'rollback', id, revision: disabled.revision });
  expect(restored.safeMode).toBe(true);
  expect(restored.extensions[0]).toMatchObject({ manifest: original, enabled: false, settings: { labels: true } });
  expect(restored.extensions[0].rollback).toBeUndefined();
  await expect(open().edit({ action: 'rollback', id, revision: restored.extensions[0].revision })).rejects.toThrow(
    'No verified',
  );
});

test('returning to the original bytes cannot resurrect an old approval, and only one previous copy survives', async () => {
  const { registry, source, install } = await fixture();
  await install(original);
  const preview = await install(next);
  const [second] = (await registry.list()).extensions;
  await registry.edit({ action: 'rollback', id, revision: second.revision });
  await expect(registry.review(source, undefined, preview.revision)).rejects.toThrow('Review it again');
  await install(next);
  await install({ ...next, version: '3.0.0' });
  await expect(
    install({ ...next, contributes: { commands: [{ id: 'bad', title: 'Bad', script: '() =>' }] } }),
  ).rejects.toThrow('syntax');
  const [third] = (await registry.list()).extensions;
  expect(third.rollback?.version).toBe(next.version);
  const [restored] = (await registry.edit({ action: 'rollback', id, revision: third.revision })).extensions;
  expect(restored.manifest).toEqual(next);
  expect(restored.rollback).toBeUndefined();
});

test('a damaged backup cannot replace the current version and a changed active receipt fails closed', async () => {
  const { open, install, record } = await fixture();
  await install(original);
  await install(next);
  const data = JSON.parse(await readFile(record, 'utf8'));
  data.previous.source.sha256 = '0'.repeat(64);
  await writeFile(record, JSON.stringify(data));
  const state = await open().list();
  expect(state.issues[0]).toContain('Rollback is unavailable');
  expect(state.extensions[0].manifest).toEqual(next);
  expect(state.extensions[0].rollback).toBeUndefined();
  await expect(open().edit({ action: 'rollback', id, revision: state.extensions[0].revision })).rejects.toThrow(
    'No verified',
  );
  data.current.permissionVersion++;
  await writeFile(record, JSON.stringify(data));
  expect(await open().list()).toMatchObject({ extensions: [], repairs: [{ id }] });
});

test('GitHub rollback restores the actual release offline and preserves repository identity checks', async () => {
  const { root, open, install } = await fixture();
  const repository = 'tester/stars';
  const url = 'https://github.com/' + repository;
  const source = { kind: 'github' as const, url };
  let manifest = original;
  let repositoryId = 13;
  const client = (async (request) => {
    const path = String(request);
    const body = JSON.stringify(manifest);
    const tag = 'v' + manifest.version;
    const asset = 'stars.rezext';
    if (path.endsWith('/releases/latest'))
      return Response.json({
        id: manifest === original ? 21 : 22,
        tag_name: tag,
        draft: false,
        prerelease: false,
        assets: [
          {
            id: manifest === original ? 31 : 32,
            name: asset,
            state: 'uploaded',
            size: body.length,
            digest: 'sha256:' + createHash('sha256').update(body).digest('hex'),
            browser_download_url: url + '/releases/download/' + tag + '/' + asset,
          },
        ],
      });
    if (path.endsWith(repository)) return Response.json({ id: repositoryId, full_name: repository, private: false });
    return new Response(body);
  }) as typeof fetch;
  const registry = new ExtensionRegistry(root, client);
  const update = async () => registry.review(source, undefined, (await registry.review(source)).revision);
  const first = await update();
  manifest = next;
  await update();
  const [current] = (await open().list()).extensions;
  expect(current.rollback?.source).toEqual(first.source);
  const [restored] = (await open().edit({ action: 'rollback', id, revision: current.revision })).extensions;
  expect(restored.source).toEqual(first.source);
  repositoryId++;
  await expect(registry.review(source)).rejects.toThrow('different GitHub repository');
  await expect(install(next)).rejects.toThrow('changing its source');
});

test('an old first-install review cannot be replayed in another profile or after uninstall and restart', async () => {
  const { registry, source, install, open } = await fixture();
  const other = await fixture();
  const initial = await install(original);
  await expect(other.registry.review(source, undefined, initial.revision)).rejects.toThrow('Review it again');
  const [current] = (await registry.list()).extensions;
  await registry.edit({ action: 'remove', id, revision: current.revision });
  await expect(open().review(source, undefined, initial.revision)).rejects.toThrow('Review it again');
  expect((await open().list()).extensions).toEqual([]);
  await install(original);
});

test('review identifies new evidence, suggested save paths and each extra mod destination', () => {
  const update = structuredClone(original);
  const game = update.contributes.games![0]!;
  game.evidence = ['edition.dat'];
  game.saveDirectories = ['Data/Player'];
  update.contributes.loaders![0]!.additionalRoots = [{ directory: 'Audio', extensions: ['.sound'] }];
  const delta = reviewExtensionPermissions(validateExtensionManifest(update), original);
  expect(delta.added).toMatchObject([
    { kind: 'games', evidence: ['edition.dat'], saveDirectories: ['Data/Player'] },
    { kind: 'loaders', directory: 'Audio', extensions: ['.sound'] },
  ]);
  expect(delta.retained).toContainEqual(expect.objectContaining({ kind: 'loaders', directory: 'Mods' }));
});
