import { defaultTransfers } from '../shared/task-hub';

import { navigateController, type ControllerAction } from '@rezics/ui/hooks/controller-navigation';
import { expect, waitFor, within } from 'storybook/test';
import type { Snapshot } from '@rezics/launcher-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { DesktopApi } from '../shared/desktop';
import type { TaskSnapshot } from '../shared/task-hub';
import { LibraryApp } from './main';
import { withDesktop } from './stories/desktop';

const meta = {
  title: 'Library/Save history',
  component: LibraryApp,
  args: { development: false },
} satisfies Meta<typeof LibraryApp>;
export default meta;

function interrupted(): Partial<DesktopApi> {
  const instanceId = 'game-river';
  const world = 'NorthRidgeObservatoryAndRailwayExpansion';
  const root = 'D:/Games/River valley/.minecraft/saves';
  const minecraft = { version: '1.21.1', loader: 'fabric' as const, loaderVersion: '0.16.10', mods: [] };
  const river: Snapshot = {
    id: 'snapshot-22a78fa9-775d-4717-afcb-f8740d11cb21',
    createdAt: '2026-05-14T10:30:00Z',
    label: 'Before the flood',
    selection: { kind: 'world', id: world },
    files: 87,
    bytes: 15200000,
    minecraft,
  };
  const snapshots: Snapshot[] = [
    {
      ...river,
      id: 'recovery',
      label: 'Before restore',
      createdAt: '2026-05-15T13:00:00Z',
      files: 121,
      bytes: 21400000,
    },
    river,
    { ...river, id: 'snapshot-22a78fa9-775d-4717-afcb-f8740d11cb22' },
    { id: 'all', createdAt: '2026-05-13T08:00:00Z', files: 190, bytes: 35500000, minecraft },
  ];
  const worlds = [{ id: world, name: world }];
  function addSnapshot(label?: string, selection?: Snapshot['selection']) {
    const snapshot = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      minecraft,
      ...current,
      ...(label && { label }),
      ...(selection && { selection }),
    };
    snapshots.unshift(snapshot);
    return snapshot;
  }
  const hub: TaskSnapshot = {
    revision: 1,
    transfers: defaultTransfers,
    gameDownloadsRevision: 0,
    persistent: true,
    tasks: [
      { id: 'original', instanceId, kind: 'restore', state: 'interrupted', updatedAt: Date.UTC(2026, 4, 15, 13) },
    ],
  };
  const listeners = new Set<Parameters<DesktopApi['onTasksChanged']>[0]>();
  function publish() {
    hub.revision++;
    for (const listener of listeners) listener(structuredClone(hub));
  }
  let conflict = true;
  let current = { files: 121, bytes: 21400000 };
  function find(id: string) {
    const backup = snapshots.find((item) => item.id === id);
    if (!backup) throw new Error('Backup unavailable.');
    return backup;
  }
  return {
    readTasks: async () => structuredClone(hub),
    onTasksChanged(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async dismissTask(id) {
      hub.tasks = hub.tasks.filter((task) => task.id !== id);
      publish();
    },
    listMinecraftWorlds: async (id) => (id === instanceId ? structuredClone(worlds) : []),
    previewMinecraftWorld: async () => ({
      token: 'world-preview',
      world: { name: 'Summit Ridge', files: 142, bytes: 27000000, minecraftVersion: '1.21.5' },
      versionRisk: { worldVersion: '1.21.5', targetVersion: minecraft.version },
    }),
    discardMinecraftWorldPreview: async () => {},
    async importMinecraftWorld(_, name, confirmed) {
      if (!confirmed)
        throw new Error('This world was saved by a newer Minecraft release. Open the preview and confirm the import.');
      if (worlds.some((item) => item.id === name))
        throw new Error('This instance already has a folder or file with that world name. Choose another name.');
      const imported = { id: name, name };
      worlds.push(imported);
      return imported;
    },
    exportMinecraftWorldArchive: async (_, name) => 'D:/Backups/' + name + '.zip',
    createSnapshot: async (_, label, selection) => addSnapshot(label, selection),
    importSnapshot: async () => addSnapshot('North Ridge', river.selection),
    exportSnapshot: async (_, id) => 'D:/Backups/' + id,
    readSnapshotHistory: async (id) =>
      id === instanceId
        ? structuredClone({ snapshots, issues: [{ id: '2026-05-12-0900', reason: 'invalid-metadata' as const }] })
        : { snapshots: [], issues: [] },
    async setSnapshotPinned(_, id, pinned) {
      find(id).pinned = pinned;
    },
    async deleteSnapshot(_, id) {
      snapshots.splice(snapshots.indexOf(find(id)), 1);
    },
    async previewRestore(_, id) {
      const snapshot = find(id);
      const path = snapshot.selection ? root + '/' + snapshot.selection.id : root;
      return {
        snapshot,
        targets: [{ path, files: snapshot.files, bytes: snapshot.bytes }],
        currentSaves: { [path]: current },
        review: { revision: String(hub.revision) },
        ...(id === river.id && {
          minecraftVersionRisk: { source: 'world' as const, backupVersion: '1.21.5', targetVersion: minecraft.version },
        }),
      };
    },
    async restoreSnapshot(_, id) {
      const snapshot = find(id);
      const failed = conflict;
      const updatedAt = Date.now();
      hub.tasks.unshift({
        id: String(updatedAt),
        instanceId,
        kind: 'restore',
        state: failed ? 'failed' : 'completed',
        ...(!failed && { recoverySnapshotId: String(updatedAt) }),
        updatedAt,
      });
      publish();
      if (conflict) {
        conflict = false;
        current = { files: 124, bytes: 22600000 };
        throw new Error(
          'The save destinations changed or the reviewed contents no longer match. Preview this backup again before restoring.',
        );
      }
      snapshots.unshift({
        ...snapshot,
        ...current,
        id: String(updatedAt),
        createdAt: new Date(updatedAt).toISOString(),
        label: 'Before restore',
        pinned: false,
        minecraft,
      });
      current = { files: snapshot.files, bytes: snapshot.bytes };
      return { recoverySnapshotId: String(updatedAt) };
    },
  };
}

