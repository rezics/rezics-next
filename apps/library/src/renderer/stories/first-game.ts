import { visualNovelPlugin } from '@rezics/launcher-contract';
import type { GameLibrary, Instance, LibraryImportPreview, LocalInstanceInput } from '@rezics/launcher-contract';
import type { DesktopApi } from '../../shared/desktop';

const titles = ['Lantern Crossing', 'Tidal Letters', 'Skylight'];
const localFolder = 'D:/Games';
const executable = (directory: string, title: string) => directory + '/' + title + '.exe';

export function firstGame(getLibrary: () => GameLibrary, notify: () => void) {
  const paths = new Map<string, LocalInstanceInput>();
  const existing = (path: string) => getLibrary().instances.find((game) => paths.get(game.id)?.executable === path);
  let preview: LibraryImportPreview | undefined;
  function add(input: LocalInstanceInput) {
    const library = getLibrary();
    const { name, kind, subjectId, installSource } = input;
    const game: Instance = {
      id: 'imported-' + (paths.size + 1),
      name,
      kind,
      ...(subjectId && { subjectId }),
      ...(installSource && { installSource }),
    };
    paths.set(game.id, input);
    library.instances.push(game);
    if (kind === 'visual-novel')
      library.providers.find((provider) => provider.id === visualNovelPlugin.collection.id)?.eligible.push(game.id);
    return game;
  }
  let folder = localFolder + '/' + titles[0];
  const api: Partial<DesktopApi> = {
    async pickPath(field) {
      if (field === 'executable') {
        const title = titles.find((title) => !existing(executable(localFolder + '/' + title, title))) ?? titles[0]!;
        folder = localFolder + '/' + title;
        return executable(folder, title);
      }
      return field === 'workingDirectory' ? folder : folder + '/saves';
    },
    async inspectVisualNovel() {
      return { engine: 'unknown' };
    },
    async importInstance(input) {
      if (existing(input.executable)) throw new Error('This game is already in your library.');
      const game = add(input);
      notify();
      return game;
    },
    async scanGameFolder(source, token) {
      const root = source === 'folder' ? localFolder : 'D:/Steam/steamapps';
      const games = titles.map((name, index) => {
        const directory = (source === 'folder' ? root : root + '/common') + '/' + name;
        const file = executable(directory, name);
        const prior = existing(file);
        return {
          name,
          directory,
          ...(source === 'steam' && { steamAppId: String(90001 + index) }),
          candidates: [
            {
              id: index + 1,
              executable: file,
              ...(prior && { duplicate: { archived: false as const, name: prior.name, instanceId: prior.id } }),
            },
          ],
        };
      });
      preview = { token, root, source, games, warnings: [], ...(source === 'steam' && { nextBatch: true }) };
      return preview;
    },
    async continueGameFolderScan(token, request) {
      if (!preview?.nextBatch || preview.token !== token) throw new Error('Review the Steam folder again.');
      const directory = preview.root + '/common/Harbor Pilot';
      preview = {
        token: request,
        root: preview.root,
        source: 'steam',
        warnings: [],
        games: [{
          name: 'Harbor Pilot',
          steamAppId: '90004',
          otherSteamCopy: 'Harbor Pilot on C',
          directory,
          candidates: [{ id: 1, executable: executable(directory, 'Harbor Pilot') }],
        }],
      };
      return preview;
    },
    async cancelGameFolderScan(request) {
      if (preview?.token === request) preview = undefined;
    },
    async scanSteamCovers() {
      return { covers: [], limited: false };
    },
    async importScannedGames(token, selections) {
      if (!preview || preview.token !== token) throw new Error('Choose the games folder again.');
      const { games } = preview;
      const results = selections.map(({ id, name }) => {
        const row = games.find((game) => game.candidates[0]?.id === id);
        const file = row?.candidates[0]?.executable;
        if (!file || !row) throw new Error('Choose a game from this folder.');
        const prior = existing(file);
        const game =
          prior ??
          add({
            name,
            kind: 'local',
            executable: file,
            ...(row.steamAppId && { installSource: { platform: 'steam', steamAppId: row.steamAppId } }),
          });
        return {
          id,
          name: game.name,
          instanceId: game.id,
          status: prior ? ('existing' as const) : ('imported' as const),
        };
      });
      notify();
      return results;
    },
  };
  return { paths, api };
}
