import { afterEach, expect, test } from 'bun:test';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { link, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Instances } from '../src/instances.ts';
import { metadataByteLimit } from '../src/visual-novel-metadata.ts';

const fixtures: string[] = [];
const onWindows = process.platform === 'win32';

async function fixture(runtime = 'Story.exe') {
  const scratch = fileURLToPath(new URL('../../../.temp/', import.meta.url));
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'engine-'));
  fixtures.push(root);
  const game = join(root, 'story');
  await mkdir(game);
  const executable = join(game, runtime);
  await writeFile(executable, 'inert fixture', { mode: 0o755 });
  const instances = new Instances(join(root, 'launcher'));
  const inspect = () => instances.inspectVisualNovel({ executable });
  const discover = () => instances.discoverVisualNovels(game);
  return { root, game, executable, instances, inspect, discover };
}

afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((path) => rm(path, { force: true, recursive: true })));
});

const config = [
  ';global.config_version = "6.00";',
  ';projectID = lantern;',
  ';System.title = "灯火の夜"; // literal title',
  ';game_version = 1.25;',
  ';configSave = file',
].join('\r\n');

async function tyrano(base: string, main = 'app://./index.html') {
  const runtime = join(base, 'tyrano', 'plugins', 'kag');
  const system = join(base, 'data', 'system');
  await mkdir(runtime, { recursive: true });
  await mkdir(system, { recursive: true });
  await writeFile(join(base, 'package.json'), JSON.stringify({ name: 'lantern', main, version: '999' }));
  await writeFile(join(base, 'index.html'), '<title>Ignore this page title</title>');
  await writeFile(join(runtime, 'kag.js'), 'inert fixture');
  const path = join(system, 'Config.tjs');
  await writeFile(path, config);
  return path;
}

function script(...fields: string[]) {
  return [';mode800', '*define', ...fields, 'game', '*start', 'caption "Ignore gameplay changes"'].join('\r\n');
}

test('detects loose Tyrano with literal game metadata and browser or file save guidance', async () => {
  const { game, inspect, instances, executable } = await fixture();
  const path = await tyrano(game);
  const before = (await readdir(game, { recursive: true })).sort();
  expect(await inspect()).toEqual({ engine: 'tyrano', title: '灯火の夜', version: '1.25', saveHint: 'tyrano-file' });
  expect((await readdir(game, { recursive: true })).sort()).toEqual(before);
  expect(await readFile(path, 'utf-8')).toBe(config);
  for (const mode of ['webstorage', 'webstorage_compress']) {
    await writeFile(path, config.replace('= file', '= ' + mode + ';'));
    expect((await inspect()).saveHint).toBe('tyrano-browser');
  }
  const instance = await instances.local({ executable, kind: 'visual-novel', name: 'Lantern' });
  expect(await instances.saveRoots(await instances.find(instance.id))).toEqual([]);
});

test('recognizes package.nw, prefers the runtime over another candidate and skips only its support folders', async () => {
  const { game, executable, discover, instances } = await fixture(onWindows ? 'nw.exe' : 'nw');
  await tyrano(join(game, 'package.nw'), './index.html');
  await writeFile(join(game, 'Launcher.exe'), 'another candidate');
  await writeFile(join(game, 'unins000.exe'), 'uninstaller');
  for (const folder of ['locales', 'node_modules', 'swiftshader', 'package.nw', 'another-game']) {
    await mkdir(join(game, folder), { recursive: true });
    await writeFile(join(game, folder, 'helper.exe'), 'fixture');
  }
  const scan = await discover();
  expect(scan.errors).toEqual([]);
  expect(scan.installations.map((item) => item.directory)).toEqual([game, join(game, 'another-game')]);
  expect(scan.installations[0]?.recommendedExecutable).toBe(executable);
  expect(scan.installations[0]?.candidates.find((item) => item.executable === executable)).toMatchObject({
    launchEvidence: 'tyrano-nw',
    metadata: { engine: 'tyrano' },
    platformMatch: true,
  });
  expect(
    scan.installations[0]?.candidates.find((item) => item.executable.endsWith('unins000.exe'))?.metadata.engine,
  ).toBe('unknown');
  await instances.local({ executable, kind: 'visual-novel', name: 'Lantern' });
  expect((await discover()).installations[0]?.recommendedExecutable).toBeUndefined();
});

test('rejects remote or traversing entry points, incomplete packages, oversized config and linked data', async () => {
  const { game, inspect, root } = await fixture('nw.exe');
  expect((await inspect()).engine).toBe('unknown');
  for (const entry of ['https://example.invalid/index.html', '../index.html', 'file:///index.html', 'bootstrap.js']) {
    await tyrano(game, entry);
    expect((await inspect()).engine).toBe('unknown');
  }
  const configPath = await tyrano(game, 'index.html');
  await writeFile(configPath, config + ' '.repeat(metadataByteLimit));
  expect((await inspect()).engine).toBe('unknown');
  await writeFile(configPath, config);
  await rename(join(game, 'data'), join(root, 'outside'));
  await symlink(join(root, 'outside'), join(game, 'data'), onWindows ? 'junction' : 'dir');
  expect((await inspect()).engine).toBe('unknown');
  await writeFile(join(game, 'package.json'), '{not a manifest}');
  expect((await inspect()).engine).toBe('unknown');
});

