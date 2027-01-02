import { crc32, deflateSync } from 'node:zlib';
import { afterEach, expect, test } from 'bun:test';
import { fixtureDirectories } from './fixtures/directories.ts';
import { link, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, parse } from 'node:path';
import { Instances } from '../src/instances.ts';
import { createLibraryImport } from '../src/library-import.ts';

const directories = fixtureDirectories('scan-games-');
afterEach(directories.cleanup);
const executable = (name: string) => (process.platform === 'win32' ? name + '.exe' : name + '.x86_64');

async function fixture() {
  const root = await directories.create();
  const dataDir = join(root, 'storage');
  const folder = join(root, 'games');
  const steam = join(folder, 'steamapps');
  const instances = new Instances(dataDir);
  const create = () =>
    createLibraryImport({
      dataDir,
      installations: () => instances.libraryInstallations(),
      withLibraryImport: (work, signal) => instances.withLibraryImport(work, signal),
    });
  const importer = create();
  const scan = (source: 'steam' | 'folder' = 'folder') =>
    importer.scan(source === 'steam' ? steam : folder, source, new AbortController().signal);
  async function put(path: string, contents = 'inert synthetic fixture') {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, contents, { mode: 0o755 });
    return path;
  }
  return { root, dataDir, folder, steam, instances, create, scan, put };
}

test('review only plausible game files, leave ambiguous choices to the player and commit one edited name', async () => {
  const { folder, instances, scan, put } = await fixture();
  for (const name of [
    'game',
    'game64',
    'launcher',
    'unins000',
    'CrashReportClient',
    'UnityCrashHandler64',
    'bootstrapper',
    'Steam',
    'Setup',
    'CredentialManager',
    'password',
    'steamservice',
  ]) {
    await put(join(folder, 'Sailing', executable(name)));
  }
  await put(join(folder, 'Sailing', 'loginusers.vdf'));
  await put(join(folder, 'Sailing', 'userdata', executable('wrong')));
  await put(join(folder, 'a/b/c/d/e', executable('tooDeep')));
  const { preview, confirm } = await scan();
  expect(preview.games).toHaveLength(1);
  expect(preview.warnings.join(' ')).toContain('limit');
  const candidates = preview.games[0]!.candidates;
  expect(candidates).toHaveLength(2);
  expect(await instances.list()).toEqual([]);
  await expect(confirm(candidates.map(({ id }) => ({ id, name: 'Game' })))).rejects.toThrow('one file');
  await expect(confirm([{ id: 999, name: 'Game' }])).rejects.toThrow();
  expect(await instances.list()).toEqual([]);
  const selection = [{ id: candidates[0]!.id, name: '  Sail away  ' }];
  const [one, two] = await Promise.all([confirm(selection), confirm(selection)]);
  expect(one).toEqual(two);
  expect(one[0]).toMatchObject({ status: 'imported', name: 'Sail away' });
  expect(await instances.list()).toHaveLength(1);
  const record = await instances.find((await instances.list())[0]!.id);
  expect(record).toMatchObject({
    kind: 'local',
    executable: candidates[0]!.executable,
    workingDirectory: join(folder, 'Sailing'),
  });
});

