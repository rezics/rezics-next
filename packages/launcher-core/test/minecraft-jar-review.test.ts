import { afterEach, expect, test } from 'bun:test';
import { fixtureDirectories } from './fixtures/directories.ts';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { ZipFile } from 'yazl';
import { createLauncher } from '../src/index.ts';

const directories = fixtureDirectories('review-jar-');
afterEach(directories.cleanup);
const signal = new AbortController().signal;
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

async function jar(version = '1.0', id = 'twig', fields: Record<string, unknown> = {}) {
  const archive = new ZipFile();
  archive.addBuffer(Buffer.from(JSON.stringify({ id, version, name: 'Twig', ...fields })), 'fabric.mod.json');
  archive.end();
  return buffer(archive.outputStream);
}

async function fixture() {
  const root = await directories.create();
  const dataDir = join(root, 'launcher');
  const launcher = createLauncher({
    dataDir,
    catalogUrl: 'https://catalog.example.invalid',
    webUrl: 'https://rezics.example.invalid',
    launcherVersion: '0.1.0',
    fetch: Object.assign(
      async () => {
        throw new Error('Unexpected network request');
      },
      { preconnect() {} },
    ) as typeof fetch,
    openExternal: async () => {},
  });
  const { id, minecraft } = await launcher.createMinecraft({ name: 'Island', loader: 'fabric' });
  const home = join(dataDir, 'instances', id);
  const mods = join(home, 'game', 'mods');
  const file = join(root, '树枝.jar');
  const data = await jar();
  await writeFile(file, data);
  const service = launcher.minecraftJars;
  const inspect = () => service.inspect(id, file, signal);
  const install = (preview: Awaited<ReturnType<typeof inspect>>) => service.install(id, file, preview, { signal });
  return { root, home, mods, id, file, launcher, service, data, inspect, install, minecraft };
}

test('Fabric review and installed inventory follow a disabled alias without treating optional or runtime IDs as mods', async () => {
  const { id, launcher, mods, file, inspect, install } = await fixture();
  await mkdir(mods, { recursive: true });
  await writeFile(
    join(mods, 'bridge.jar.disabled'),
    await jar('2.1', 'bridge', { schemaVersion: 1, provides: ['map_core'] }),
  );
  await writeFile(
    file,
    await jar('1.3', 'atlas', {
      schemaVersion: 1,
      depends: { minecraft: '*', java: '>=21', fabricloader: '*', map_core: ['>=2', '1.9'], waypoints: '*' },
      suggests: { optional: '*' },
    }),
  );
  const checked = await inspect();
  expect(checked.plan.fabric?.requires).toEqual([
    {
      id: 'map_core',
      versions: ['>=2', '1.9'],
      match: { name: 'bridge.jar.disabled', version: '2.1', enabled: false },
    },
    { id: 'waypoints', versions: ['*'] },
  ]);
  await install(checked);
  const { files } = await launcher.readMinecraftModFolder(id);
  expect(files.find((file) => file.name === 'bridge.jar.disabled')).toMatchObject({
    fabric: { requiredBy: [checked.plan.fileName] },
  });
});

test('review reads only committed files and publishes the exact enabled local JAR after approval', async () => {
  const { home, mods, id, file, launcher, data, inspect, install, minecraft } = await fixture();
  const before = await readdir(home, { recursive: true });
  const checked = await inspect();
  expect(await readdir(home, { recursive: true })).toEqual(before);
  expect(checked.plan).toMatchObject({
    instanceId: id,
    instanceName: 'Island',
    loader: 'fabric',
    gameVersion: minecraft!.version,
    sourceName: '树枝.jar',
    version: '1.0',
    jarIds: ['twig'],
    size: data.length,
    sha256: sha(data),
    enabled: true,
    conflicts: [],
    uncheckedFiles: [],
  });
  expect(checked.plan.loaderVersion).toBeTruthy();
  expect(checked.plan.replaced).toBeUndefined();
  await install(checked);
  expect(await readFile(join(mods, checked.plan.fileName))).toEqual(data);
  expect(await readFile(file)).toEqual(data);
  expect(await launcher.listInstalled(id)).toMatchObject([{ id: 'local:twig', enabled: true, version: '1.0' }]);
  await expect(install(checked)).rejects.toThrow('changed');
  expect(await readdir(mods)).toEqual([checked.plan.fileName]);
});