test('never treats Tyrano expressions, duplicate fields, engine versions or sample names as game metadata', async () => {
  const { game, inspect } = await fixture();
  const path = await tyrano(game);
  await writeFile(
    path,
    config.replace('"灯火の夜"', 'getTitle()').replace('1.25', '0.0') + '\n;configSave = webstorage;',
  );
  expect(await inspect()).toEqual({ engine: 'tyrano' });
  await writeFile(path, config.replace('灯火の夜', 'ティラノスクリプト').replace('1.25', 'getVersion()'));
  expect(await inspect()).toEqual({ engine: 'tyrano', saveHint: 'tyrano-file' });
  await writeFile(path, config + '\n;System.title = "Duplicate";');
  expect((await inspect()).title).toBeUndefined();
});

test('identifies an ONScripter definition and keeps its save suggestion out of backups until selected', async () => {
  const { game, executable, instances, inspect, discover } = await fixture(onWindows ? 'onscripter.exe' : 'onscripter');
  const saveDirectory = join(game, 'user', 'slots');
  await mkdir(saveDirectory, { recursive: true });
  await writeFile(join(saveDirectory, 'save1.dat'), 'progress');
  await writeFile(
    join(game, '0.txt'),
    script('caption "帰路" ; title', 'savedir "user/slots"') + '\n'.repeat(metadataByteLimit),
  );
  await mkdir(join(game, 'sav'));
  await writeFile(join(game, 'sav', 'helper.exe'), 'inert fixture');
  const before = (await readdir(game, { recursive: true })).sort();
  expect(await inspect()).toEqual({
    engine: 'nscripter',
    title: '帰路',
    detectedSaveDirectory: saveDirectory,
    saveHint: 'nscripter-local',
  });
  const scan = await discover();
  expect(scan.installations).toHaveLength(1);
  expect(scan.installations[0]).toMatchObject({
    recommendedExecutable: executable,
    candidates: [{ launchEvidence: 'onscripter-runtime' }],
  });
  const input = { kind: 'visual-novel', executable, name: 'Home' } as const;
  const automatic = await instances.local(input);
  expect(await instances.saveRoots(await instances.find(automatic.id))).toEqual([]);
  const chosen = await instances.local({ ...input, saveDirectory });
  expect(await instances.saveRoots(await instances.find(chosen.id))).toEqual([{ id: 'selected', path: saveDirectory }]);
  expect((await readdir(game, { recursive: true })).sort()).toEqual(before);
  expect(await readFile(join(saveDirectory, 'save1.dat'), 'utf-8')).toBe('progress');
});

test('reads Shift-JIS caption literals in a separate ONScripter working folder and ignores unrelated INI files', async () => {
  const { root, executable, instances } = await fixture('onscripter.exe');
  const workingDirectory = join(root, 'novel');
  await mkdir(workingDirectory);
  const bytes = Buffer.concat([
    Buffer.from('*define\ncaption "'),
    Buffer.from([0x82, 0xa0, 0x82, 0xa2]),
    Buffer.from('"\ngame\n*start\n'),
  ]);
  await writeFile(join(workingDirectory, '00.txt'), bytes);
  await writeFile(join(workingDirectory, 'ons.ini'), 'savedir=../../outside\ntitle=Wrong');
  expect(await instances.inspectVisualNovel({ executable, workingDirectory })).toEqual({
    engine: 'nscripter',
    title: 'あい',
    saveHint: 'nscripter-local',
  });
});

test('rejects absolute, traversing, missing, linked and computed savedir values and duplicate titles', async () => {
  const { root, game, inspect } = await fixture();
  await mkdir(join(root, 'outside'));
  await symlink(join(root, 'outside'), join(game, 'link'), onWindows ? 'junction' : 'dir');
  const path = join(game, '0.txt');
  for (const command of [
    'savedir "../outside"',
    'savedir "link"',
    'savedir "missing"',
    'savedir $name',
    'savedir "."',
    'savedir "' + root + '"',
    'savedir "C:/absolute"',
    'savedir "folder:stream"',
  ]) {
    await writeFile(path, script(command, 'caption "First"', 'caption "Second"'));
    expect(await inspect()).toEqual({ engine: 'nscripter' });
  }
  await writeFile(path, script('caption "Prefix" + $title', 'savedir "missing":run "do not run"'));
  expect(await inspect()).toEqual({ engine: 'nscripter' });
});