test('Steam reads bounded local manifests, ignores nested overrides and never follows outside install roots', async () => {
  const { root, steam, instances, scan, put, dataDir } = await fixture();
  const manifest = (id: number, dir: string) =>
    '"AppState" { "StateFlags" "4" "appid" "' +
    id +
    '" "name" "Harbor" "installdir" "' +
    dir +
    '" "UserConfig" { "installdir" "Fake" "key" "hidden" } }';
  const original = manifest(12, 'Port')
    .replace('"StateFlags" "4"', '"StateFlags" "6"')
    .replace('{', '{ "LauncherPath" "C:\\Games\\Steam\\steam.exe"');
  const manifestPath = await put(join(steam, 'appmanifest_12.acf'), original);
  const game = await put(join(steam, 'common', 'Port', 'bin', executable('Harbor')));
  await put(join(steam, 'common', 'Fake', executable('Fake')));
  await put(join(root, 'external', executable('outside')));
  await put(join(steam, 'appmanifest_13.acf'), manifest(13, '../../../external'));
  await put(join(steam, 'appmanifest_14.acf'), manifest(14, 'Fake').repeat(1000));
  await put(join(steam, 'appmanifest_15.acf'), manifest(16, 'Fake'));
  await put(join(steam, 'appmanifest_16.acf'), manifest(16, 'Fake').replace('}', ''));
  await put(join(steam, 'appmanifest_17.acf'), manifest(17, 'Missing'));
  await put(join(steam, 'appmanifest_18.acf'), manifest(18, 'Fake').replace('"Fake"', '"Fake" "installdir" "Other"'));
  await put(
    join(steam, 'appmanifest_20.acf'),
    manifest(20, 'Fake').replace('"4"', '"2"').replace('"UserConfig" {', '"UserConfig" { "StateFlags" "4"'),
  );
  await put(join(steam, 'appmanifest_21.acf'), manifest(21, 'Fake').replace('"4"', '"4" "stateflags" "2"'));
  await put(join(steam, 'appmanifest_private.acf'), manifest(19, 'Fake'));
  const { preview, confirm } = await scan('steam');
  expect(preview.games).toHaveLength(2);
  const port = preview.games.find((item) => item.steamAppId === '12')!;
  expect(port).toMatchObject({ directory: join(steam, 'common', 'Port'), name: 'Harbor' });
  expect(port.candidates.map((item) => item.executable)).toEqual([game]);
  expect(preview.games.find((item) => item.steamAppId === '17')?.candidates).toEqual([]);
  expect(JSON.stringify(preview)).not.toContain('hidden');
  expect(preview.warnings.length).toBeGreaterThan(0);
  expect(await instances.list()).toEqual([]);
  const choice = { id: port.candidates[0]!.id, name: port.name };
  await writeFile(manifestPath, original.replace('"6"', '"2"'));
  expect((await confirm([choice]))[0]?.status).toBe('error');
  expect(await instances.list()).toEqual([]);
  await writeFile(manifestPath, original);
  expect((await confirm([choice]))[0]?.status).toBe('imported');
  const [saved] = await new Instances(dataDir).list();
  expect(saved).toEqual({
    id: expect.any(String),
    name: port.name,
    kind: 'local',
    installSource: { platform: 'steam', steamAppId: '12' },
  });
  const next = await scan('steam');
  const candidate = next.preview.games.find((item) => item.steamAppId === '12')!.candidates[0]!;
  expect(await next.confirm([{ id: candidate.id, name: 'Renamed' }])).toEqual([
    { status: 'existing', instanceId: saved!.id, id: candidate.id, name: port.name },
  ]);
  expect(await instances.list()).toEqual([saved!]);
  expect(await readFile(manifestPath, 'utf8')).toBe(original);
  expect(await readFile(game, 'utf8')).toBe('inert synthetic fixture');
});

test('a cancelled Steam continuation keeps all 300 manifests reachable with their source', async () => {
  const { steam, put, scan, instances } = await fixture();
  for (let id = 1; id <= 300; id++) {
    await put(join(steam, 'appmanifest_' + id + '.acf'),
      `"AppState" { "StateFlags" "4" "appid" "${id}" "name" "Game ${id}" "installdir" "Copy ${id}" }`);
    await put(join(steam, 'common', 'Copy ' + id, executable('game')));
  }
  let review = await scan('steam');
  await expect(review.next!(AbortSignal.abort())).rejects.toThrow();
  const seen = new Set<string>();
  while (true) {
    for (const game of review.preview.games) {
      expect(seen.has(game.steamAppId!)).toBeFalse();
      seen.add(game.steamAppId!);
      if (game.steamAppId === '129' || seen.size === 300) {
        const [added] = await review.confirm([{ id: game.candidates[0]!.id, name: game.name }]);
        if (added?.status !== 'imported') throw new Error('Expected a new Steam installation.');
        expect((await instances.find(added.instanceId)).installSource).toEqual({
          platform: 'steam', steamAppId: game.steamAppId,
        });
      }
    }
    if (!review.next) break;
    review = await review.next(new AbortController().signal);
  }
  expect(seen.size).toBe(300);
});

