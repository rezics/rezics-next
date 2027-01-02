import type {
  LibraryImportCandidate,
  LibraryImportResult,
  LibraryImportSelection,
  LibraryImportSource,
  VisualNovelInstallation,
} from '@rezics/launcher-contract';
import type { Instances } from './instances.ts';
import { readSteamCovers } from './library-import-covers.ts';
import { dirname } from 'node:path';
import { humanText } from './storage.ts';
import {
  libraryExecutableKey,
  recheckExecutable,
  scanLibrary,
  steamIndex,
  validLibraryName,
  type CandidateRevision,
} from './library-import-scan.ts';

export { libraryExecutableKey } from './library-import-scan.ts';

type LibraryImportHost = {
  dataDir: string;
  installations: () => Promise<VisualNovelInstallation[]>;
  withLibraryImport: Instances['withLibraryImport'];
};

function knownGames(installed: VisualNovelInstallation[]) {
  const known = new Map<string, NonNullable<LibraryImportCandidate['duplicate']>>();
  for (const { executable, archived, instance } of installed) {
    const key = libraryExecutableKey(executable);
    if (!archived) known.set(key, { name: instance.name, archived: false, instanceId: instance.id });
    else if (!known.has(key)) known.set(key, { name: instance.name, archived: true });
  }
  return known;
}

type Review = ReturnType<typeof reviewBatch> & { next?: (signal: AbortSignal) => Promise<Review> };

export function createLibraryImport(host: LibraryImportHost) {
  return {
    async scan(root: string, source: LibraryImportSource, lifetime: AbortSignal): Promise<Review> {
      const index = source === 'steam' ? await steamIndex(root, host.dataDir, lifetime) : undefined;
      async function read(cancel: AbortSignal): Promise<Review> {
        const signal = AbortSignal.any([lifetime, cancel]);
        const batch = await index?.read(signal);
        const result = await scanLibrary(root, host.dataDir, signal, batch?.manifests);
        const installed = await host.installations();
        signal.throwIfAborted();
        const review = reviewBatch(host, source, lifetime, result, installed);
        batch?.accept();
        return { ...review, ...(batch?.more && { next: read }) };
      }
      try {
        return await read(lifetime);
      } catch (error) {
        index?.close();
        throw error;
      }
    },
  };
}

function reviewBatch(
  host: LibraryImportHost,
  source: LibraryImportSource,
  signal: AbortSignal,
  { boundary, games, revisions, warnings }: Awaited<ReturnType<typeof scanLibrary>>,
  installed: VisualNovelInstallation[],
) {
  const known = knownGames(installed);
  const choices = new Map<
    number,
    { path: string; group: number; revision: CandidateRevision; steamAppId?: string }
  >();
  const completed = new Map<number, LibraryImportResult>();
  games.forEach((game, group) => {
    if (game.steamAppId) {
      const copy = installed.find(({ instance, executable }) =>
        instance.installSource?.platform === 'steam' &&
        instance.installSource.steamAppId === game.steamAppId &&
        !game.candidates.some((item) => libraryExecutableKey(item.executable) === libraryExecutableKey(executable)),
      );
      if (copy) game.otherSteamCopy = copy.instance.name;
    }
    for (const candidate of game.candidates) {
      const duplicate = known.get(libraryExecutableKey(candidate.executable));
      if (duplicate) candidate.duplicate = duplicate;
      choices.set(candidate.id, {
        path: candidate.executable,
        group,
        revision: revisions.get(candidate.id)!,
        ...(source === 'steam' && game.steamAppId && { steamAppId: game.steamAppId }),
      });
    }
  });

  return {
    preview: { root: boundary.root, games, source, warnings },
    steamCovers(ids: number[]) {
      const used = new Set<string>();
      const selected = ids.map((id) => {
        const choice = choices.get(id);
        const app = choice?.steamAppId;
        if (
          !choice ||
          !app ||
          used.has(app) ||
          known.has(libraryExecutableKey(choice.path)) ||
          completed.has(choice.group)
        ) {
          throw new Error('Select one new game per Steam installation.');
        }
        used.add(app);
        return { id, app };
      });
      return (cache: string) => readSteamCovers(cache, host.dataDir, selected, signal);
    },
    async confirm(selections: LibraryImportSelection[]) {
      if (!selections.length || selections.length > choices.size)
        throw new Error('Choose games from the current scan.');
      const groups = new Set<number>();
      const items = selections.map(({ id, name }) => {
        const choice = choices.get(id);
        if (!choice || groups.has(choice.group)) throw new Error('Choose one file per game from the current scan.');
        groups.add(choice.group);
        return { id, name, ...choice };
      });
      return host.withLibraryImport(async (installed, importLocal) => {
        const current = knownGames(installed);
        const results: LibraryImportResult[] = [];
        for (const { id, name, path, group, revision, steamAppId } of items) {
          signal.throwIfAborted();
          const previous = completed.get(group);
          if (previous) {
            if (previous.id !== id) {
              results.push({ id, status: 'error', message: 'Already reviewed. Scan the folder again.' });
            } else results.push(previous);
            continue;
          }
          const key = libraryExecutableKey(path);
          const duplicate = current.get(key);
          const reviewed = known.get(key);
          let result: LibraryImportResult;
          if (
            reviewed &&
            (!duplicate ||
              (!duplicate.archived && (reviewed.archived || reviewed.instanceId !== duplicate.instanceId)))
          ) {
            results.push({ id, status: 'error', message: 'The installed game changed. Scan the folder again.' });
            continue;
          }
          if (duplicate) {
            result = duplicate.archived
              ? { id, status: 'archived', name: duplicate.name }
              : { id, status: 'existing', name: duplicate.name, instanceId: duplicate.instanceId };
          } else if (!validLibraryName(name)) {
            results.push({ id, status: 'error', message: 'Enter a game name of 1 to 120 characters.' });
            continue;
          } else {
            try {
              await recheckExecutable(boundary, path, revision);
            } catch {
              results.push({ id, status: 'error', message: 'The file changed or is unavailable. Scan again.' });
              continue;
            }
            signal.throwIfAborted();
            try {
              const instance = await importLocal({
                kind: 'local',
                ...(steamAppId && { installSource: { platform: 'steam', steamAppId } }),
                name: humanText(name, 120, 'game name'),
                executable: path,
                workingDirectory: dirname(path),
              });
              result = { id, status: 'imported', name: instance.name, instanceId: instance.id };
              current.set(key, { name: instance.name, archived: false, instanceId: instance.id });
            } catch {
              results.push({
                id,
                status: 'error',
                message: 'Could not add this game. Check your library and retry.',
              });
              continue;
            }
          }
          completed.set(group, result);
          results.push(result);
        }
        return results;
      }, signal);
    },
  };
}
