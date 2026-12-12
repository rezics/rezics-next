import type { ExtensionManifest } from '@rezics/launcher-contract';
import { afterEach, expect, test } from 'bun:test';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { Workbench } from '../src/extensions/workbench.ts';
import { Instances } from '../src/instances.ts';
import { GameLibraryStore } from '../src/library.ts';
import { MinecraftModels } from '../src/plugins/minecraft-models.ts';
import { fabricModJar } from './fixtures/mod-jar.ts';

const provider = 'studio.orbit';
const target = provider + '/game';
const resource = provider + '/extras';
const resourceFolder = 'config/wardrobe/costumes';
const requires = (id: string) => ({ id, version: '^1.0.0' });

function support(id: string, version = '1.0.0', dependency?: string): ExtensionManifest {
  return {
    schemaVersion: 1,
    id,
    name: id,
    version,
    ...(dependency && { dependencies: [requires(dependency)] }),
    contributes: { settings: [{ id: 'labels', title: 'Show labels', default: true }] },
  };
}

// A changed hard requirement affects the game target of one loader and the owner of the other.
const orbit: ExtensionManifest = {
  ...support(provider, '1.0.0', 'studio.bridge'),
  contributes: {
    games: [{ id: 'game', title: 'Orbit', executable: 'Orbit.exe', collection: true }],
    commands: [{ id: 'name', title: 'Game name', game: target, script: '({instance}) => instance.name' }],
    libraries: [{ id: 'shelf', title: 'Orbit shelf', layout: 'grid', sort: 'name' }],
    views: [{ id: 'score', title: 'Score', location: 'overlay', game: target, text: 'Orbit score' }],
    surfaces: [
      {
        id: 'guide',
        title: 'Guide',
        slot: 'saves',
        game: target,
        mode: 'extend',
        blocks: [{ kind: 'command', command: 'name' }],
      },
      {
        id: 'queue',
        title: 'Queue',
        slot: 'downloads',
        mode: 'extend',
        blocks: [{ kind: 'text', text: 'Orbit downloads' }],
      },
    ],
    loaders: [
      {
        id: 'themes',
        title: 'Themes',
        game: 'studio.tools/game',
        directory: 'Themes',
        strategy: 'rename',
        extensions: ['.pak'],
      },
    ],
    resources: [
      {
        id: 'extras',
        title: 'Costumes',
        game: 'rezics.minecraft',
        modId: 'wardrobe',
        folder: resourceFolder,
        format: 'zip',
      },
    ],
  },
};
const tools: ExtensionManifest = {
  ...support('studio.tools'),
  dependencies: [{ ...requires(provider), optional: true }],
  contributes: {
    games: [{ id: 'game', title: 'Independent game match', executable: 'Orbit.exe' }],
    views: [{ id: 'help', title: 'Help', location: 'library', text: 'Independent help' }],
    loaders: [{ id: 'mods', title: 'Mods', game: target, directory: 'Mods', strategy: 'rename', extensions: ['.pak'] }],
  },
};

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture() {
  const parent = join(import.meta.dir, '../../../.temp');
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, 'dependency-activation-'));
  roots.push(root);
  const profile = join(root, 'profile');
  const game = join(root, 'orbit');
  await mkdir(game);
  const executable = join(game, 'Orbit.exe');
  await writeFile(executable, 'local game');
  const instances = new Instances(profile);
  const local = await instances.local({ kind: 'local', name: 'Orbit', executable });
  const selection = { version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.10' } as const;
  const mc = await instances.minecraft({ name: 'Sandbox', ...selection }, selection);
  const offline = async (): Promise<never> => {
    throw new Error('Unexpected network request');
  };
  let overlay: string[] = [];
  const workbench: Workbench = new Workbench({
    profile,
    find: (id) => instances.find(id),
    withClosedGame: async (id, use) => use(await instances.find(id)),
    fetcher: Object.assign(offline, { preconnect: offline }),
    refreshPanels: async () => {
      overlay = (await workbench.panels(await instances.find(local.id))).map((item) => item.id);
    },
  });
  const library = new GameLibraryStore(profile, instances, workbench);
  const models = new MinecraftModels(
    profile,
    async (id, use) => use(instances.gamePath(id), 'fabric', async () => null),
    (id, key) => workbench.resourceProvider(id, key),
  );
  const install = async (manifest: ExtensionManifest) => {
    const source = { kind: 'file' as const, file: join(root, manifest.id + '.rezext') };
    await writeFile(source.file, JSON.stringify(manifest));
    return workbench.install(source, (await workbench.preview(source)).revision);
  };
  const entry = async (id: string) => (await workbench.list()).extensions.find((item) => item.manifest.id === id)!;
  const edit = async (action: 'disable' | 'enable' | 'rollback' | 'remove') => {
    const id = 'studio.base';
    return workbench.edit({ action, id, revision: (await entry(id)).revision });
  };
  await install(tools);
  await install(orbit);
  await install(support('studio.bridge', '1.0.0', 'studio.base'));
  const file = join(root, 'Blue.pak');
  await writeFile(file, 'local mod');
  const imports = ['studio.tools/mods', provider + '/themes'].map((loader) => ({
    action: 'import' as const,
    loader,
    instanceId: local.id,
    file,
  }));
  return {
    root,
    game,
    local,
    mc,
    mcGame: instances.gamePath(mc.id),
    workbench,
    library,
    models,
    install,
    entry,
    edit,
    imports,
    overlay: () => overlay,
  };
}

