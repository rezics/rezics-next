import { bundledSurfaces, type Snapshot, type WorkbenchSurface } from '@rezics/launcher-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { LibraryApp } from '../../renderer/main';
import { presetFixture } from './presets.fixture';
import { interruptedJournal } from './journal.fixture';
import { libraryFor, journalsFor } from '../../renderer/stories/library';
import { withDesktop } from '../../renderer/stories/desktop';

const readingView: WorkbenchSurface = {
  id: 'example.reader/checkpoint',
  extension: 'example.reader',
  game: 'rezics.visual-novel',
  slot: 'overview',
  mode: 'replace',
  title: 'Reading and saves',
  blocks: [
    { kind: 'widget', id: 'visual-novel.progress' },
    { kind: 'open', slot: 'saves' },
  ],
};

const meta = {
  title: 'Visual novels/Edition',
  component: LibraryApp,
  args: { development: false },
  beforeEach: withDesktop('returning', () => ({
    workbenchContext: async (id) => ({
      libraries: [],
      commands: [],
      views: [],
      games: [],
      loaders: [],
      surfaces: id === 'game-night-train' ? [...bundledSurfaces, readingView] : bundledSurfaces,
    }),
  })),
  parameters: {
    docs: {
      description: {
        component:
          'Switch Overview view to Reading and saves. The example extension changes navigation while the desktop fixture keeps the same private journal.',
      },
    },
  },
} satisfies Meta<typeof LibraryApp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReadingAndSaves: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^Night Train/ }))[0]!);
    await expect(await canvas.findByRole('region', { name: 'Reading progress' })).toHaveTextContent('1/3 routes');
  },
};

