import type { LibraryImportSelection } from '@rezics/launcher-contract';
import type { Launcher } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import type { PickOpenPath } from './rpc-types';

type Importer = Launcher['libraryImport'];
type Review = Awaited<ReturnType<Importer['scan']>>;

function requestId(value: unknown) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(value)) throw new Error('Invalid scan request.');
  return value;
}

function selections(value: unknown): LibraryImportSelection[] {
  if (!Array.isArray(value) || !value.length || value.length > 256) throw new Error('Select games from the scan.');
  return Array.from(value, (item: unknown) => {
    if (
      !item ||
      typeof item !== 'object' ||
      !('id' in item) ||
      typeof item.id !== 'number' ||
      !Number.isSafeInteger(item.id) ||
      !('name' in item) ||
      typeof item.name !== 'string' ||
      item.name.length > 120 ||
      Object.keys(item).some((key) => key !== 'id' && key !== 'name')
    ) {
      throw new Error('Invalid game selection.');
    }
    return { id: item.id, name: item.name };
  });
}

export function libraryImportDesktop(importer: Importer, pick: PickOpenPath, publishInstalled: () => void) {
  let current: { request: string; controller: AbortController; review?: Review; token?: string } | undefined;
  let importing = false;
  let findingCovers = false;
  function abandonRendererRequests() {
    current?.controller.abort();
    current = undefined;
  }
  return {
    handlers: {
      async scanGameFolder(source: unknown, request: unknown) {
        if (importing) throw new Error('Wait for the import to finish.');
        if (source !== 'folder' && source !== 'steam') throw new Error('Choose a supported game folder.');
        const id = requestId(request);
        abandonRendererRequests();
        const controller = new AbortController();
        current = { request: id, controller };
        try {
          const folder = await pick({
            title: source === 'steam' ? 'Choose the steamapps folder' : 'Choose a folder of games',
            properties: ['openDirectory'],
          });
          if (!folder || controller.signal.aborted) return null;
          const review = await importer.scan(folder, source, controller.signal);
          if (controller.signal.aborted) return null;
          const token = randomUUID();
          current = { request: id, controller, review, token };
          return { ...review.preview, token };
        } catch (error) {
          if (controller.signal.aborted) return null;
          throw error;
        }
      },
      async cancelGameFolderScan(request: unknown) {
        if (current?.request === requestId(request) && !importing) abandonRendererRequests();
      },
      async scanSteamCovers(token: unknown, ids: unknown) {
        if (
          !current?.review ||
          typeof token !== 'string' ||
          token !== current.token ||
          current.review.preview.source !== 'steam'
        ) {
          throw new Error('Review a Steam library first.');
        }
        if (!Array.isArray(ids) || !ids.length || ids.length > 128 || !Array.from(ids).every(Number.isSafeInteger)) {
          throw new Error('Choose games from this review.');
        }
        if (importing || findingCovers) throw new Error('Wait for the current operation to finish.');
        const read = current.review.steamCovers(ids);
        const { signal } = current.controller;
        findingCovers = true;
        try {
          const cache = await pick({
            title: 'Choose Steam’s appcache/librarycache folder',
            properties: ['openDirectory'],
          });
          if (!cache || signal.aborted) return null;
          const preview = await read(cache);
          return signal.aborted ? null : preview;
        } catch {
          if (signal.aborted) return null;
          throw new Error('Choose a local appcache/librarycache folder without links, or continue without covers.');
        } finally {
          findingCovers = false;
        }
      },
      async importScannedGames(token: unknown, items: unknown) {
        if (!current?.review || typeof token !== 'string' || token !== current.token) {
          throw new Error('Scan this folder again to review the games.');
        }
        if (importing) throw new Error('Wait for the import to finish.');
        if (findingCovers) throw new Error('Wait for the cover search to finish.');
        importing = true;
        try {
          const results = await current.review.confirm(selections(items));
          if (results.some((result) => result.status === 'imported')) publishInstalled();
          return results;
        } finally {
          importing = false;
        }
      },
    },
    abandonRendererRequests,
  };
}