test('a missing, disabled, incompatible or cyclic transitive requirement suspends all features and preserves player choices', async () => {
  const { game, local, mc, workbench, library, models, install, entry, edit, imports, overlay } = await fixture();
  const command = { command: provider + '/name', instanceId: local.id };
  async function check(active: boolean) {
    const state = await workbench.list();
    const context = await workbench.context(local.id);
    const home = await workbench.context();
    const minecraft = await workbench.context(mc.id);
    const shelf = await library.list();
    expect(state.extensions.find((item) => item.manifest.id === provider)).toMatchObject({
      enabled: true,
      dependencyPlan: { blocked: !active },
    });
    expect(overlay()).toEqual(active ? ['workbench:' + provider + '/score'] : []);
    expect(context.commands.map((item) => item.id)).toEqual(active ? [command.command] : []);
    expect(context.games.some((item) => item.id === target)).toBe(active);
    expect(context.loaders.map((item) => item.id).sort()).toEqual(
      active ? imports.map((request) => request.loader).sort() : [],
    );
    expect(context.surfaceSlots?.includes('mods')).toBe(active);
    expect(context.surfaces?.map((item) => item.id)).toEqual(active ? [provider + '/guide'] : []);
    expect(home.surfaces?.map((item) => item.id)).toEqual(active ? [provider + '/queue'] : []);
    expect(home.libraries.map((item) => item.id)).toEqual(active ? [provider + '/shelf'] : []);
    expect(home.views.map((item) => item.id)).toEqual(['studio.tools/help']);
    expect(minecraft.surfaces?.some((item) => item.builtin)).toBe(true);
    expect((minecraft.resources ?? []).map((item) => item.id)).toEqual(active ? [resource] : []);
    expect(shelf.providers.find((item) => item.id === target)?.eligible).toEqual(active ? [local.id] : undefined);
    expect(shelf.providers.find((item) => item.id === 'rezics.minecraft')?.eligible).toEqual([mc.id]);
    if (active) {
      expect(await workbench.invoke(command)).toBe('Orbit');
      expect((await models.read(mc.id, resource)).provider.revision).toBe((await entry(provider)).activationRevision);
      for (const request of imports) expect((await workbench.previewMods(request)).imports?.[0]?.name).toBe('Blue.pak');
    } else {
      await expect(workbench.invoke(command)).rejects.toThrow('unavailable');
      await expect(models.read(mc.id, resource)).rejects.toThrow('unavailable');
      for (const request of imports) await expect(workbench.previewMods(request)).rejects.toThrow('unavailable');
    }
    expect(await readdir(game)).toEqual(['Orbit.exe']);
  }
  await check(false);
  await install(support('studio.base'));
  await check(true);
  const shelf = await library.list();
  await library.edit({
    action: 'membership',
    id: target,
    instanceIds: [local.id],
    include: false,
    revision: shelf.revision,
  });
  await edit('disable');
  await check(false);
  await edit('enable');
  await check(true);
  expect((await library.list()).excluded[target]).toEqual([local.id]);
  const incompatible = await install(support('studio.base', '2.0.0'));
  expect(incompatible.dependencyPlan?.affected).toEqual(['studio.bridge', provider]);
  await check(false);
  await edit('rollback');
  await check(true);
  const cycle = await install(support('studio.base', '1.2.0', provider));
  expect(cycle.dependencyPlan?.dependencies[0]?.status).toBe('cycle');
  await check(false);
  await edit('rollback');
  await check(true);
  await edit('remove');
  await check(false);
  await install(support('studio.base'));
  await check(true);
  await workbench.edit({ action: 'safe-mode', enabled: true });
  expect(overlay()).toEqual([]);
  expect((await workbench.context()).views).toEqual([]);
  expect((await library.list()).providers.some((item) => item.id === target)).toBe(false);
  await expect(models.read(mc.id, resource)).rejects.toThrow('unavailable');
  await workbench.edit({ action: 'safe-mode', enabled: false });
  await check(true);
}, 20000);