test('requires paired evidence for binary NScripter packages and ignores standalone assets and notes', async () => {
  const { game, inspect } = await fixture('nscr.exe');
  expect((await inspect()).engine).toBe('unknown');
  await writeFile(join(game, 'nscript.dat'), Buffer.from([255, 136, 0, 1]));
  expect((await inspect()).engine).toBe('unknown');
  await writeFile(join(game, 'arc.nsa'), 'opaque archive');
  expect(await inspect()).toEqual({ engine: 'nscripter', saveHint: 'nscripter-local' });
  for (const invalid of [
    'game\n*start',
    '*define\ncaption "Wrong"',
    ';*define\ngame\n*start',
    '*define\n' + ';'.repeat(metadataByteLimit) + '\ngame\n*start',
    '*define\n\0\ngame\n*start',
  ]) {
    await writeFile(join(game, '0.txt'), invalid);
    expect((await inspect()).engine).toBe('unknown');
  }
});

test('respects original engine priority and leaves ambiguous or unevidenced executables unselected', async () => {
  const { game, inspect, discover } = await fixture();
  await tyrano(game);
  await writeFile(join(game, '0.txt'), script('caption "Other game"'));
  expect((await inspect()).engine).toBe('unknown');
  expect((await discover()).installations[0]?.recommendedExecutable).toBeUndefined();
  await writeFile(join(game, 'data', 'options.rpy'), 'define config.name = "Original"');
  expect(await inspect()).toMatchObject({ engine: 'renpy', title: 'Original' });
});

test('a runtime name alone neither identifies an engine nor adds arbitrary bare binaries to discovery', async () => {
  const { game, inspect, discover } = await fixture('nw');
  await writeFile(join(game, 'onscripter'), 'fixture');
  await writeFile(join(game, 'other'), 'fixture');
  expect((await inspect()).engine).toBe('unknown');
  expect((await discover()).installations).toEqual([]);
});

test('reads only bounded metadata from a ZIP package.nw and refuses damaged, linked or duplicate entries', async () => {
  const { game, inspect } = await fixture('nw.exe');
  const archive = join(game, 'package.nw');
  async function pack(contents: string, linked = false, duplicate = false) {
    const zip = new ZipFile();
    zip.addBuffer(Buffer.from('{"name":"lantern","main":"index.html"}'), 'package.json');
    zip.addBuffer(Buffer.from('inert html'), 'index.html');
    zip.addBuffer(Buffer.from('inert script'), 'tyrano/plugins/kag/kag.js');
    zip.addBuffer(Buffer.from(contents), 'data/system/Config.tjs', { mode: linked ? 0o120777 : 0o100644 });
    if (duplicate) zip.addBuffer(Buffer.from(config), 'data/system/Config.tjs');
    zip.end();
    await pipeline(zip.outputStream, createWriteStream(archive));
  }
  await pack(config);
  expect(await inspect()).toEqual({ engine: 'tyrano', title: '灯火の夜', version: '1.25', saveHint: 'tyrano-file' });
  expect((await readdir(game)).sort()).toEqual(['nw.exe', 'package.nw']);
  await pack(config, true);
  expect((await inspect()).engine).toBe('unknown');
  await pack(config, false, true);
  expect((await inspect()).engine).toBe('unknown');
  await pack(config + ' '.repeat(metadataByteLimit));
  expect((await inspect()).engine).toBe('unknown');
  await writeFile(archive, 'damaged');
  expect((await inspect()).engine).toBe('unknown');
});

test('a hard-linked script or config cannot supply metadata and directional overrides stay out of labels', async () => {
  const { root, game, inspect } = await fixture();
  const shared = join(root, 'source');
  await writeFile(shared, script('caption "Linked"'));
  await link(shared, join(game, '0.txt'));
  expect((await inspect()).engine).toBe('unknown');
  const path = await tyrano(game);
  await writeFile(path, config.replace('灯火の夜', 'Hidden\u202eTitle'));
  expect((await inspect()).title).toBeUndefined();
  await link(path, join(root, 'second'));
  expect((await inspect()).engine).toBe('unknown');
});

test('a suggested folder disappears when an intermediate directory becomes a junction', async () => {
  const { root, game, inspect, executable, instances } = await fixture('onscripter.exe');
  const profile = join(game, 'profile');
  const parent = join(profile, 'user');
  const outside = join(root, 'other');
  await mkdir(join(parent, 'slots'), { recursive: true });
  await writeFile(join(game, '0.txt'), script('savedir "profile/user/slots"'));
  expect((await inspect()).detectedSaveDirectory).toBe(join(parent, 'slots'));
  const instance = await instances.local({ kind: 'visual-novel', executable, name: 'Novel' });
  await rename(parent, outside);
  await writeFile(join(outside, 'slots', 'save1.dat'), 'outside');
  await symlink(outside, parent, onWindows ? 'junction' : 'dir');
  expect(await inspect()).toEqual({ engine: 'nscripter' });
  expect(await instances.saveRoots(await instances.find(instance.id))).toEqual([]);
  expect(await readFile(join(outside, 'slots', 'save1.dat'), 'utf-8')).toBe('outside');
});