export const CompletedRestore: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', () => {
    const desktop = interrupted();
    return {
      ...desktop,
      async readTasks() {
        const hub = await desktop.readTasks!();
        hub.tasks.unshift({
          id: 'finished',
          instanceId: 'game-river',
          kind: 'restore',
          state: 'completed',
          recoverySnapshotId: 'recovery',
          updatedAt: Date.UTC(2026, 4, 15, 14),
        });
        return hub;
      },
    };
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^(Task Hub|任务中心|工作中心)$/ }));
  },
};

export const InterruptedRestore: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', interrupted),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^(Task Hub|任务中心|工作中心)$/ }));
  },
};

export const NewerWorld: StoryObj<typeof meta> = {
  beforeEach: withDesktop('returning', interrupted),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^(Task Hub|任务中心|工作中心)$/ }));
    await userEvent.click(await canvas.findByRole('button', { name: /^(Save history|存档历史|存檔紀錄)$/ }));
    await userEvent.click(
      await canvas.findByRole('button', { name: /^(Preview world ZIP|预览世界 ZIP 文件|預覽世界 ZIP 檔案)$/ }),
    );
    await expect(await canvas.findByRole('button', { name: /^(Import world|导入世界|匯入世界)$/ })).toBeDisabled();
  },
};

export const ControllerRestore: StoryObj<typeof meta> = {
  tags: ['interaction'],
  beforeEach: async () => {
    const cleanup = withDesktop('returning', interrupted)();
    await window.library.updateOverlayPreferences({ controller: { primary: 'east', large: true, overlay: false } });
    return cleanup;
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^(Task Hub|任务中心|工作中心)$/ }));
    const { controller } = await window.library.overlayPreferences();
    const primary = controller?.primary ?? 'south';
    const act = (action: ControllerAction) => navigateController(action, { primary, back: () => {} });
    function moveTo(button: HTMLElement) {
      for (let n = 0; n < 30 && button !== document.activeElement; n++) act('down');
      expect(button).toHaveFocus();
      act(primary);
    }
    moveTo(await canvas.findByRole('button', { name: /^(Save history|存档历史|存檔紀錄)$/ }));
    for (let attempt = 0; attempt < 2; attempt++) {
      // Cross the closed disclosure and select one of two otherwise identical rows.
      const selected = await canvas.findByRole('button', { name: /^(Preview restore|预览恢复|預覽還原).*11cb21$/ });
      const reference = selected.getAttribute('aria-label')!.split(' · ')[1]!;
      moveTo(selected);
      const name = /^(Restore this backup|恢复此备份|還原此備份)$/;
      const restore = await canvas.findByRole('button', { name });
      await waitFor(() => expect(restore).toBeEnabled());
      moveTo(restore);
      const dialog = await within(document.body).findByRole('alertdialog');
      await expect(dialog).toHaveTextContent(reference);
      const cancel = within(dialog).getByRole('button', { name: /^(Cancel|取消)$/ });
      await waitFor(() => expect(cancel).toHaveFocus());
      moveTo(within(dialog).getByRole('button', { name }));
      if (attempt === 0)
        await canvas.findByText(
          /The save destinations changed|存档位置或已确认的内容已变更|存檔位置或已確認的內容已變更/,
        );
    }
    await expect(await canvas.findByText(/^(Backup restored\.|已恢复备份。|已還原備份。)$/)).toBeVisible();
  },
};