test('transitive upgrades and suspension invalidate real import approvals for games, loaders and resource providers', async () => {
  const { root, game, mc, mcGame, workbench, models, install, entry, edit, imports } = await fixture();
  await install(support('studio.base'));
  await mkdir(join(mcGame, 'mods'), { recursive: true });
  await writeFile(join(mcGame, 'mods', 'wardrobe.jar'), fabricModJar('wardrobe', '1.0.0'));
  const zip = join(root, 'Costume.zip');
  const archive = new ZipFile();
  archive.addBuffer(Buffer.from('{}'), 'costumes/blue.json');
  archive.end();
  await pipeline(archive.outputStream, createWriteStream(zip));
  const signal = new AbortController().signal;
  async function review() {
    const mods = await Promise.all(
      imports.map(async (request) => ({ request, revision: (await workbench.previewMods(request)).revision })),
    );
    const model = await models.inspect(mc.id, resource, zip, signal);
    return { mods, model };
  }
  async function rejected(plan: Awaited<ReturnType<typeof review>>, reason: string) {
    for (const { request, revision } of plan.mods)
      await expect(workbench.applyMods(request, revision)).rejects.toThrow(reason);
    await expect(models.apply(mc.id, resource, zip, plan.model.revision, signal)).rejects.toThrow(reason);
    expect(await readdir(game)).toEqual(['Orbit.exe']);
    expect(await readdir(mcGame)).toEqual(['mods']);
  }
  const initial = await review();
  const independent = (await entry('studio.tools')).activationRevision;
  await install(support('studio.base', '1.1.0'));
  expect((await entry('studio.tools')).activationRevision).toBe(independent);
  expect((await entry(provider)).activationRevision).not.toBe(initial.model.preview.provider.revision);
  await rejected(initial, 'changed');
  const updated = await review();
  await edit('disable');
  await rejected(updated, 'unavailable');
  await edit('enable');
  await rejected(updated, 'changed');
  const fresh = await review();
  for (const { request, revision } of fresh.mods) await workbench.applyMods(request, revision);
  await models.apply(mc.id, resource, zip, fresh.model.revision, signal);
  for (const folder of ['Mods', 'Themes'])
    expect(await readFile(join(game, folder, 'Blue.pak'), 'utf8')).toBe('local mod');
  expect(await readFile(join(mcGame, resourceFolder, 'Costume.zip'))).toEqual(await readFile(zip));
}, 15000);