export const SwitchEdition: Story = {
  play: async (context) => {
    await ReadingAndSaves.play!(context);
    const { canvas, userEvent } = context;
    await userEvent.click(await canvas.findByRole('button', { name: /Change setup · Coastal edition/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Switch to direct' }));
    await expect(canvas.getByRole('button', { name: 'Play' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Use direct launch' }));
    await expect(await canvas.findByRole('button', { name: 'Change setup · Direct launch' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Select preset' }));
  },
};

export const MissingTranslation: Story = {
  beforeEach: withDesktop('returning', () => presetFixture(true)),
  play: async (context) => {
    await ReadingAndSaves.play!(context);
    const { canvas } = context;
    await expect(await canvas.findByRole('button', { name: /Review Coastal edition/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Play' })).toBeDisabled();
  },
};

export const EditMissingTranslation: Story = {
  ...MissingTranslation,
  play: async (context) => {
    await MissingTranslation.play!(context);
    const { canvas, userEvent } = context;
    await userEvent.click(canvas.getByRole('button', { name: /Review Coastal edition/ }));
    await userEvent.click(await canvas.findByRole('button', { name: /Edit active preset · Coastal edition/ }));
    await expect(canvas.getByLabelText('Preset name')).toHaveValue('Coastal edition');
  },
};

export const RetrySetup: Story = {
  beforeEach: withDesktop('returning', () => {
    const api = presetFixture();
    let first = true;
    return {
      ...api,
      async readVisualNovelPresets(id) {
        if (first) {
          first = false;
          throw new Error('The preset file is temporarily unavailable.');
        }
        return api.readVisualNovelPresets(id);
      },
    };
  }),
  play: async (context) => {
    await ReadingAndSaves.play!(context);
    const { canvas, userEvent } = context;
    await userEvent.click(await canvas.findByRole('button', { name: 'Review Launch presets' }));
    await expect(canvas.getByRole('button', { name: 'Play' })).toBeDisabled();
  },
};

export const ReturnToTwoEditions: Story = {
  beforeEach: withDesktop('copies', () => {
    const collection = libraryFor('copies');
    const second = collection.instances.find((game) => game.id === 'game-night-train-archive')!;
    second.installSource = { platform: 'steam' };
    collection.lastPlayed['game-night-train'] = Date.UTC(2026, 4, 13, 11, 0);
    const journals = journalsFor(collection, false);
    const ready = journals.updateVisualNovelJournal(
      second.id,
      {
        status: 'reading',
        rating: null,
        notes: 'Station platform',
        routes: [
          { name: 'Station', completed: true },
          { name: 'Ticket office', completed: true },
        ],
      },
      '1',
    );
    return {
      ...journals,
      async readGameLibrary() {
        await ready;
        return structuredClone(collection);
      },
      async readSnapshotHistory(id) {
        const label =
          id === second.id ? 'Platform · Steam' : id === 'game-night-train' ? 'Harbor · Standalone' : undefined;
        return {
          issues: [],
          snapshots: label
            ? [{ id: 'checkpoint', createdAt: '2026-05-12T10:00:00Z', label, files: 3, bytes: 500 }]
            : [],
        };
      },
    };
  }),
  play: async ({ canvas, userEvent }) => {
    const games = within(await canvas.findByRole('list', { name: 'Installed games' }));
    await expect(await games.findByRole('button', { name: /^Night Train Standalone/ })).toBeVisible();
    await expect(games.getByRole('button', { name: /^Night Train Steam/ })).toBeVisible();
    await userEvent.click(await canvas.findByRole('button', { name: 'Collections' }));
    await userEvent.click(await canvas.findByRole('button', { name: /^Visual novels collection/ }));
    await expect(await canvas.findByRole('button', { name: 'Reading 2' })).toBeVisible();
    await expect(await canvas.findByRole('button', { name: /^Continue Night Train · Steam/ })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Completed 1' }));
    await expect(canvas.queryAllByRole('button', { name: /^Continue Night Train/ })).toHaveLength(0);
    await userEvent.click(canvas.getByRole('button', { name: 'Clear filters' }));
    await expect(await canvas.findByRole('button', { name: /^Continue Night Train · Standalone/ })).toBeVisible();
  },
};

export const MovedInstallation: Story = {
  beforeEach: withDesktop('returning', () => {
    const game = libraryFor('returning').instances.find((game) => game.id === 'game-night-train')!;
    const old = 'D:/Novels/Night Train';
    const next = 'E:/Games/Night Train';
    let executable = old + '/story.exe';
    let saves: string | undefined = old + '/game/saves';
    let revision = '1';
    return {
      async readVisualNovelPresets() {
        const moved = executable.startsWith(next);
        return {
          revision,
          ...(saves && { saveDirectory: saves }),
          direct: { executable, workingDirectory: moved ? next : old },
          active: null,
          damaged: false,
          presets: [],
          ...(!moved && { directIssue: 'Choose an existing game executable with permission to run.' }),
          ...(saves?.startsWith(old) && { saveIssue: 'The selected save folder is unavailable.' }),
        };
      },
      async readVisualNovelSettings() {
        return {
          name: game.name,
          installSource: { platform: 'standalone' },
          executable,
          ...(saves && { saveDirectory: saves }),
          revision,
          metadata: executable.startsWith(old) ? null : { title: game.name, engine: 'renpy', version: '1.2' },
        };
      },
      pickPath: async (field) =>
        field === 'executable' ? next + '/story.exe' : field === 'saveDirectory' ? next + '/game/saves' : null,
      async updateVisualNovelSettings(id, patch, expected) {
        if (id !== game.id || revision !== expected) throw new Error('Review this installation again.');
        executable = patch.executable ?? executable;
        if (patch.saveDirectory !== undefined) saves = patch.saveDirectory ?? undefined;
        revision = String(Number(revision) + 1);
        return game;
      },
    };
  }),
  play: async (context) => {
    await ReadingAndSaves.play!(context);
    const { canvas } = context;
    await expect(await canvas.findByRole('button', { name: 'Locate game' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Play' })).toBeDisabled();
  },
};

function sharedBackups(scenario: 'shared' | 'moved' | 'preset' | 'repeat' = 'shared') {
  return withDesktop('copies', () => {
    const library = structuredClone(libraryFor('copies'));
    const other = library.instances.find((game) => game.id === 'game-night-train-archive')!;
    other.installSource = { platform: 'steam' };
    const path = 'D:/Shared/Night Train/saves';
    const presets = presetFixture();
    const afterPlay = scenario === 'preset';
    const snapshots: Snapshot[] = afterPlay
      ? [
          {
            id: 'translation',
            label: 'Automatic backup',
            createdAt: '2026-05-13T20:21:00Z',
            files: 3,
            bytes: 500,
            visualNovelSession: {
              kind: 'preset',
              id: 'fede4729-ec74-4817-a80b-f68167671e50',
              label: 'Coastal edition',
              language: 'English',
              patch: 'Harbor 1.3',
            },
          },
          {
            id: 'original',
            label: 'Automatic backup',
            createdAt: '2026-05-13T20:11:00Z',
            files: 3,
            bytes: 500,
            visualNovelSession: { kind: 'direct' },
          },
        ]
      : [{ id: 'chapter', label: 'Harbor · Standalone', createdAt: '2026-05-12T10:00:00Z', files: 3, bytes: 500 }];
    let current = scenario === 'repeat' ? { files: 3, bytes: 500 } : { files: 5, bytes: 830 };
    let sequence = 0;
    // Equal file totals can belong to different scenes. Only the mock host knows the contents.
    let liveScene = 'pier';
    const scenes = new Map(snapshots.map(({ id }) => [id, id]));
    function revision(id: string) {
      return JSON.stringify([id, scenes.get(id), liveScene, sequence]);
    }
    return {
      async editVisualNovelPresets(id, change, revision) {
        return { ...(await presets.editVisualNovelPresets(id, change, revision)), saveDirectory: path };
      },
      readGameLibrary: async () => structuredClone(library),
      readVisualNovelPresets: async (id) => ({ ...(await presets.readVisualNovelPresets(id)), saveDirectory: path }),
      async readVisualNovelSettings(id) {
        const game = library.instances.find((entry) => entry.id === id)!;
        return {
          name: game.name,
          ...(game.installSource && { installSource: game.installSource }),
          revision: '1',
          executable: 'D:/Novels/' + id + '/story.exe',
          saveDirectory: path,
          metadata: null,
        };
      },
      readSnapshotHistory: async (id) => ({ snapshots: id === 'game-night-train' ? [...snapshots] : [], issues: [] }),
      async setSnapshotPinned(_, id, pinned) {
        snapshots.find((row) => row.id === id)!.pinned = pinned;
      },
      async deleteSnapshot(_, id) {
        const index = snapshots.findIndex((row) => row.id === id);
        if (index >= 0) snapshots.splice(index, 1);
      },
      previewRestore: async (_, id, requested) => {
        const moved = scenario === 'moved' && id === 'chapter';
        const choices = requested ?? (moved ? [] : [{ sourceId: 'selected' as const, targetId: 'selected' as const }]);
        const snapshot = snapshots.find((row) => row.id === id);
        if (!snapshot) throw new Error('Backup unavailable.');
        const selected = choices[0]?.targetId === 'selected';
        return {
          snapshot,
          targets: selected
            ? [
                {
                  path,
                  files: snapshot.files,
                  bytes: snapshot.bytes,
                  sharedWith: [{ id: other.id, name: other.name, installSource: other.installSource!, path }],
                },
              ]
            : [],
          currentSaves: selected ? { [path]: current } : {},
          visualNovel: {
            sources: [
              {
                id: 'selected',
                files: snapshot.files,
                bytes: snapshot.bytes,
                ...(moved && { changedLocation: true as const }),
              },
            ],
            destinations: [{ id: 'selected', path }],
            choices,
          },
          ...(selected && { review: { revision: revision(id), choices } }),
        };
      },
      restoreSnapshot: async (_, id, _risk, review) => {
        if (!review.confirmShared || review.revision !== revision(id)) throw new Error('Review shared saves again.');
        const snapshot = snapshots.find((row) => row.id === id);
        if (!snapshot) throw new Error('Backup unavailable.');
        // Same timestamp, matching ends and descending IDs put the second recovery below the first.
        sequence++;
        const recoveryId = 'snapshot-2c064129-98b3-453c-9642-' + (200000 - sequence) + '46ad19';
        scenes.set(recoveryId, liveScene);
        liveScene = scenes.get(id)!;
        snapshots.push({
          id: recoveryId,
          label: 'Before restore',
          createdAt: '2026-05-14T10:00:00Z',
          ...current,
        });
        snapshots.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
        current = { files: snapshot.files, bytes: snapshot.bytes };
        return { recoverySnapshotId: recoveryId };
      },
    };
  });
}

export const BackupBySetup: Story = {
  beforeEach: sharedBackups('preset'),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^Night Train/ }))[0]!);
    await userEvent.click(await canvas.findByRole('tab', { name: /^(Saves|存档|存檔)$/ }));
    await expect(
      await canvas.findByText(/Automatic backup · Coastal edition · English · (Patch|补丁|修補程式) Harbor 1.3/),
    ).toBeVisible();
    await expect(await canvas.findByText(/Automatic backup · (Direct launch|直接启动|直接啟動)/)).toBeVisible();
  },
};

export const MovedSaveFolder: Story = {
  beforeEach: sharedBackups('moved'),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^Night Train/ }))[0]!);
    await userEvent.click(await canvas.findByRole('tab', { name: /^(Saves|存档|存檔)$/ }));
    await userEvent.click(await canvas.findByRole('button', { name: /^(Preview restore|预览恢复|預覽還原)$/ }));
    await expect(
      await canvas.findByRole('combobox', {
        name: /^(Manually selected folder destination|手动指定的文件夹 · 恢复位置|手動指定的資料夾 · 還原位置)$/,
      }),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: /^(Restore this backup|恢复此备份|還原此備份)$/ })).toBeDisabled();
  },
};

export const SharedSaves: Story = {
  beforeEach: sharedBackups(),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^Night Train/ }))[0]!);
    await userEvent.click(await canvas.findByRole('tab', { name: /^(Saves|存档|存檔)$/ }));
    await userEvent.click(await canvas.findByRole('button', { name: /^(Preview restore|预览恢复|預覽還原)$/ }));
    await expect(
      await canvas.findByRole('button', { name: /^(Restore shared saves|恢复共享存档|還原共用存檔)$/ }),
    ).toBeDisabled();
  },
};

