import {
  bundledSurfaces,
  surfaceSource,
  minecraftDownloadSummary,
  type InstalledPackage,
  type MinecraftDownloadSource,
  type MinecraftPreparation,
  type LaunchReport,
  type WorkbenchSurface,
} from '@rezics/launcher-contract';
import type { DesktopApi } from '../../shared/desktop';
import { expect, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { marketplaceExamples } from '../../shared/marketplace';
import { surfaceKey } from '../../renderer/surface-choice';
import { libraryFor } from '../../renderer/stories/library';
import { LibraryApp } from '../../renderer/main';
import { withDesktop } from '../../renderer/stories/desktop';
import { modBrowserFixture } from './mod-browser.fixture';

const meta = {
  title: 'Minecraft Java/Instance',
  component: LibraryApp,
  args: { development: false },
  beforeEach: withDesktop('returning', () => ({
    listMinecraftVersions: async () => [{ id: '1.21.4', latest: true }, { id: '1.21.1' }],
    listFabricVersions: async () => [
      { id: '0.16.14', stable: true },
      { id: '0.16.10', stable: true },
    ],
    listForgeVersions: async () => [],
    listNeoForgeVersions: async () => [],
    readMinecraftInPlaceUpgradeBlocker: async () => 'mods',
    previewMinecraftWorldCopy: async () => null,
  })),
  parameters: {
    docs: {
      description: {
        component:
          'Review versions and installed files for a Fabric instance. The release catalogue, mod manifests and file changes are simulated.',
      },
    },
  },
} satisfies Meta<typeof LibraryApp>;

export default meta;
type Story = StoryObj<typeof meta>;

function downloadFixture(initial?: MinecraftPreparation, onRepaired?: () => void): Partial<DesktopApi> {
  let source: MinecraftDownloadSource = 'bmclapi';
  const listeners = new Set<(attempt: MinecraftPreparation) => void>();
  const repaired: MinecraftPreparation = {
    id: 'last-repair',
    instanceId: 'game-river',
    mode: 'repair',
    state: 'ready',
    phase: 'verify',
    downloads: {
      ...minecraftDownloadSummary('bmclapi'),
      cached: 5601,
      bmclapi: 7,
      official: 2,
      mavenCentral: 1,
      mirrorAttempts: 10,
      mirrorFallbacks: 3,
      mirrorMismatches: 1,
    },
    updatedAt: Date.UTC(2026, 4, 12),
    cancellable: false,
  };
  let attempt = initial ?? repaired;
  function publish(next: MinecraftPreparation) {
    attempt = next;
    for (const update of listeners) update(next);
    return next;
  }
  return {
    readMinecraftDownloadSource: async () => source,
    setMinecraftDownloadSource: async (choice) => (source = choice),
    readMinecraftPreparation: async (id) => (id === attempt.instanceId ? attempt : null),
    onMinecraftPreparation: (update) => {
      listeners.add(update);
      return () => listeners.delete(update);
    },
    startMinecraftPreparation: async (instanceId, mode) => {
      if (instanceId !== repaired.instanceId || mode !== 'repair')
        throw Error('This example only repairs River valley.');
      const downloads =
        source === 'bmclapi'
          ? { ...repaired.downloads, cached: 3158 }
          : { ...minecraftDownloadSummary(source), cached: 3158, official: 10 };
      const job = publish({
        id: crypto.randomUUID(),
        instanceId,
        mode,
        state: 'running',
        phase: 'assets',
        downloads,
        progress: { completed: 3104, total: 5547 },
        updatedAt: Date.now(),
        cancellable: true,
      });
      window.setTimeout(() => {
        if (attempt !== job || !listeners.size) return;
        onRepaired?.();
        publish({
          ...repaired,
          id: job.id,
          instanceId,
          mode,
          updatedAt: Date.now(),
          downloads: { ...downloads, cached: 5601 },
        });
      }, 6000);
      return job;
    },
    cancelMinecraftPreparation: async (id, token) => {
      if (attempt.instanceId !== id || attempt.id !== token || !attempt.cancellable) return attempt;
      return publish({ ...attempt, state: 'cancelled', cancellable: false, updatedAt: Date.now() });
    },
  };
}

export const DownloadSources: Story = {
  beforeEach: withDesktop('returning', downloadFixture),
  parameters: {
    docs: {
      description: {
        story:
          'Open the completed repair’s download details for mirror rejections and retry counts. Change the profile source or start another simulated repair and cancel it.',
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await expect(await canvas.findByText('Last repair · Ready')).toBeVisible();
  },
};

export const VersionAndLoader: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await userEvent.click(await canvas.findByRole('tab', { name: 'Version' }));
  },
};

export const KeepInstalledMods: Story = {
  play: async (context) => {
    await VersionAndLoader.play!(context);
    const { canvas, canvasElement, userEvent } = context;
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Load online versions' }));
    await userEvent.click(await canvas.findByRole('combobox', { name: 'Minecraft version' }));
    await userEvent.click(await page.findByRole('option', { name: /1\.21\.4/ }));
    await userEvent.click(await canvas.findByRole('combobox', { name: 'Fabric loader version' }));
    await userEvent.click(await page.findByRole('option', { name: /0\.16\.14/ }));
    await expect(await canvas.findByText(/This instance has mods/)).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Apply to this instance' })).toBeDisabled();
  },
};

function localFiles(returning = false): Partial<DesktopApi> {
  const changes = new Map<string, { revision: string; changedAt: number }>();
  const revisions = new Map<string, number>();
  if (returning) {
    revisions.set('game-river', 2);
    changes.set('game-river', { revision: 'game-river-2', changedAt: Date.parse('2026-05-14T18:30:00Z') });
  }
  const revisionOf = (id: string) => revisions.get(id) ?? 1;
  return {
    listInstalled: async () => [],
    readMinecraftModFolder: async (id) => {
      const revision = revisionOf(id);
      const enabled = revision % 2 === 0;
      return {
        ...(changes.has(id) && { lastChange: changes.get(id)! }),
        exists: true,
        duplicates: [],
        files: [
          {
            name: 'atlas.jar',
            title: 'Trail atlas',
            ids: ['atlas'],
            owner: 'pack',
            state: 'active',
            status: 'identified',
            version: '1.3',
            fabric: {
              requires: [
                {
                  id: 'map_core',
                  match: { name: 'bridge.jar' + (enabled ? '' : '.disabled'), version: '2.1', enabled },
                  versions: ['>=2.0', '1.9.3'],
                },
                { id: 'waypoints', versions: ['*'] },
              ],
              provides: [],
            },
          },
          {
            name: 'legacy.jar.disabled',
            title: 'Legacy maps',
            ids: ['legacy_maps'],
            owner: 'pack',
            state: 'disabled',
            status: 'identified',
            version: '1.7',
            fabric: { requires: [], provides: ['map_core'], requiredBy: ['atlas.jar'] },
          },
          {
            name: 'bridge.jar' + (enabled ? '' : '.disabled'),
            title: 'Map bridge',
            ids: ['map_bridge'],
            owner: 'manual',
            state: enabled ? 'active' : 'disabled',
            status: 'identified',
            version: '2.1',
            revision: id + '-' + revision,
            fabric: { requires: [], provides: ['map_core'], requiredBy: ['atlas.jar'] },
          },
        ],
      };
    },
    async setMinecraftManualModEnabled(id, _name, enabled, reviewed, undo) {
      const revision = revisionOf(id);
      if (id + '-' + revision !== reviewed) throw new Error('Rescan before changing this file.');
      if (undo && changes.get(id)?.revision !== reviewed) throw new Error('Rescan before undoing.');
      if (undo) changes.delete(id);
      else changes.set(id, { revision: id + '-' + (revision + 1), changedAt: Date.now() });
      revisions.set(id, revision + 1);
      return { name: 'bridge.jar' + (enabled ? '' : '.disabled'), enabled, revision: id + '-' + (revision + 1) };
    },
  };
}

function modLibrary(prepared: boolean) {
  const library = libraryFor('returning');
  library.instances = library.instances.map((game) =>
    game.id === 'game-cabin'
      ? { ...game, minecraft: { version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.10', prepared } }
      : game,
  );
  return library;
}

export const OlderModVersions: Story = {
  name: 'Find a stable release below 25 previews',
  beforeEach: () => {
    const close = withDesktop('returning', modBrowserFixture)();
    window.localStorage.setItem('rezics.library.mode', 'web');
    return close;
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await userEvent.click(await canvas.findByRole('tab', { name: 'Mods' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Find mods' }));
    const browser = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: /^Find mods for/ }),
    );
    const first = await browser.findByRole('button', { name: 'Versions for Trail atlas atlas1' });
    const second = browser.getByRole('button', { name: 'Versions for Trail atlas atlas2' });
    await userEvent.click(first);
    await userEvent.click(second);
    await expect(first).toHaveAttribute('aria-expanded', 'true');
    await expect(second).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(first);
    await expect(second).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(browser.getByRole('button', { name: 'Next projects' }));
    await userEvent.click(await browser.findByRole('button', { name: 'Versions for Trail atlas atlas26' }));
    const filter = await browser.findByRole('searchbox', { name: 'Filter versions for Trail atlas' });
    await expect(browser.getAllByRole('button', { name: /^Review release / })).toHaveLength(12);
    await userEvent.click(
      within(browser.getByRole('navigation', { name: 'Modrinth versions' })).getByRole('button', { name: 'Page 2' }),
    );
    await userEvent.keyboard('{PageDown}');
    await expect(browser.getByText('Stone bridges')).toBeVisible();
    await userEvent.keyboard('{PageUp}');
    await userEvent.click(browser.getByRole('button', { name: 'Stable releases only' }));
    await expect(browser.getByRole('button', { name: 'Review release 2.2' })).toBeEnabled();
    await expect(browser.queryByText('Beta')).toBeNull();
    await userEvent.type(filter, 'stone11');
    await expect(browser.getByRole('button', { name: 'Review release 1.1' })).toBeEnabled();
    await expect(browser.queryByText('River crossings')).toBeNull();
  },
};

export const LocalRequirements: Story = {
  beforeEach: withDesktop('returning', () => ({
    ...localFiles(),
    readGameLibrary: async () => modLibrary(true),
  })),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await userEvent.click(await canvas.findByRole('tab', { name: 'Mods' }));
    await expect(await canvas.findByText('Trail atlas')).toBeVisible();
  },
};

export const UndoAfterRestart: Story = {
  beforeEach: withDesktop('returning', () => localFiles(true)),
  play: async (context) => {
    await LocalRequirements.play!(context);
    const undo = await context.canvas.findByRole('button', { name: 'Undo' });
    await context.userEvent.click(undo);
    await expect(
      await within(context.canvasElement.ownerDocument.body).findByRole('button', { name: 'Disable file' }),
    ).toBeVisible();
  },
};

const shortcuts: WorkbenchSurface = {
  id: 'example.pack/shortcuts',
  extension: 'example.pack',
  game: 'rezics.minecraft',
  slot: 'mods',
  mode: 'replace',
  title: 'Pack shortcuts',
  blocks: [{ kind: 'open', slot: 'packs' }],
};

function failureFixture(damaged = false): Partial<DesktopApi> {
  const last = {
    finishedAt: Date.UTC(2026, 2, 7, 12, 24),
    state: 'failed',
    exitCode: damaged ? null : 1,
    issue: 'mods',
  } as const;
  let report: LaunchReport = {
    state: 'failed',
    exitCode: last.exitCode,
    signal: null,
    output: damaged ? '' : 'Incompatible mods found!',
    truncated: false,
    issue: {
      kind: 'mods',
      action: 'mods',
      summary: damaged
        ? 'Map bridge: its installed file is damaged. Open Mods to resolve it.'
        : 'Minecraft reported incompatible mods.',
    },
    terminalSummaries: [last, { finishedAt: last.finishedAt - 100000, state: 'exited', exitCode: 0 }],
  };
  const listeners = new Set<(id: string) => void>();
  let repaired = false;
  let attempts = 0;
  const bridge: InstalledPackage = {
    id: 'modrinth:bridge',
    title: 'Map bridge',
    version: '2.1',
    releaseId: 'bridge-21',
    enabled: true,
    source: 'modrinth',
    modDetails: {
      requires: [],
      conflicts: [],
      jarIds: ['bridge'],
      fileName: 'rezics-bridge.jar',
      integrity: { algorithm: 'sha512', digest: 'c4'.repeat(64), size: 8100 },
    },
  };
  return {
    ...(damaged
      ? ({
          listInstalled: async (id) =>
            id === 'game-river'
              ? [
                  {
                    id: 'modrinth:atlas',
                    title: 'Trail atlas',
                    source: 'modrinth',
                    version: '1.3',
                    enabled: true,
                    releaseId: 'atlas-13',
                    modDetails: {
                      requires: [{ id: bridge.id, releaseId: 'bridge-21' }],
                      conflicts: [],
                      jarIds: ['atlas'],
                      fileName: 'rezics-atlas.jar',
                      integrity: { algorithm: 'sha512', digest: 'e1'.repeat(64), size: 9150 },
                    },
                  },
                  repaired ? bridge : { ...bridge, fileIssue: 'damaged' },
                  {
                    id: 'local:legacy',
                    title: 'Legacy maps',
                    source: 'local',
                    version: '1.7',
                    enabled: false,
                    fileIssue: 'missing',
                    modDetails: {
                      requires: [],
                      conflicts: [],
                      jarIds: ['legacy'],
                      fileName: 'rezics-legacy.jar.disabled',
                      integrity: { algorithm: 'sha256', digest: 'd3'.repeat(32), size: 6094 },
                    },
                  },
                ]
              : [],
          readMinecraftModFolder: async (id) => ({
            exists: true,
            duplicates: [],
            files:
              id === 'game-river'
                ? [
                    {
                      name: 'rezics-atlas.jar',
                      owner: 'launcher',
                      state: 'active',
                      status: 'identified',
                      title: 'Trail atlas',
                      version: '1.3',
                      ids: ['atlas'],
                    },
                    repaired
                      ? {
                          name: 'rezics-bridge.jar',
                          owner: 'launcher',
                          state: 'active',
                          status: 'identified',
                          title: bridge.title,
                          version: bridge.version,
                          ids: ['bridge'],
                        }
                      : { name: 'rezics-bridge.jar', owner: 'launcher', state: 'active', status: 'unknown' },
                  ]
                : [],
          }),
          async repairMod(id, pkg, fromFile) {
            if (id !== 'game-river' || pkg !== bridge.id || !fromFile)
              throw Error('Choose the original JAR for Map bridge in River valley.');
            if (!attempts++)
              throw Error('Choose the exact original JAR. This file does not match the installed release’s digest.');
            repaired = true;
            return true;
          },
        } satisfies Partial<DesktopApi>)
      : localFiles()),
    workbenchContext: async (id) => ({
      libraries: [],
      commands: [],
      views: [],
      games: [],
      loaders: [],
      surfaces: id === 'game-river' ? [...bundledSurfaces, shortcuts] : bundledSurfaces,
    }),
    readLastLaunchFailure: async (id) =>
      id === 'game-river' && report.state === 'failed' ? { ...last, action: 'mods' } : null,
    readLaunchReport: async (id) => (id === 'game-river' ? report : null),
    onLaunchReportChanged(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async launch(id) {
      const startedAt = Date.now();
      if (id === 'game-river') {
        if (damaged && !repaired) throw Error(report.issue?.summary);
        report = {
          state: 'exited',
          exitCode: 0,
          signal: null,
          output: '',
          truncated: false,
          terminalSummaries: [
            { state: 'exited', exitCode: 0, finishedAt: startedAt },
            ...(report.terminalSummaries ?? []).slice(0, 1),
          ],
        };
        for (const notify of listeners) notify(id);
      }
      return {
        sessionId: 'simulation',
        instanceId: id,
        title: 'Simulated retry',
        startedAt,
        pid: 1203,
        destinations: [],
      };
    },
  };
}

const afterFailure = withDesktop('returning', () => failureFixture());

export const FailedLaunch: Story = {
  beforeEach: afterFailure,
  play: async ({ canvas, userEvent }) => {
    window.localStorage.setItem('rezics.library.surface.' + JSON.stringify(['game-river', 'mods']), shortcuts.id);
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await expect(await canvas.findByRole('button', { name: 'Open mods' })).toBeVisible();
  },
};

export const RepairWithCustomView: Story = {
  beforeEach: afterFailure,
  play: async (context) => {
    await FailedLaunch.play!(context);
    const { canvas, userEvent } = context;
    await userEvent.click(canvas.getByRole('button', { name: 'Open mods' }));
    await expect(await canvas.findByRole('heading', { name: /Mods for River valley/ })).toHaveFocus();
    await expect(await canvas.findByText('Trail atlas')).toBeVisible();
  },
};

export const OfflineModRepair: Story = {
  beforeEach: withDesktop('returning', () => failureFixture(true)),
  play: async (context) => {
    await FailedLaunch.play!(context);
    const { canvas, userEvent } = context;
    await userEvent.click(canvas.getByRole('button', { name: 'Open mods' }));
    await expect(await canvas.findByText('Map bridge')).toBeVisible();
  },
};

export const FirstModFolder: Story = {
  beforeEach: withDesktop('returning', () => {
    const manifest = marketplaceExamples.find(({ id }) => id === 'example.minecraft-workspace')!;
    const surface = manifest.contributes.surfaces!.find(({ slot }) => slot === 'mods')!;
    const owner = {
      manifest,
      source: { kind: 'file' as const, sha256: 'ac71'.repeat(16) },
      revision: 'installed',
      settings: {},
      enabled: true,
    };
    const source = surfaceSource(owner, surface, false);
    const recovery = failureFixture(true);
    return {
      ...recovery,
      listWorkbenchExtensions: async () => ({ extensions: [owner], favorites: [], safeMode: false, issues: [] }),
      readGameLibrary: async () => modLibrary(false),
      readMinecraftModFolder: async (id) =>
        id === 'game-cabin' ? { exists: false, files: [], duplicates: [] } : recovery.readMinecraftModFolder!(id),
      workbenchContext: async () => ({
        libraries: [],
        games: [],
        commands: [],
        views: [],
        loaders: [],
        surfaces: [...bundledSurfaces, { ...surface, id: source.id, extension: manifest.id }],
        surfaceSources: [source],
      }),
    };
  }),
  parameters: {
    docs: {
      description: {
        story:
          'Cabin build has no mods folder yet. Open Manage mods and switch to the installed River valley instance to inspect its damaged managed JAR. The field kit selection belongs to Cabin build.',
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    window.localStorage.setItem(surfaceKey('game-cabin', 'mods'), 'example.minecraft-workspace/files');
    await userEvent.click((await canvas.findAllByRole('button', { name: /^Cabin build/ }))[0]!);
    await userEvent.click(await canvas.findByRole('tab', { name: 'Mods' }));
    await expect(await canvas.findByText(/This instance has no mods folder/)).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Open mods folder' })).toBeDisabled();
  },
};

function failedVersion(copy: boolean): Partial<DesktopApi> {
  const current: MinecraftPreparation = {
    id: 'last-change',
    instanceId: 'game-river',
    mode: 'upgrade',
    state: 'failed',
    phase: 'version',
    downloads: minecraftDownloadSummary('official'),
    updatedAt: Date.UTC(2026, 4, 12),
    cancellable: false,
    selection: { version: '1.21.4', loader: 'vanilla' },
    upgradeMode: copy ? 'copy' : 'in-place',
    ...(copy && { worldIds: ['Valley', 'Old town'] }),
    java: { kind: 'custom', executable: 'D:/Tools/java21/bin/java.exe' },
    error: 'Could not load the Minecraft version manifest.',
  };
  return {
    readMinecraftPreparation: async (id) => (id === current.instanceId ? current : null),
    checkMinecraftJava: async () => ({
      state: 'ready',
      version: '1.21.1',
      policy: 'managed',
      major: 21,
      requiredMajor: 21,
      architecture: 'x64',
    }),
    chooseMinecraftUpgradeJava: async () => null,
    chooseMinecraftJava: async () => null,
    readMinecraftInPlaceUpgradeBlocker: async () => (copy ? 'mods' : null),
    listMinecraftWorlds: async () => [
      { id: 'Valley', name: 'River valley' },
      { id: 'Harbor', name: 'Harbor' },
    ],
    previewMinecraftWorldCopy: async () => null,
    listMinecraftVersions: async () => {
      throw new Error('Version catalogue unavailable.');
    },
    startMinecraftUpgrade: async () => {
      throw new Error('This offline example does not download game files.');
    },
  };
}

export const FailedVersionCopy: Story = {
  beforeEach: withDesktop('returning', () => failedVersion(true)),
  play: async (context) => {
    await VersionAndLoader.play!(context);
    const { canvas } = context;
    await expect(await canvas.findByRole('button', { name: 'Review last request' })).toBeVisible();
    await expect(canvas.getByRole('combobox', { name: 'Minecraft version' })).toHaveTextContent('1.21.1');
    await expect(canvas.queryByRole('button', { name: 'Prepare upgraded copy' })).toBeNull();
  },
};
export const FailedInPlaceChange: Story = {
  beforeEach: withDesktop('returning', () => failedVersion(false)),
  play: async (context) => VersionAndLoader.play!(context),
};

function profileFixture(available: boolean): Partial<DesktopApi> {
  let restored = false;
  const last = {
    state: 'failed',
    finishedAt: Date.UTC(2026, 4, 12),
    exitCode: null,
    issue: 'installation',
    action: 'repair',
  } as const;
  return {
    ...downloadFixture(
      {
        id: 'installed',
        instanceId: 'game-river',
        mode: 'install',
        state: 'ready',
        phase: 'verify',
        downloads: { ...minecraftDownloadSummary('official'), cached: 5610 },
        updatedAt: last.finishedAt - 80000,
        cancellable: false,
      },
      () => {
        restored = true;
      },
    ),
    readLastLaunchFailure: async (id) => (id === 'game-river' ? last : null),
    readLaunchReport: async (id) =>
      id !== 'game-river'
        ? null
        : {
            state: 'failed',
            exitCode: null,
            signal: null,
            output: '',
            truncated: false,
            issue: {
              kind: 'installation',
              action: 'repair',
              summary: 'The Minecraft version or loader profile is missing or damaged.',
            },
            terminalSummaries: [last],
          },
    readMinecraftLaunchProfiles: async (id) =>
      id !== 'game-river' || restored
        ? { state: 'ready' }
        : available
          ? {
              state: 'repairable',
              selection: { loader: 'fabric', version: '1.21.1', fabricVersion: '0.16.10' },
              revision: 'f'.repeat(64),
              profiles: ['loader', 'game'],
            }
          : { state: 'unavailable', reason: 'source' },
    restoreMinecraftLaunchProfiles: async (id, revision) => {
      if (id !== 'game-river' || revision !== 'f'.repeat(64) || !available) throw Error('Check the profiles again.');
      restored = true;
    },
  };
}

const localProfiles = withDesktop('returning', () => profileFixture(true));

export const OfflineProfileRepair: Story = {
  beforeEach: localProfiles,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /^River valley/ }))[0]!);
    await userEvent.click(await canvas.findByRole('button', { name: 'Open Installation' }));
    await expect(await canvas.findByRole('button', { name: 'Restore launch profiles' })).toHaveFocus();
  },
};

