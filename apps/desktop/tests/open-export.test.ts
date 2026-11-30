import { expect, mock, test } from 'bun:test';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openCollectionExport } from '../src/open-export';

const exportJson = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  numberOfItems: 1,
  itemListOrder: 'https://schema.org/ItemListOrderAscending',
  itemListElement: [
    {
      '@type': 'ListItem',
      position: 1,
      url: 'https://rezics.com/en/subjects/0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01/kokoro',
    },
  ],
});

async function withExports(run: (profile: string) => Promise<void>): Promise<void> {
  const profile = mkdtempSync(join(realpathSync(tmpdir()), 'rezics-desktop-export-'));
  try {
    await run(profile);
  } finally {
    rmSync(profile, { force: true, recursive: true });
  }
}

test('opens the exact export from the native picker when another path is supplied', async () => {
  await withExports(async (profile) => {
    const picked = join(profile, 'collection-a.jsonld');
    const other = join(profile, 'collection-b.jsonld');
    writeFileSync(picked, exportJson);
    writeFileSync(other, exportJson);
    const selectFile = mock(async () => picked);
    const openPath = mock(async (_path: string) => '');
    const result = await Reflect.apply(openCollectionExport, undefined, [{ selectFile, openPath, path: other }, other]);
    expect(result).toBe('opened');
    expect(selectFile.mock.calls).toEqual([[]]);
    expect(openPath.mock.calls).toEqual([[picked]]);
  });
});

test('leaves the handler idle when the picker is cancelled', async () => {
  const openPath = mock(async (_path: string) => '');
  expect(await openCollectionExport({ selectFile: async () => undefined, openPath })).toBe('cancelled');
  expect(openPath).not.toHaveBeenCalled();
});

test('rejects malformed, oversized, and nonlocal selections before handoff', async () => {
  await withExports(async (profile) => {
    const malformed = join(profile, 'wrong-shape.jsonld');
    const oversized = join(profile, 'too-large.jsonld');
    const wrongExtension = join(profile, 'wrong-extension.json');
    const wrongMedia = join(profile, 'wrong-type.jsonld');
    writeFileSync(malformed, '{');
    writeFileSync(oversized, exportJson.padEnd(4 * 1024 * 1024 + 1));
    writeFileSync(wrongExtension, exportJson);
    writeFileSync(wrongMedia, exportJson.replace('https://schema.org', 'https://example.test'));
    const openPath = mock(async (_path: string) => '');
    for (const path of [
      malformed,
      oversized,
      wrongExtension,
      wrongMedia,
      'relative.jsonld',
      'file:///example.jsonld',
    ]) {
      expect(await openCollectionExport({ selectFile: async () => path, openPath })).toBe('invalid');
    }
    expect(openPath).not.toHaveBeenCalled();
  });
});

test('rejects paths through a linked directory and directories named as exports', async () => {
  await withExports(async (profile) => {
    const directory = join(profile, 'exports');
    const linked = join(profile, 'linked');
    const masqueradingDirectory = join(profile, 'directory.jsonld');
    mkdirSync(directory);
    mkdirSync(masqueradingDirectory);
    writeFileSync(join(directory, 'collection-a.jsonld'), exportJson);
    symlinkSync(directory, linked, process.platform === 'win32' ? 'junction' : 'dir');
    const openPath = mock(async (_path: string) => '');
    for (const path of [join(linked, 'collection-a.jsonld'), masqueradingDirectory]) {
      expect(await openCollectionExport({ selectFile: async () => path, openPath })).toBe('invalid');
    }
    expect(openPath).not.toHaveBeenCalled();
  });
});

test.skipIf(process.platform === 'win32')('rejects a symbolic link to a valid export', async () => {
  await withExports(async (profile) => {
    const path = join(profile, 'collection-a.jsonld');
    const linked = join(profile, 'collection-b.jsonld');
    writeFileSync(path, exportJson);
    symlinkSync(path, linked);
    const openPath = mock(async (_path: string) => '');
    expect(await openCollectionExport({ selectFile: async () => linked, openPath })).toBe('invalid');
    expect(openPath).not.toHaveBeenCalled();
  });
});

test('reports a missing default handler without redirecting the selection', async () => {
  await withExports(async (profile) => {
    const path = join(profile, 'collection-a.jsonld');
    writeFileSync(path, exportJson);
    const openPath = mock(async (_path: string) => 'No application is associated with the selected file.');
    expect(await openCollectionExport({ selectFile: async () => path, openPath })).toBe('unavailable');
    expect(openPath.mock.calls).toEqual([[path]]);
  });
});