export const RepeatedRestore: Story = {
  beforeEach: sharedBackups('repeat'),
  parameters: {
    docs: {
      description: {
        story:
          'Restore Harbor, then its Before restore backup. Both recovery copies have the same timestamp, size and file count. The second restore displaced Harbor.',
      },
    },
  },
  play: async (context) => {
    await SharedSaves.play!(context);
    const { canvas, userEvent } = context;
    await userEvent.click(canvas.getByRole('checkbox', { name: /I understand|我明白|我瞭解/ }));
    await userEvent.click(canvas.getByRole('button', { name: /^(Restore shared saves|恢复共享存档|還原共用存檔)$/ }));
    const copy = await canvas.findByText('Before restore', { selector: 'bdi' });
    await userEvent.click(
      within(copy.closest('li')!).getByRole('button', { name: /^(Preview restore|预览恢复|預覽還原)$/ }),
    );
    await userEvent.click(await canvas.findByRole('checkbox', { name: /I understand|我明白|我瞭解/ }));
    await userEvent.click(canvas.getByRole('button', { name: /^(Restore shared saves|恢复共享存档|還原共用存檔)$/ }));
    await expect(
      await canvas.findByRole('button', { name: /^(Preview replaced saves|预览被替换的存档|預覽被取代的存檔)$/ }),
    ).toBeEnabled();
  },
};

