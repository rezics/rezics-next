import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import type { SaveAction, StoredSave } from '../shared/saves-cloud';
import type { CloudProps } from './cloud-props';
import { withDesktop } from './desktop-test';

test('an imported game shows its folder and file review, then downloads to history before a separate restore', () =>
  withDesktop(async ({ root, click, text, button, window }) => {
    const { CloudPanel } = await import('./saves-cloud');
    const { StorageInventory } = await import('./save-inventory');
    const game = { kind: 'local', id: 'game-orbit', name: 'Orbit' } as const;
    const folder = '/games/orbit/saves';
    const profileId = 'orbit-edition';
    const createdAt = '2026-12-10T01:00:00.000Z';
    const local = { id: 'snapshot-local', createdAt, bytes: 128, files: 1 };
    const imported = { ...local, id: 'snapshot-import', label: 'REZICS backup #4' };
    const remote: StoredSave = {
      kind: 'local-save',
      snapshotId: 'remote',
      worldId: null,
      parentId: null,
      savedAt: '2026-01-01T00:00:00.000Z',
      sourceDevice: '123456789abc',
      nativeScope: null,
      gameVersion: null,
      profileId,
      state: 'complete',
      nextChunk: 1,
      generation: 4,
      createdAt,
      bytes: 640,
      sha256: 'b'.repeat(64),
      diverged: false,
    };
    const quota = {
      usedFiles: 1,
      reservedFiles: 0,
      quotaFiles: 128,
      trashFiles: 0,
      trashBytes: 0,
      usedBytes: 640,
      chargedBytes: 256,
      reservedBytes: 0,
      quotaBytes: null,
    };
    const review = { revision: 'checked' };
    const applyCloudSave = mock(async (ticket: string, _parent: string | null, _confirmed?: boolean) =>
      ticket === 'upload' ? null : imported,
    );
    const displaced = [1, 2].map((n) => ({ ...local, id: 'before-' + n, label: 'Before restore' }));
    let current = 0;
    const restoreSnapshot = mock(async () => ({ recoverySnapshotId: displaced[current++]!.id }));
    const api = {
      inspectAccountStorage: async () => ({ ...quota, snapshots: [remote], review: 'inventory' }),
      listCloudSaves: async () => ({ ...quota, folder, profileId, local: [local], remote: [remote], worlds: [] }),
      previewCloudSave: async (_instance: string, _profile: string, action: SaveAction) => ({
        ticket: action,
        action,
        folder,
        profileId,
        local,
        files: [{ name: 'player/slot.sav', bytes: 128 }],
        remote,
        roots: [{ id: 'selected', files: 1, bytes: 128 }],
        bytes: 640,
        sha256: remote.sha256,
        parents: [],
      }),
      applyCloudSave,
      readSnapshotHistory: async () => ({ snapshots: [...displaced, imported], issues: [] }),
      previewRestore: async (_game: string, id: string) => ({
        snapshot: displaced.find((snapshot) => snapshot.id === id) ?? imported,
        targets: [{ path: folder, files: 1, bytes: 128 }],
        currentSaves: {},
        review,
      }),
      restoreSnapshot,
    } as unknown as CloudProps['api'];
    const confirm = () =>
      act(async () => window.document.querySelector<import('happy-dom').HTMLElement>('[role="checkbox"]')!.click());
    await act(async () =>
      root.render(
        <>
          <StorageInventory api={api} />
          <CloudPanel
            api={api}
            instance={game}
            instances={[game]}
            accountId="account"
            refresh={() => {}}
            openGame={() => {}}
          />
        </>,
      ),
    );
    await click('Show all backups');
    expect(text()).toContain('1 backup · 256 B counted');
    expect(text()).toContain('640 B in backups');
    expect(text()).toContain('1 of 128 slots used');
    expect(text()).toContain('Backup made');
    expect(text()).toContain('Upload started');
    expect(text()).toContain('Device 123456789abc');
    expect(text()).toContain('Local game');
    expect(text()).toContain('Generation 4');
    const verification = window.document.querySelector('details');
    expect(verification?.open).toBeFalse();
    expect(verification?.textContent).toContain(profileId);
    await click('Review upload');
    expect(text()).toContain(folder);
    expect(text()).toContain('player/slot.sav');
    expect(button('Upload backup')?.disabled).toBeTrue();
    await confirm();
    await click('Upload backup');
    expect(applyCloudSave).toHaveBeenCalledWith('upload', null, true);
    await click('Review download');
    expect(button('Download to Save history')?.disabled).toBeTrue();
    await confirm();
    await click('Download to Save history');
    expect(text()).toContain('Live saves are unchanged.');
    await click('Preview restore');
    expect(text()).toContain(folder);
    expect(restoreSnapshot).not.toHaveBeenCalled();
    await click('Restore this backup');
    expect(restoreSnapshot).toHaveBeenCalledWith(game.id, imported.id, undefined, review);
    await click('Review download');
    await confirm();
    await click('Download to Save history');
    await click('Preview restore');
    await click('Restore this backup');
    await click('Preview replaced saves');
    expect(text()).toContain('Before restore');
    await click('Cancel');
    displaced.pop();
    await click('Preview replaced saves');
    expect(text()).toContain('previous saves is unavailable');
    expect(restoreSnapshot).toHaveBeenCalledTimes(2);
  }));
