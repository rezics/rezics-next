import { afterEach, expect, test } from 'bun:test';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { packGame } from '../src/open-source-release/pack.ts';
import { readZipEntry, withZipFile } from '../src/zip-read.ts';
import { fixtureDirectories } from './fixtures/directories.ts';

const directories = fixtureDirectories('native-game-editions-');
afterEach(directories.cleanup);

async function file(root: string, path: string, content: string) {
  const target = join(root, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}

function pack(base: string, archive: string, ...choices: string[]) {
  const url = 'https://games.example.invalid/light.zip';
  return packGame(base, archive, 'linux', 'x64', url, url + '.index', choices);
}

function contents(archive: string) {
  return withZipFile(archive, async (zip) => {
    const members: [string, string][] = [];
    for await (const entry of zip.eachEntry())
      members.push([entry.fileName, (await readZipEntry(zip, entry, 128)).toString('utf8')]);
    return members;
  });
}

test('language and expansion choices compose a complete, reproducible edition in component order', async () => {
  const root = await directories.create();
  const base = join(root, 'base');
  const french = join(root, 'fr');
  const coast = join(root, 'coast');
  await file(base, 'play', 'base launcher');
  await file(base, 'assets.bin', 'configuration');
  await file(base, 'assets/text/en', 'Start');
  await file(french, 'assets/text/fr', 'Jouer');
  await file(coast, 'assets/Maps/beach', 'The beach');
  await file(coast, 'assets/text/fr-coast', 'La plage');
  const archive = join(root, 'full.zip');
  const combined = await pack(base, archive, french, coast);
  expect(await pack(base, join(root, 'reversed.zip'), coast, french)).toEqual(combined);
  expect(await contents(archive)).toEqual([
    ['assets/Maps/beach', 'The beach'],
    ['assets/text/en', 'Start'],
    ['assets/text/fr', 'Jouer'],
    ['assets/text/fr-coast', 'La plage'],
    ['assets.bin', 'configuration'],
    ['play', 'base launcher'],
  ]);
  const reduced = join(root, 'french.zip');
  const localized = await pack(base, reduced, french);
  expect(localized.sha256).not.toBe(combined.sha256);
  expect(localized.payload!.sha256).not.toBe(combined.payload!.sha256);
  expect(await contents(reduced)).toEqual([
    ['assets/text/en', 'Start'],
    ['assets/text/fr', 'Jouer'],
    ['assets.bin', 'configuration'],
    ['play', 'base launcher'],
  ]);
});

test('ambiguous editions never overwrite a game file, supply a launcher or retain a partial publication', async () => {
  const root = await directories.create();
  const base = join(root, 'base');
  const output = join(root, 'release.zip');
  const launcher = join(root, 'launcher');
  await file(base, 'assets/label', 'original');
  await file(launcher, 'play', 'other launcher');
  await expect(pack(base, output, launcher)).rejects.toThrow('base game');
  await file(base, 'play', 'base launcher');
  await expect(pack(base, output, launcher)).rejects.toThrow('Conflicting game paths');
  for (const path of ['assets/label', 'assets/label/fr', 'Assets/fr', 'assets/LABEL']) {
    const extra = await directories.create();
    await file(extra, path, 'original');
    await expect(pack(base, output, extra)).rejects.toThrow('Conflicting game paths');
  }
  await expect(pack(base, output, await directories.create())).rejects.toThrow('No game files');
  await expect(pack(base, output, join(base, 'assets'))).rejects.toThrow('nested roots');
  await expect(pack(base, join(launcher, 'edition.zip'), launcher)).rejects.toThrow('outside');
  expect((await readdir(root)).sort()).toEqual(['base', 'launcher']);
});