export const FailedPreset: Story = {
  beforeEach: withDesktop('returning', () => {
    const presets = presetFixture(false, 1);
    let attempt = { state: 'failed' as const, exitCode: 23, finishedAt: Date.parse('2026-06-08T12:00:00Z') };
    const listeners = new Set<(id: string) => void>();
    let retried = false;
    const id = 'game-night-train';
    const initial = presets.readVisualNovelPresets(id).then((value) => ({ presetId: value.active }));
    return {
      ...presets,
      async readLastLaunchFailure(instance) {
        return instance === id && !retried ? { ...attempt, visualNovelSetup: await initial, action: 'none' } : null;
      },
      async readLaunchReport(instance) {
        if (instance !== id) return null;
        const report = { signal: null, output: '', truncated: false };
        if (!retried)
          return {
            ...report,
            ...attempt,
            outputSuppressed: 'launch-arguments' as const,
            visualNovelSetup: await initial,
            terminalSummaries: [attempt],
          };
        const latest = { state: 'exited' as const, exitCode: 0, finishedAt: Date.now() };
        return {
          ...report,
          ...latest,
          visualNovelSetup: { presetId: null },
          terminalSummaries: [latest, attempt],
        };
      },
      onLaunchReportChanged(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      async launch(instance, _tracking, revision) {
        const selected = await presets.readVisualNovelPresets(instance);
        if (instance !== id || selected.revision !== revision) throw Error('Review the selected setup.');
        retried = !selected.active;
        if (!retried) attempt = { ...attempt, finishedAt: Date.now() };
        for (const listener of listeners) listener(instance);
        return {
          sessionId: 'simulation',
          instanceId: instance,
          title: 'Night Train',
          pid: 123,
          startedAt: Date.now(),
          destinations: [],
        };
      },
    };
  }),
  play: async (context) => {
    await ReadingAndSaves.play!(context);
    await expect(await context.canvas.findByRole('region', { name: 'Last launch failure' })).toHaveTextContent(
      'Coastal edition',
    );
  },
};

export const MissingPresetAtPlay: Story = {
  beforeEach: withDesktop('returning', () => {
    const presets = presetFixture();
    const id = 'game-night-train';
    const summary = 'Check the executable and working folder for this preset.';
    const previous = { state: 'exited' as const, exitCode: 0, finishedAt: Date.parse('2026-06-08T12:00:00Z') };
    const failure = {
      state: 'failed' as const,
      exitCode: null,
      issue: 'executable' as const,
      finishedAt: previous.finishedAt + 60000,
    };
    let failedSetup: string | undefined;
    let retried = false;
    const read: typeof presets.readVisualNovelPresets = async (instance) => {
      const current = await presets.readVisualNovelPresets(instance);
      return {
        ...current,
        presets: current.presets.map((preset) => (preset.id === failedSetup ? { ...preset, issue: summary } : preset)),
      };
    };
    return {
      readVisualNovelPresets: read,
      async editVisualNovelPresets(instance, change, revision) {
        await presets.editVisualNovelPresets(instance, change, revision);
        return read(instance);
      },
      async readLastLaunchFailure(instance) {
        return instance === id && failedSetup && !retried
          ? { ...failure, action: 'presets', visualNovelSetup: { presetId: failedSetup } }
          : null;
      },
      async readLaunchReport(instance) {
        if (instance !== id) return null;
        const report = { signal: null, output: '', truncated: false };
        if (failedSetup && !retried)
          return {
            ...report,
            state: failure.state,
            exitCode: null,
            issue: { kind: 'executable', action: 'presets', summary },
            visualNovelSetup: { presetId: failedSetup },
            terminalSummaries: [failure, previous],
          };
        return {
          ...report,
          state: previous.state,
          exitCode: 0,
          visualNovelSetup: { presetId: null },
          terminalSummaries: retried ? [{ ...previous, finishedAt: failure.finishedAt + 60000 }, failure] : [previous],
        };
      },
      async launch(instance, _tracking, revision) {
        const current = await presets.readVisualNovelPresets(instance);
        if (id !== instance || current.revision !== revision) throw Error('Review the setup first.');
        if (current.active) {
          failedSetup = current.active;
          throw Error(summary);
        }
        retried = true;
        return {
          sessionId: 'simulation',
          instanceId: id,
          title: 'Night Train',
          pid: 123,
          startedAt: Date.now(),
          destinations: [],
        };
      },
    };
  }),
  play: async (context) => {
    await ReadingAndSaves.play!(context);
    await context.userEvent.click(await context.canvas.findByRole('button', { name: 'Play' }));
    await expect(await context.canvas.findByRole('button', { name: /Review Coastal edition/ })).toBeVisible();
  },
};

export const InterruptedJournal: Story = {
  beforeEach: withDesktop('copies', interruptedJournal),
  parameters: {
    docs: {
      description: {
        story:
          'Open the Reading copy of Night Train. Write a note and switch to Saves. Return and save, then try Library while waiting. The first save fails. Retry, review an import and compare the other installation.',
      },
    },
  },
};
