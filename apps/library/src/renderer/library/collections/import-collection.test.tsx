import {
  libraryLimits,
  type Instance,
  type LibraryImportDesktopApi,
  type LibraryImportPreview,
} from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import { act, useState } from 'react';
import type { DesktopApi, DesktopVisualNovelScan } from '../../../shared/desktop';
import { withDesktop } from '../../desktop-test';
import type { ImportLibrary } from './import-collection';
import { emptyLibrary, type LibraryGroup } from '../model/library-model';

type Desktop = Parameters<Parameters<typeof withDesktop>[0]>[0];
const novel: Instance = { name: 'Moon', kind: 'visual-novel', id: 'game-moon' };

async function mount({ root, network }: Desktop, mode: LibraryGroup['mode'], api: Partial<DesktopApi>, batch = false) {
  const { ImportGame } = await import('../../create-instance');
  await network(false);
  const id = mode === 'provider' ? 'visual.novels' : mode === 'favorites' ? 'favorites' : 'collection-books';
  const current: LibraryGroup = {
    id,
    mode,
    title: mode === 'provider' ? 'Visual novels' : 'Books',
    members: new Set(),
    games: [],
    eligible: new Set([novel.id]),
  };
  let revision = 'opened';
  const edit = mock<ImportLibrary['edit']>(async (change, expected) => {
    if (expected !== revision) throw new Error('The library changed.');
    if (change.action !== 'membership' || !change.include) throw new Error('Expected membership only');
    revision += '+';
    return { ...emptyLibrary, revision };
  });
  const finish = mock(() => {});
  const browse = mock((_id?: string) => {});
  const render = async (next: LibraryGroup | undefined) => {
    const library: ImportLibrary = {
      index: { groups: next ? [next] : [] },
      data: { ...emptyLibrary, revision },
      edit,
      reload() {},
      browse,
      pending: false,
      error: undefined,
    };
    await act(async () =>
      root.render(
        <ImportGame
          api={api as DesktopApi}
          done={() => {}}
          cancel={finish}
          destination={id}
          library={library}
          batchMode={batch}
          initialKind={batch ? 'visual-novel' : undefined}
        />,
      ),
    );
  };
  await render(current);
  return {
    edit,
    finish,
    browse,
    id,
    async change(remove = false) {
      revision = 'external';
      await render(remove ? undefined : { ...current, title: 'Renamed' });
    },
  };
}

function selectFile({ window }: Desktop, file: string) {
  return act(async () => {
    window.document.querySelector<import('happy-dom').HTMLElement>('[aria-label="' + file + '"]')!.click();
  });
}

function localScan() {
  const confirm = mock<LibraryImportDesktopApi['importScannedGames']>(async (_, choices) =>
    choices.map(({ id, name }) =>
      id === 2 && !retried++
        ? { id, status: 'error', message: 'Try again' }
        : { id, name, status: id === 1 ? 'existing' : 'imported', instanceId: 'game-' + id },
    ),
  );
  let retried = 0;
  const api: LibraryImportDesktopApi = {
    async continueGameFolderScan() {
        throw new Error('No more games.');
      },
      async scanGameFolder(source) {
      return {
        token: 'review',
        root: '/games',
        warnings: [],
        source,
        games: [
          {
            directory: 'A',
            name: 'A',
            candidates: [
              { id: 1, executable: 'a.exe', duplicate: { name: 'Original', archived: false, instanceId: 'game-1' } },
            ],
          },
          { directory: 'B', name: 'B', candidates: [{ id: 2, executable: 'b.exe' }] },
          { directory: 'C', name: 'C', candidates: [{ id: 3, executable: 'c.exe' }] },
          {
            directory: 'D',
            name: 'D',
            candidates: [{ id: 4, executable: 'd.exe', duplicate: { name: 'Archived', archived: true } }],
          },
        ],
      };
    },
    async scanSteamCovers(_, ids) {
      expect(ids).toEqual([2, 3]);
      return null;
    },
    async cancelGameFolderScan() {},
    importScannedGames: confirm,
  };
  return { api, confirm };
}