test('recognize active and archived installations across kinds and working folders, including after review', async () => {
  const { folder, instances, scan, put } = await fixture();
  const file = await put(join(folder, 'Adventure', executable('story')));
  const other = await put(join(folder, 'Race', executable('car')));
  const stale = await scan();
  const vn = await instances.local({
    name: 'Other title',
    kind: 'visual-novel',
    executable: file,
    workingDirectory: folder,
  });
  await instances.setLocalGameArchived(vn.id, true, async () => {});
  const existing = await instances.local({ name: 'Already added', kind: 'local', executable: other });
  const { preview } = await scan();
  expect(preview.games.map((game) => game.candidates[0]!.duplicate)).toEqual([
    { name: 'Other title', archived: true },
    { name: 'Already added', archived: false, instanceId: existing.id },
  ]);
  const results = await stale.confirm(
    stale.preview.games.map((game) => ({ id: game.candidates[0]!.id, name: game.name })),
  );
  expect(results.map((item) => item.status)).toEqual(['archived', 'existing']);
  expect(results[1]).toMatchObject({ instanceId: existing.id });
  expect(await instances.list()).toHaveLength(1);
  await expect(
    instances.withLibraryImport(
      (_, commit) => commit({ name: 'Duplicate', kind: 'local', executable: file }),
      new AbortController().signal,
    ),
  ).rejects.toThrow('already registered');
});

test('confirming a reviewed existing game never assigns a replacement sharing its executable', async () => {
  const { folder, instances, scan, put } = await fixture();
  const file = await put(join(folder, 'Adventure', executable('story')));
  const original = await instances.local({ name: 'Story', kind: 'local', executable: file });
  const review = await scan();
  const candidate = review.preview.games[0]!.candidates[0]!;
  expect(candidate.duplicate).toMatchObject({ instanceId: original.id });
  await instances.setLocalGameArchived(original.id, true, async () => {});
  const replacement = await instances.local({ name: 'Story', kind: 'visual-novel', executable: file });
  const results = await review.confirm([{ id: candidate.id, name: 'Story' }]);
  expect(results[0]).toMatchObject({ status: 'error' });
  expect((await instances.list()).map((instance) => instance.id)).toEqual([replacement.id]);
});

test('retry failures independently, reject changed files and serialize competing importers', async () => {
  const { folder, instances, scan, put, create } = await fixture();
  const first = await put(join(folder, 'A', executable('a')));
  await put(join(folder, 'B', executable('b')));
  await put(join(folder, 'C', executable('c')));
  const { preview, confirm } = await scan();
  await put(first, 'a replacement file');
  const choices = preview.games.map((game) => ({ id: game.candidates[0]!.id, name: game.name }));
  const failed = await confirm(choices.map((item) => (item.name === 'B' ? { ...item, name: ' ' } : item)));
  expect(failed.map((item) => item.status)).toEqual(['error', 'error', 'imported']);
  expect((await confirm(choices)).map((item) => item.status)).toEqual(['error', 'imported', 'imported']);
  expect(await instances.list()).toHaveLength(2);
  const concurrent = await Promise.all(
    [create(), create()].map((api) => api.scan(folder, 'folder', new AbortController().signal)),
  );
  await Promise.all(
    concurrent.map((review) => review.confirm([{ id: review.preview.games[0]!.candidates[0]!.id, name: 'A' }])),
  );
  expect(await instances.list()).toHaveLength(3);
});

test('reject shares, drive roots, links, hard links and cancelled work', async () => {
  const { root, folder, dataDir, create, put, scan } = await fixture();
  const outside = await put(join(root, 'other', executable('escape')));
  await mkdir(folder);
  await link(outside, join(folder, executable('alias')));
  const junction = join(folder, 'link');
  await symlink(dirname(outside), junction, process.platform === 'win32' ? 'junction' : 'dir');
  await put(join(dataDir, executable('internal')));
  expect((await scan()).preview.games).toEqual([]);
  const api = create();
  for (const path of [junction, dataDir, '//server/share', parse(root).root, 'relative']) {
    await expect(api.scan(path, 'folder', new AbortController().signal)).rejects.toThrow();
  }
  await expect(api.scan(folder, 'steam', new AbortController().signal)).rejects.toThrow('steamapps');
  await expect(api.scan(folder, 'folder', AbortSignal.abort())).rejects.toThrow();
});
test('reject a reviewed path swapped to a junction before confirmation', async () => {
  const { root, folder, put, scan, instances } = await fixture();
  const directory = join(folder, 'Island');
  const name = executable('Island');
  await put(join(directory, name));
  const { preview, confirm } = await scan();
  const id = preview.games[0]!.candidates[0]!.id;
  const other = join(root, 'external');
  await put(join(other, name));
  await rm(directory, { recursive: true });
  await symlink(other, directory, process.platform === 'win32' ? 'junction' : 'dir');
  expect((await confirm([{ id, name: 'Island' }]))[0]?.status).toBe('error');
  expect(await instances.list()).toEqual([]);
});

