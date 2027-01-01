import { expect, test } from 'bun:test';
import { act } from 'react';
import type { LibraryImportDesktopApi, LibraryImportSelection } from '@rezics/launcher-contract';
import { withDesktop } from '../../desktop-test';

test('review ambiguous games, rename and explicitly confirm, then retry only failed selections', () =>
  withDesktop(async ({ root, window, click, input, text, button }) => {
    const { LibraryImport } = await import('./library-import');
    const scans: number[][] = [];
    const writes: LibraryImportSelection[][] = [];
    const api: LibraryImportDesktopApi = {
      async continueGameFolderScan() {
        throw new Error('No more games.');
      },
      async scanGameFolder(source) {
        return {
          source,
          token: 'test',
          root: '/games/steamapps',
          warnings: [],
          games: [
            {
              directory: '/games/A',
              name: 'A',
              steamAppId: '19',
              candidates: [
                { id: 1, executable: 'A/a.exe' },
                { id: 2, executable: 'A/b.exe' },
              ],
            },
            { directory: '/games/B', name: 'B', candidates: [{ id: 3, executable: 'B/b.exe' }] },
            {
              directory: '/games/C',
              name: 'C',
              candidates: [{ id: 4, executable: 'C/c.exe', duplicate: { name: 'Old', archived: true } }],
            },
          ],
        };
      },
      async scanSteamCovers(token, ids) {
        expect(token).toBe('test');
        scans.push(ids);
        return { covers: [], limited: false };
      },
      async cancelGameFolderScan() {},
      async importScannedGames(token, items) {
        expect(token).toBe('test');
        writes.push(items);
        return items.map(({ id, name }) =>
          writes.length === 1 && id === 3
            ? { id, status: 'error', message: 'Retry this game.' }
            : { id, status: 'imported', name, instanceId: 'game-' + id },
        );
      },
    };
    await act(async () => root.render(<LibraryImport api={api} back={() => {}} done={() => {}} />));
    await click('Choose steamapps');
    expect(text()).toContain('Archived as');
    expect(button('Review selection (0)')?.disabled).toBeTrue();
    const choose = async (label: string) =>
      act(async () => {
        const control = window.document.querySelector<import('happy-dom').HTMLElement>('[aria-label="' + label + '"]');
        control!.click();
      });
    await choose('A/b.exe');
    await input('game-2', 'Sea');
    await choose('B/b.exe');
    await click('Review selection (2)');
    expect(text()).toContain('Sea');
    expect(text()).not.toContain('A/a.exe');
    expect(writes).toEqual([]);
    expect(scans).toEqual([]);
    await click('Choose librarycache');
    expect(scans).toEqual([[2, 3]]);
    expect(text()).toContain('No readable portraits');
    await click('Add to library (2)');
    expect(writes).toEqual([
      [
        { id: 2, name: 'Sea' },
        { id: 3, name: 'B' },
      ],
    ]);
    expect(text()).toContain('Retry this game.');
    await click('Review selection (1)');
    await click('Add to library (1)');
    expect(writes[1]).toEqual([{ id: 3, name: 'B' }]);
    expect(text()).toContain('2 added');
  }));

test('save only opted-in portraits for newly added games and isolate existing artwork and storage errors', async () => {
  const { storePortraits } = await import('./library-import-covers');
  const image = new Blob(['synthetic']);
  const selected = new Map([1, 2, 3, 4, 5, 6, 7].map((id) => [id, { image, included: id !== 3 }]));
  const writes: string[] = [];
  const outcome = await storePortraits(
    [
      { status: 'existing', name: 'Existing', id: 1, instanceId: 'game-existing' },
      { status: 'archived', name: 'Archived', id: 2 },
      { status: 'imported', name: 'Skipped', id: 3, instanceId: 'skip' },
      { status: 'error', id: 4, message: 'Unavailable' },
      { status: 'imported', name: 'Custom artwork', id: 5, instanceId: 'custom' },
      { status: 'imported', name: 'Storage failure', id: 6, instanceId: 'failed' },
      { status: 'imported', name: 'Saved', id: 7, instanceId: 'saved' },
    ],
    selected,
    async (id, blob) => {
      expect(blob).toBe(image);
      writes.push(id);
      if (id === 'failed') throw new Error('Storage full');
      return id !== 'custom';
    },
  );
  expect(writes).toEqual(['custom', 'failed', 'saved']);
  expect(outcome).toEqual({ saved: 1, failed: 1 });
});