test('cancelling an in-flight folder scan ignores late results and never assigns membership', () =>
  withDesktop(async (desktop) => {
    const { click, text } = desktop;
    const { api, confirm } = localScan();
    const wait = Promise.withResolvers<LibraryImportPreview | null>();
    const { edit } = await mount(desktop, 'manual', { ...api, scanGameFolder: () => wait.promise });
    await click('Scan a folder');
    await click('Choose games folder');
    await click('Cancel scan');
    await act(async () => wait.resolve(await api.scanGameFolder('folder', 'cancelled')));
    expect(text()).not.toContain('Review selection');
    expect(confirm).not.toHaveBeenCalled();
    expect(edit).not.toHaveBeenCalled();
  }));

test('a large selection retries only the unsaved portion using the last acknowledged revision', () =>
  withDesktop(async ({ root, click, text }) => {
    const { useImportCollection } = await import('./import-collection');
    const games = Array.from({ length: libraryLimits.batch + 1 }, (_, index) => ({
      id: 'game-' + index,
      name: 'Book ' + index,
      existing: false,
    }));
    const batches: [number, string | undefined][] = [];
    function Import() {
      const [revision, setRevision] = useState('first');
      const collection = useImportCollection('favorites', {
        index: { groups: [{ id: 'favorites', mode: 'favorites', title: 'Favorites', games: [], members: new Set() }] },
        data: { ...emptyLibrary, revision },
        pending: false,
        error: undefined,
        reload() {},
        browse() {},
        async edit(change, expected) {
          if (change.action !== 'membership') throw new Error('Unexpected change');
          batches.push([change.instanceIds.length, expected]);
          if (batches.length === 2) throw new Error('Save failed');
          const next = 'saved-' + batches.length;
          setRevision(next);
          return { ...emptyLibrary, revision: next };
        },
      })!;
      return (
        collection.recovery ?? (
          <>
            <button onClick={() => void collection.include([...games, games[0]!])}>Assign</button>
            {collection.notice}
          </>
        )
      );
    }
    await act(async () => root.render(<Import />));
    await click('Assign');
    expect(text()).toContain('Save failed');
    expect(text()).toContain(games.at(-1)!.name);
    expect(text()).not.toContain(games[0]!.name);
    await click('Retry collection');
    expect(batches).toEqual([
      [libraryLimits.batch, 'first'],
      [1, 'saved-1'],
      [1, 'saved-1'],
    ]);
    expect(text()).toContain('Added to Favorites · ' + games.length);
  }));

test('Steam assigns active existing and successful rows immediately, then retries only the failed row', () =>
  withDesktop(async (desktop) => {
    const { click, button, window } = desktop;
    const { api, confirm } = localScan();
    const { edit, finish, browse, id } = await mount(desktop, 'favorites', api);
    await click('Scan a folder');
    await click('Choose steamapps');
    await selectFile(desktop, 'd.exe');
    expect(button('Review selection (0)')?.disabled).toBeTrue();
    await selectFile(desktop, 'a.exe');
    await selectFile(desktop, 'b.exe');
    await selectFile(desktop, 'c.exe');
    expect(window.document.querySelector('input[name="game-1"]')).toBeNull();
    await click('Review selection (3)');
    await click('Choose librarycache');
    await click('Add to library (3)');
    expect(edit.mock.calls).toEqual([
      [{ action: 'membership', id, include: true, instanceIds: ['game-1', 'game-3'] }, 'opened'],
    ]);
    await click('Review selection (1)');
    await click('Add to library (1)');
    expect(edit.mock.calls[1]).toEqual([
      { action: 'membership', id, include: true, instanceIds: ['game-2'] },
      'opened+',
    ]);
    await click('Done');
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(browse).toHaveBeenCalledWith('favorites');
    expect(finish).not.toHaveBeenCalled();
  }));

