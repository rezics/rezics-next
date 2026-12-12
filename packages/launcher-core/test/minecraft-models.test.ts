import {
  isMinecraftModelScope,
  type MinecraftModelProvider,
  type ModrinthPackPreview,
} from '@rezics/launcher-contract';
import { afterEach, expect, spyOn, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { link, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { createLauncher } from '../src/index.ts';
import { Instances } from '../src/instances.ts';
import { Minecraft } from '../src/minecraft.ts';
import { MinecraftModels } from '../src/plugins/minecraft-models.ts';
import { fabricModJar } from './fixtures/mod-jar.ts';

const roots: string[] = [];
const signal = new AbortController().signal;
const selection = { version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.10' } as const;
const external: MinecraftModelProvider = {
  id: 'orbit.wardrobe/extras',
  title: 'Wardrobes',
  modId: 'wardrobe',
  folder: 'config/wardrobe/costumes',
  format: 'zip',
  revision: 'first',
};
const text = (file: string) => readFile(file, 'utf8');
const skin = {
  'ysm.json': JSON.stringify({
    metadata: { name: 'Clouds', authors: [{ name: 'Sky Studio' }] },
    files: {
      player: {
        model: { main: 'models/main.json', arm: 'models/arm.json' },
        texture: [{ uv: 'textures/cloud.png' }],
      },
    },
  }),
  'models/main.json': '{}',
  'models/arm.json': '{}',
  'textures/cloud.png': 'texture',
};

async function zip(path: string, entries: Record<string, string>, linked?: string) {
  const archive = new ZipFile();
  for (const [name, value] of Object.entries(entries))
    archive.addBuffer(Buffer.from(value), name, { mode: name === linked ? 0o120777 : 0o100644 });
  archive.end();
  await pipeline(archive.outputStream, createWriteStream(path));
  return path;
}

async function fixture() {
  const temp = join(import.meta.dir, '../../../.temp');
  await mkdir(temp, { recursive: true });
  const root = await mkdtemp(join(temp, 'models-'));
  roots.push(root);
  const dataDir = join(root, 'profile');
  const instances = new Instances(dataDir);
  const { id } = await instances.minecraft({ name: 'Sky', ...selection }, selection);
  const game = instances.gamePath(id);
  const mods = join(game, 'mods');
  await mkdir(mods, { recursive: true });
  const jar = join(mods, 'unrelated-name.jar');
  await writeFile(jar, fabricModJar('yes_steve_model', '2.6.5'));
  const folder = join(game, 'config', 'yes_steve_model', 'custom');
  const source = join(root, '星空.ysm');
  await writeFile(source, 'opaque fixture');
  const launcher = createLauncher({
    dataDir,
    webUrl: 'https://offline.invalid',
    catalogUrl: 'https://offline.invalid',
    launcherVersion: '1.0.0',
    openExternal: async () => {
      throw new Error('unexpected browser');
    },
  });
  let pack: ModrinthPackPreview | null = null;
  let grant: MinecraftModelProvider | undefined = external;
  const scoped = new MinecraftModels(
    dataDir,
    async (_id, use) => use(game, 'fabric', async () => pack),
    async () => grant,
  );
  return {
    root,
    id,
    game,
    mods,
    jar,
    folder,
    source,
    launcher,
    models: launcher.minecraftModels,
    scoped,
    setPack: (value: ModrinthPackPreview | null) => {
      pack = value;
    },
    setGrant: (value?: MinecraftModelProvider) => {
      grant = value;
    },
  };
}

afterEach(async () => {
  for (const path of roots.splice(0)) await rm(path, { recursive: true, force: true });
});

test('the registered service identifies a real Fabric descriptor and preserves opaque bytes through reviewed changes', async () => {
  const { id, game, models, source, folder } = await fixture();
  const listing = await models.read(id);
  expect(listing.mods).toEqual([{ name: 'unrelated-name.jar', version: '2.6.5', enabled: true }]);
  expect(listing.exists).toBe(false);
  const review = await models.inspect(id, 'ysm', source, signal);
  expect(review.preview).toMatchObject({
    modelId: '星空',
    format: 'ysm',
    action: 'import',
    sha256: createHash('sha256').update('opaque fixture').digest('hex'),
  });
  expect(JSON.stringify(review.preview)).not.toContain(source);
  expect(await readdir(game)).not.toContain('config');
  await expect(models.apply(id, 'ysm', source, 'stale', signal)).rejects.toThrow('changed');
  expect(await readdir(game)).not.toContain('config');
  await models.apply(id, 'ysm', source, review.revision, signal);
  await expect(models.apply(id, 'ysm', source, review.revision, signal)).rejects.toThrow('reserved');
  expect(await text(source)).toBe('opaque fixture');
  for (const enabled of [false, true]) {
    const [file] = (await models.read(id)).files;
    if (file?.owner !== 'local') throw new Error('Expected a local resource');
    const action = { name: file.name, revision: file.revision, enabled };
    const next = await models.inspect(id, 'ysm', action, signal);
    expect(next.preview.action).toBe(enabled ? 'enable' : 'disable');
    await models.apply(id, 'ysm', action, next.revision, signal);
    const name = enabled ? '星空.ysm' : '星空.ysm.disabled';
    expect(await readdir(folder)).toEqual([name]);
    expect(await text(join(folder, name))).toBe('opaque fixture');
    await expect(models.apply(id, 'ysm', action, next.revision, signal)).rejects.toThrow('changed');
  }
  const opened: string[] = [];
  await models.openFolder(id, 'ysm', async (path) => {
    opened.push(path);
    return '';
  });
  expect(opened).toEqual([folder]);
});

test('YSM accepts a modern model ZIP and legacy structure, keeps the ZIP intact and rejects non-model or unsafe data', async () => {
  const { root, id, models, folder } = await fixture();
  const source = await zip(join(root, 'Cloud.zip'), skin);
  const { preview, revision } = await models.inspect(id, 'ysm', source, signal);
  expect(preview).toMatchObject({ title: 'Clouds', authors: ['Sky Studio'], format: 'zip', entries: 4 });
  await models.apply(id, 'ysm', source, revision, signal);
  expect(await readFile(join(folder, 'Cloud.zip'))).toEqual(await readFile(source));
  const second = await zip(join(root, 'Old.zip'), { 'main.json': '{}', 'arm.json': '{}', 'skin.png': 'x' });
  expect((await models.inspect(id, 'ysm', second, signal)).preview.entries).toBe(3);
  const invalid: Record<string, string>[] = [
    { 'readme.txt': 'Not a model' },
    { 'ysm.json': '{}' },
    { ...skin, 'textures/cloud.png': '' },
    { ...skin, 'script.exe': 'x' },
    { ...skin, 'auth/hidden.txt': 'x' },
    { ...skin, 'textures/CLOUD.PNG': 'copy' },
  ];
  for (const entries of invalid) {
    await zip(second, entries);
    await expect(models.inspect(id, 'ysm', second, signal)).rejects.toThrow();
  }
  await zip(second, skin, 'textures/cloud.png');
  await expect(models.inspect(id, 'ysm', second, signal)).rejects.toThrow('safe paths');
  expect(await readdir(folder)).toEqual(['Cloud.zip']);
});

test('missing, disabled, duplicate and replaced mod JARs invalidate changes even when the filename looks right', async () => {
  const { id, source, game, jar, mods, models, launcher } = await fixture();
  const { revision } = await models.inspect(id, 'ysm', source, signal);
  await rename(jar, jar + '.disabled');
  expect((await models.read(id)).mods[0].enabled).toBe(false);
  await expect(models.apply(id, 'ysm', source, revision, signal)).rejects.toThrow('compatible copy');
  await unlink(jar + '.disabled');
  await writeFile(join(mods, 'yes_steve_model.jar'), fabricModJar('different', '2.6.5'));
  expect((await models.read(id)).mods).toEqual([]);
  await expect(models.inspect(id, 'ysm', source, signal)).rejects.toThrow('compatible copy');
  await writeFile(jar, fabricModJar('yes_steve_model', '2.5.0'));
  await expect(models.apply(id, 'ysm', source, revision, signal)).rejects.toThrow('changed');
  await writeFile(join(mods, 'duplicate.jar'), fabricModJar('yes_steve_model', '2.6.5'));
  await expect(models.inspect(id, 'ysm', source, signal)).rejects.toThrow('compatible copy');
  const peer = await launcher.createMinecraft({ name: 'Vanilla', loader: 'vanilla' });
  expect((await models.read(peer.id)).mods).toEqual([]);
  await expect(models.apply(peer.id, 'ysm', source, revision, signal)).rejects.toThrow();
  expect(await readdir(game)).not.toContain('config');
});

test('protected input locations, aliases, changed source bytes and linked destinations cannot publish', async () => {
  const { root, id, game, source, models } = await fixture();
  const review = await models.inspect(id, 'ysm', source, signal);
  await writeFile(source, 'different data');
  await expect(models.apply(id, 'ysm', source, review.revision, signal)).rejects.toThrow('changed');
  for (const dir of ['auth', 'builtin', 'cache', 'export', 'private']) {
    const path = join(root, dir);
    await mkdir(path);
    const protectedFile = join(path, 'restricted.ysm');
    await writeFile(protectedFile, 'private');
    await expect(models.inspect(id, 'ysm', protectedFile, signal)).rejects.toThrow('protected');
    expect(await text(protectedFile)).toBe('private');
  }
  await link(source, join(root, 'alias.ysm'));
  await expect(models.inspect(id, 'ysm', source, signal)).rejects.toThrow('links');
  await unlink(join(root, 'alias.ysm'));
  const next = await models.inspect(id, 'ysm', source, signal);
  const destination = join(root, 'outside');
  await mkdir(destination);
  await symlink(destination, join(game, 'config'), 'junction');
  await expect(models.apply(id, 'ysm', source, next.revision, signal)).rejects.toThrow('links');
  expect(await readdir(destination)).toEqual([]);
});

test('nested local files remain scoped, folder models stay read-only and pack claims reserve disabled names', async () => {
  const { id, folder, source, scoped, setPack } = await fixture();
  const group = join(folder, 'team');
  const project = join(group, 'paper');
  await mkdir(project, { recursive: true });
  await writeFile(join(project, 'ysm.json'), '{}');
  await writeFile(join(group, 'local.ysm'), 'local model');
  await writeFile(join(folder, 'own.ysm.disabled'), 'owned model');
  await mkdir(join(folder, 'auth'));
  await writeFile(join(folder, 'auth', 'hidden.ysm'), 'protected');
  const review = await scoped.inspect(id, 'ysm', source, signal);
  setPack({
    name: 'Pack',
    versionId: '1',
    selection,
    files: [],
    overrides: ['星空.ysm', 'own.ysm'].map((name) => ({
      kind: 'client' as const,
      bytes: 20,
      path: 'config/yes_steve_model/custom/' + name,
    })),
  });
  await expect(scoped.apply(id, 'ysm', source, review.revision, signal)).rejects.toThrow('reserved');
  const { files } = await scoped.read(id);
  expect(files.map((file) => [file.name, file.owner])).toEqual([
    ['own.ysm.disabled', 'pack'],
    ['team/local.ysm', 'local'],
    ['team/paper', 'folder'],
  ]);
  const local = files.find((file) => file.owner === 'local');
  if (!local || local.owner !== 'local') throw new Error('No local file');
  const action = { name: local.name, revision: local.revision, enabled: false };
  const toggle = await scoped.inspect(id, 'ysm', action, signal);
  await scoped.apply(id, 'ysm', action, toggle.revision, signal);
  expect(await text(join(group, 'local.ysm.disabled'))).toBe('local model');
  for (const name of ['own.ysm.disabled', 'team/paper', '../auth/hidden.ysm', 'auth/hidden.ysm']) {
    await expect(scoped.inspect(id, 'ysm', { ...action, name }, signal)).rejects.toThrow();
  }
  expect(await text(join(folder, 'own.ysm.disabled'))).toBe('owned model');
});

test('contributed ZIP scopes are bound to an active provider, grant revision and actual mod ID', async () => {
  const { id, root, game, mods, scoped, setGrant } = await fixture();
  for (const path of [
    'config/wardrobe',
    'config/other/custom',
    'config/wardrobe/../other',
    'config/wardrobe/private',
    'config/wardrobe/auth',
    'config/wardrobe/cache',
    'config/wardrobe/export',
    'config/wardrobe/builtin',
    'mods/wardrobe/files',
  ]) {
    expect(isMinecraftModelScope('wardrobe', path)).toBe(false);
  }
  expect(isMinecraftModelScope('yes_steve_model', 'config/yes_steve_model/custom')).toBe(false);
  const source = await zip(join(root, 'Blue.zip'), { 'costumes/blue.json': '{}' });
  await expect(scoped.inspect(id, external.id, source, signal)).rejects.toThrow('compatible copy');
  await writeFile(join(mods, 'wardrobe.jar'), fabricModJar('wardrobe', '1.0.0'));
  const preview = await scoped.inspect(id, external.id, source, signal);
  setGrant(undefined);
  await expect(scoped.apply(id, external.id, source, preview.revision, signal)).rejects.toThrow('unavailable');
  setGrant({ ...external, revision: 'second' });
  await expect(scoped.apply(id, external.id, source, preview.revision, signal)).rejects.toThrow('changed');
  expect(await readdir(game)).not.toContain('config');
  const next = await scoped.inspect(id, external.id, source, signal);
  await scoped.apply(id, external.id, source, next.revision, signal);
  expect(await readFile(join(game, external.folder, 'Blue.zip'))).toEqual(await readFile(source));
  expect((await scoped.read(id)).files).toEqual([]);
});

test('preparation and cancelled reviews block resource changes under the host lock', async () => {
  const { id, models, source, launcher } = await fixture();
  const { revision } = await models.inspect(id, 'ysm', source, signal);
  await expect(models.apply(id, 'ysm', source, revision, AbortSignal.abort(new Error('Cancelled')))).rejects.toThrow(
    'Cancelled',
  );
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const prepare = spyOn(Minecraft.prototype, 'prepare').mockImplementation(async (selection, job) => {
    entered.resolve();
    await release.promise;
    job.signal.throwIfAborted();
    return { versionId: selection.version };
  });
  try {
    const job = await launcher.startMinecraftPreparation(id, 'install');
    await entered.promise;
    await expect(models.apply(id, 'ysm', source, revision, signal)).rejects.toThrow('preparation');
    await launcher.cancelMinecraftPreparation(id, job.id);
  } finally {
    release.resolve();
    await launcher.waitForPreparationWork();
    prepare.mockRestore();
  }
});
test('a registered resource extension cannot reuse a review after disabling or granting the folder to a competing provider', async () => {
  const { id, root, mods, models, launcher, game } = await fixture();
  await writeFile(join(mods, 'wardrobe.jar'), fabricModJar('wardrobe', '1.0.0'));
  const source = await zip(join(root, 'outfit.zip'), { 'wardrobe/pattern.json': '{}' });
  async function install(owner: string) {
    const input = { kind: 'file', file: join(root, owner + '.rezext') } as const;
    await writeFile(
      input.file,
      JSON.stringify({
        schemaVersion: 1,
        id: owner,
        name: 'Wardrobe',
        version: '1.0.0',
        contributes: {
          resources: [
            {
              id: 'extras',
              title: 'Wardrobes',
              game: 'rezics.minecraft',
              modId: 'wardrobe',
              folder: external.folder,
              format: 'zip',
            },
          ],
        },
      }),
    );
    const receipt = await launcher.workbench.preview(input);
    await launcher.workbench.install(input, receipt.revision);
  }
  await install('orbit.wardrobe');
  const current = async () =>
    (await launcher.workbench.list()).extensions.find((entry) => entry.manifest.id === 'orbit.wardrobe')!;
  const { revision } = await models.inspect(id, external.id, source, signal);
  await launcher.workbench.edit({ action: 'disable', id: 'orbit.wardrobe', revision: (await current()).revision });
  await expect(models.apply(id, external.id, source, revision, signal)).rejects.toThrow('unavailable');
  await launcher.workbench.edit({ action: 'enable', id: 'orbit.wardrobe', revision: (await current()).revision });
  await expect(models.apply(id, external.id, source, revision, signal)).rejects.toThrow('changed');
  const next = await models.inspect(id, external.id, source, signal);
  await install('orbit.rival');
  await expect(models.apply(id, external.id, source, next.revision, signal)).rejects.toThrow(
    'Conflicting resource folders',
  );
  expect(await readdir(game)).not.toContain('config');
});

test('a late target collision or changed local file cannot overwrite a competing resource', async () => {
  const { id, source, folder, models } = await fixture();
  await mkdir(folder, { recursive: true });
  const name = '星空.ysm';
  const current = join(folder, name);
  const other = current + '.disabled';
  const initial = await models.inspect(id, 'ysm', source, signal);
  await writeFile(other, 'different');
  await expect(models.apply(id, 'ysm', source, initial.revision, signal)).rejects.toThrow('reserved');
  expect(await text(other)).toBe('different');
  await rename(other, current);
  const [row] = (await models.read(id)).files;
  if (row?.owner !== 'local') throw new Error('Expected a local resource');
  const toggle = { name, enabled: false, revision: row.revision };
  const plan = await models.inspect(id, 'ysm', toggle, signal);
  await writeFile(current, 'changed data');
  await expect(models.apply(id, 'ysm', toggle, plan.revision, signal)).rejects.toThrow('changed');
  await writeFile(other, 'keep me');
  expect((await models.read(id)).files.map((entry) => entry.owner)).toEqual(['blocked', 'blocked']);
  expect(await text(current)).toBe('changed data');
  expect(await text(other)).toBe('keep me');
});