export const RestoredProfiles: Story = {
  tags: ['!dev'],
  beforeEach: localProfiles,
  play: async (context) => {
    await OfflineProfileRepair.play!(context);
    const { canvas, userEvent } = context;
    await userEvent.click(canvas.getByRole('button', { name: 'Restore launch profiles' }));
    await expect(await canvas.findByRole('button', { name: 'Play' })).toBeEnabled();
    await expect(canvas.getByText('Last launch failed · Installation')).toBeVisible();
  },
};

const missingProfile = withDesktop('returning', () => profileFixture(false));

export const MissingProfileSource: Story = {
  beforeEach: missingProfile,
  play: async (context) => {
    await VersionAndLoader.play!(context);
    await expect(await context.canvas.findByRole('button', { name: 'Open Installation for repair' })).toBeVisible();
    await expect(context.canvas.queryByRole('button', { name: 'Verify and repair' })).toBeNull();
    await expect(context.canvas.queryByRole('button', { name: 'Play' })).toBeNull();
  },
};

export const OpenRepair: Story = {
  tags: ['!dev'],
  beforeEach: missingProfile,
  play: async (context) => {
    await MissingProfileSource.play!(context);
    const { canvas, userEvent } = context;
    await userEvent.click(canvas.getByRole('button', { name: 'Open Installation for repair' }));
    await expect(await canvas.findByText(/No matching local copy/)).toBeVisible();
    await expect(await canvas.findByText('Last install · Ready')).toBeVisible();
    const verify = canvas.getByRole('button', { name: 'Verify and repair' });
    if (!window.navigator.onLine) {
      await expect(canvas.getByRole('button', { name: 'Recheck local profiles' })).toHaveFocus();
      await expect(verify).toBeDisabled();
      return;
    }
    await expect(verify).toHaveFocus();
    await userEvent.click(verify);
    await userEvent.click(await canvas.findByRole('button', { name: 'Cancel' }));
    const result = await canvas.findByText('Last repair · Cancelled');
    await expect(result.closest('[role="status"]')).toHaveFocus();
    await userEvent.click(await canvas.findByRole('button', { name: 'Open Installation' }));
    const retry = canvas.getByRole('button', { name: 'Retry repair' });
    await expect(retry).toHaveFocus();
    await expect(retry).toBeEnabled();
  },
};