for (const removed of [true, false]) {
  test('a changed destination requires review before retrying membership only, removed = ' + removed, () =>
    withDesktop(async (desktop) => {
      const { click, button, text } = desktop;
      const { api, confirm } = localScan();
      const { change, edit, finish, browse, id } = await mount(desktop, 'manual', api);
      await click('Scan a folder');
      await click('Choose games folder');
      await selectFile(desktop, 'a.exe');
      await click('Review selection (1)');
      await change(removed);
      await click('Add to library (1)');
      expect(text()).toContain('Could not add games to Books');
      if (removed) {
        expect(button('Retry collection')).toBeUndefined();
        await click('Continue without adding');
        expect(edit).not.toHaveBeenCalled();
      } else {
        expect(text()).toContain('Renamed');
        expect(edit.mock.calls[0]?.[1]).toBe('opened');
        await click('Retry collection');
        expect(edit.mock.calls[1]).toEqual([
          { action: 'membership', id, include: true, instanceIds: ['game-1'] },
          'external',
        ]);
      }
      await click('Done');
      expect(confirm).toHaveBeenCalledTimes(1);
      if (removed) expect(finish).toHaveBeenCalledTimes(1);
      else expect(browse).toHaveBeenCalledWith(id);
    }),
  );
}

test('cancelling a review leaves membership alone and dynamic collections only follow their filters', () =>
  withDesktop(async (desktop) => {
    const { click, button } = desktop;
    const { api, confirm } = localScan();
    const { edit, finish } = await mount(desktop, 'dynamic', api);
    await click('Scan a folder');
    await click('Choose games folder');
    await selectFile(desktop, 'a.exe');
    expect(button('Review selection (0)')?.disabled).toBeTrue();
    await selectFile(desktop, 'c.exe');
    await click('Review selection (1)');
    await click('Edit selection');
    await click('Back to import');
    expect(confirm).not.toHaveBeenCalled();
    expect(finish).not.toHaveBeenCalled();
    await click('Scan a folder');
    await click('Choose games folder');
    await selectFile(desktop, 'c.exe');
    await click('Review selection (1)');
    await click('Add to library (1)');
    await click('Done');
    expect(edit).not.toHaveBeenCalled();
  }));

for (const mode of ['manual', 'provider'] as const) {
  test('VN batch reattaches only explicitly selected installed games and handles partial retry for ' + mode, () =>
    withDesktop(async (desktop) => {
      const { click, text, window } = desktop;
      const installation = (
        id: number,
        instance?: Instance,
        archived?: true,
      ): DesktopVisualNovelScan['installations'][number] => ({
        directory: '/books/' + id,
        status: 'single',
        ...(!instance && { recommendedExecutable: id + '.exe' }),
        candidates: [
          {
            id,
            executable: id + '.exe',
            workingDirectory: '/books/' + id,
            metadata: { engine: 'renpy' },
            platformMatch: true,
            ...(instance && { instance }),
            ...(archived && { archived }),
          },
        ],
      });
      let first = true;
      const command = mock<DesktopApi['importScannedVisualNovels']>(async (_, ids) =>
        ids.map((id, index) => {
          if (id === 2 && first) {
            first = false;
            return { index, status: 'error', message: 'Unavailable' };
          }
          return {
            index,
            executable: id + '.exe',
            workingDirectory: '/books/' + id,
            name: 'Novel',
            metadata: { engine: 'renpy' },
            status: id === 1 ? 'existing' : 'imported',
            instance: id === 1 ? novel : { ...novel, id: 'game-new' },
          };
        }),
      );
      const { edit, browse, id } = await mount(
        desktop,
        mode,
        {
          async scanVisualNovelFolder() {
            return {
              root: '/books',
              token: 'scan',
              errors: [],
              installations: [
                installation(1, novel),
                installation(2),
                installation(3, { ...novel, id: 'game-old' }, true),
              ],
            };
          },
          async discardVisualNovelScan() {},
          importScannedVisualNovels: command,
        },
        true,
      );
      await click('Choose folder');
      const label = [...window.document.querySelectorAll('label')].find(
        (node) => node.textContent === 'Add Moon to ' + (mode === 'manual' ? 'Books' : 'Visual novels'),
      );
      expect(text()).toContain('Archived');
      expect(text()).toContain('Import selected (1)');
      await act(async () => label!.click());
      await click('Import selected (2)');
      expect(edit.mock.calls[0]?.[0]).toMatchObject({ instanceIds: [novel.id], include: true });
      await click('Import selected (1)');
      expect(command.mock.calls[1]?.[1]).toEqual([2]);
      if (mode === 'manual') expect(edit.mock.calls[1]?.[0]).toMatchObject({ instanceIds: ['game-new'] });
      else expect(edit).toHaveBeenCalledTimes(1);
      await click('Back to Library');
      expect(browse).toHaveBeenCalledWith(id);
    }),
  );
}