test('existing CLI import remains direct and a disabled replacement is fully disclosed and rechecked', async () => {
  const { mods, id, file, launcher, data, inspect, install } = await fixture();
  await launcher.importMod(id, file);
  const state = await launcher.previewModState(id, 'local:twig', false);
  await launcher.applyModState(id, 'local:twig', false, state.revision);
  const update = await jar('2.0');
  await writeFile(file, update);
  const checked = await inspect();
  const previous = checked.plan.replaced!;
  expect(previous).toMatchObject({
    version: '1.0',
    enabled: false,
    jarIds: ['twig'],
    file: { size: data.length, sha256: sha(data) },
  });
  expect(previous.fileName).toEndWith('.jar.disabled');
  const old = join(mods, previous.fileName);
  await writeFile(old, 'unreviewed replacement');
  await expect(install(checked)).rejects.toThrow('changed');
  expect(await readFile(old, 'utf8')).toBe('unreviewed replacement');
  await writeFile(old, data);
  await install(await inspect());
  expect(await readdir(mods)).toEqual([checked.plan.fileName]);
  expect(await readFile(join(mods, checked.plan.fileName))).toEqual(update);
});

test('changing the source, instance generation, installed set or target ID invalidates a review', async () => {
  const { file, home, root, service, id, launcher, inspect, install } = await fixture();
  const first = await inspect();
  await writeFile(file, await jar('1.1'));
  await expect(install(first)).rejects.toThrow('changed');
  const second = await inspect();
  const metadata = join(home, 'instance.json');
  const instance = JSON.parse(await readFile(metadata, 'utf8'));
  await writeFile(
    metadata,
    JSON.stringify({ ...instance, minecraft: { ...instance.minecraft, fabricVersion: '0.17.0' } }),
  );
  await expect(install(second)).rejects.toThrow('changed');
  const other = await launcher.createMinecraft({ name: 'Elsewhere', loader: 'fabric' });
  await expect(service.install(other.id, file, await inspect(), { signal })).rejects.toThrow('changed');
  const third = await inspect();
  const neighbor = join(root, 'branch.jar');
  await writeFile(neighbor, await jar('1.2', 'branch'));
  await launcher.importMod(id, neighbor);
  await expect(install(third)).rejects.toThrow('changed');
  expect((await launcher.listInstalled(id)).map((mod) => mod.id)).toEqual(['local:branch']);
  expect(await launcher.listInstalled(other.id)).toEqual([]);
});

test('manual conflicts, unidentified files and occupied targets are visible before installation', async () => {
  const { mods, data, inspect, install } = await fixture();
  await mkdir(mods, { recursive: true });
  await writeFile(join(mods, 'manual.jar'), data);
  await writeFile(join(mods, 'unknown.jar'), 'invalid');
  const checked = await inspect();
  expect(checked.plan.conflicts.join(' ')).toContain('manual.jar already provides twig');
  expect(checked.plan.uncheckedFiles).toContain('unknown.jar');
  await expect(install(checked)).rejects.toThrow();
  await rm(join(mods, 'manual.jar'));
  const unblocked = await inspect();
  const occupied = join(mods, checked.plan.fileName);
  await writeFile(occupied, 'unmanaged');
  await expect(install(unblocked)).rejects.toThrow('unmanaged');
  expect((await inspect()).plan.conflicts.join(' ')).toContain('already occupies');
  expect(await readFile(occupied, 'utf8')).toBe('unmanaged');
});

test('a source changed during staging invalidates the transaction before journal publication', async () => {
  const { service, id, file, inspect, launcher } = await fixture();
  const changed = await jar('2.0');
  const phases: string[] = [];
  await expect(
    service.install(id, file, await inspect(), {
      signal,
      report({ phase }) {
        phases.push(phase);
        if (phase === 'staging') writeFileSync(file, changed);
      },
    }),
  ).rejects.toThrow('changed');
  expect(phases).toEqual(['staging']);
  expect(await launcher.listInstalled(id)).toEqual([]);
  expect(await readFile(file)).toEqual(changed);
});

test('linked paths, invalid JARs, stale digests and cancellation cannot publish a local JAR', async () => {
  const { root, file, id, service, launcher, inspect, install } = await fixture();
  const alias = join(root, 'linked');
  const source = join(root, 'original');
  await mkdir(source);
  await writeFile(join(source, 'tree.jar'), await jar());
  await symlink(source, alias, 'junction');
  await expect(service.inspect(id, join(alias, 'tree.jar'), signal)).rejects.toThrow('link');
  const review = await inspect();
  await expect(service.install(id, file, review, { signal: AbortSignal.abort() })).rejects.toThrow();
  const controller = new AbortController();
  await expect(
    service.install(id, file, review, {
      signal: controller.signal,
      report(progress) {
        if (progress.phase === 'staging') controller.abort();
      },
    }),
  ).rejects.toThrow();
  await expect(install({ ...review, revision: 'a'.repeat(64) })).rejects.toThrow('changed');
  expect(await launcher.listInstalled(id)).toEqual([]);
  await writeFile(file, 'bad jar');
  await expect(inspect()).rejects.toThrow();
});
