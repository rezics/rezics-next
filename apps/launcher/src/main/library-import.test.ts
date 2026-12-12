import { expect, test } from 'bun:test';
import type { Launcher } from '@rezics/launcher-core';
import { libraryImportDesktop } from './library-import';

test('only the latest native folder review permits imports and renderer paths never reach the host', async () => {
  const chosen: string[] = [];
  let added = 0;
  let published = 0;
  let dialog = 0;
  const importer: Launcher['libraryImport'] = {
    async scan(root, source) {
      chosen.push(root);
      return {
        preview: { root, source, games: [], warnings: [] },
        steamCovers(ids) {
          if (ids.length !== 1 || ids[0] !== 1) throw new Error('Unexpected selection.');
          return async (cache) => {
            chosen.push(cache);
            return { covers: [], limited: false };
          };
        },
        async confirm(items) {
          added += items.length;
          return items.map(({ id, name }) => ({ id, name, status: 'imported', instanceId: 'game-a' }));
        },
      };
    },
  };
  const picker = Promise.withResolvers<string>();
  const desktop = libraryImportDesktop(
    importer,
    async (options) => {
      expect(options.properties).toEqual(['openDirectory']);
      dialog++;
      if (dialog === 1) return picker.promise;
      if (dialog === 3) return 'cache';
      return 'chosen';
    },
    () => {
      published++;
    },
  );
  const { scanGameFolder, cancelGameFolderScan, importScannedGames } = desktop.handlers;
  await expect(scanGameFolder('/unexpected', 'id')).rejects.toThrow();
  await expect(scanGameFolder('folder', '/unexpected')).rejects.toThrow();
  const abandoned = scanGameFolder('folder', 'first');
  await cancelGameFolderScan('first');
  picker.resolve('abandoned');
  expect(await abandoned).toBeNull();
  const before = await scanGameFolder('steam', 'steam');
  await expect(desktop.handlers.scanSteamCovers('wrong', [1])).rejects.toThrow();
  await expect(desktop.handlers.scanSteamCovers(before!.token, [2])).rejects.toThrow();
  await expect(desktop.handlers.scanSteamCovers(before!.token, ['/path'])).rejects.toThrow();
  expect(dialog).toBe(2);
  expect(await desktop.handlers.scanSteamCovers(before!.token, [1])).toEqual({ covers: [], limited: false });
  const after = await scanGameFolder('folder', 'games');
  expect(chosen).toEqual(['chosen', 'cache', 'chosen']);
  await expect(desktop.handlers.scanSteamCovers(after!.token, [1])).rejects.toThrow();
  await expect(desktop.handlers.scanSteamCovers(before!.token, [1])).rejects.toThrow();
  expect(dialog).toBe(4);
  expect(before!.token).not.toEqual(after!.token);
  const selection = { id: 1, name: 'A' };
  await expect(importScannedGames(before!.token, [selection])).rejects.toThrow();
  for (const items of [
    [],
    [{ ...selection, executable: 'path' }],
    [{ ...selection, id: '1' }],
    Array(257).fill(selection),
  ]) {
    await expect(importScannedGames(after!.token, items)).rejects.toThrow();
  }
  expect(added).toBe(0);
  await cancelGameFolderScan('steam');
  await importScannedGames(after!.token, [selection]);
  expect(added).toBe(1);
  expect(published).toBe(1);
  desktop.abandonRendererRequests();
  await expect(importScannedGames(after!.token, [selection])).rejects.toThrow();
});