test('cap manifest content even across multiple individually valid files', async () => {
  const { steam, put, scan } = await fixture();
  for (let n = 1; n <= 34; n++) {
    const text = '"AppState" { "StateFlags" "4" "appid" "' + n + '" "name" "Game" "installdir" "Game' + n + '" }';
    await put(join(steam, 'appmanifest_' + n + '.acf'), text.padEnd(65536));
  }
  const { preview } = await scan('steam');
  expect(preview.games.length).toBe(32);
  expect(preview.warnings.join(' ')).toContain('limit');
});

function syntheticPng(width = 2, height = 3) {
  function chunk(name: string, body: Buffer) {
    const value = Buffer.alloc(body.length + 12);
    value.writeUInt32BE(body.length);
    value.write(name, 4);
    body.copy(value, 8);
    value.writeUInt32BE(crc32(value.subarray(4, -4)), value.length - 4);
    return value;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc((1 + width * 3) * height))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('only the second selected local librarycache supplies portraits for the selected Steam apps', async () => {
  const { root, steam, scan, put, instances } = await fixture();
  const cache = join(root, 'appcache', 'librarycache');
  const file = 'library_600x900.png';
  const hash = 'a'.repeat(40);
  for (const app of ['10', '20', '30', '40', '50', '60', '70', '80', '90']) {
    await put(
      join(steam, 'appmanifest_' + app + '.acf'),
      '"AppState" {"StateFlags" "4" "appid" "' + app + '" "installdir" "Game' + app + '" "name" "Game' + app + '"}',
    );
    await put(join(steam, 'common', 'Game' + app, executable('Game' + app)));
  }
  const review = await scan('steam');
  const ids = review.preview.games.map((game) => game.candidates[0]!.id);
  const data = syntheticPng();
  for (const path of [
    join(cache, '10', file),
    join(cache, '20', hash, file),
    join(cache, '30_' + file),
    join(cache, '40', file),
  ]) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }
  const jpeg = await new Bun.Image(data).jpeg().buffer();
  await writeFile(join(cache, '20', hash, 'library_600x900_2x.jpg'), jpeg);
  await put(join(cache, '50', file), 'invalid image bytes');
  await put(join(cache, '60', file), 'x'.repeat(2 * 1024 ** 2 + 1));
  await mkdir(join(cache, '70'));
  await writeFile(join(cache, '70', file), syntheticPng(3, 2));
  await symlink(join(cache, '40'), join(cache, '80'), process.platform === 'win32' ? 'junction' : 'dir');
  await mkdir(join(cache, '90'));
  await link(join(cache, '40', file), join(cache, '90', file));
  expect(() => review.steamCovers([999])).toThrow();
  expect(() => review.steamCovers([ids[0]!, ids[0]!])).toThrow();
  const selected = ids.filter((id) => id !== ids[3]);
  const read = review.steamCovers(selected);
  await expect(read(steam)).rejects.toThrow();
  await expect(read(join(root, 'librarycache'))).rejects.toThrow();
  const result = await read(cache);
  expect(result.covers).toEqual(
    ids
      .slice(0, 3)
      .map((id) =>
        id === ids[1]
          ? { id, mime: 'image/jpeg', base64: jpeg.toString('base64') }
          : { id, mime: 'image/png', base64: data.toString('base64') },
      ),
  );
  expect(result.limited).toBeFalse();
  expect(await instances.list()).toEqual([]);
  await writeFile(join(cache, '10', file), 'cache changed');
  expect((await read(cache)).covers.map((item) => item.id)).toEqual(ids.slice(1, 3));
  const [imported] = await review.confirm([{ id: ids[0]!, name: 'Local' }]);
  expect(imported).toMatchObject({ status: 'imported', instanceId: (await instances.list())[0]!.id });
  expect(() => review.steamCovers([ids[0]!])).toThrow();
  const next = await scan('steam');
  expect(() => next.steamCovers([next.preview.games[0]!.candidates[0]!.id])).toThrow();
});
