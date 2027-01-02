import { gameInsights } from './game-insights';
import type { GameText } from '../shared/game-text';
import { manualModDesktop } from './manual-mods';
import { searchPublicGames, searchPublicPlatforms } from './library-source-reader';
import { cloudRpc } from './cloud-rpc';
import { resourceDesktop } from './resource-desktop';
import { resourceRpc } from './resource-rpc';
import {
  bundledPluginManifests,
  gameChannels,
  parseInstallSource,
  gameAtlasLinkLimit,
  isDestinationId,
  isLauncherReleaseActivation,
  type BundledPluginId,
  type LocalInstanceInput,
} from '@rezics/launcher-contract';
import { app, clipboard, dialog, shell, type BrowserWindow } from 'electron';
import {
  extensionsChangedChannel,
  rezicsDeviceChannel,
  modFolderChangedChannel,
  installedChangedChannel,
  gameVerificationProgressChannel,
  packageInstallProgressChannel,
  type Picker,
} from '../shared/desktop';
import { workbenchRpc } from './workbench-rpc';
import { steamShortcutDesktop } from './steam-shortcuts';
import { libraryImportDesktop } from './library-import';
import { createRezicsDevice, type DeviceOptions } from './rezics-device';
import { createRezicsShelf } from './rezics-shelf';
import { protectedGameDesktop } from './protected-game';
import { localGameDesktop } from './plugins/local-game';
import { thunderstoreDesktop } from './plugins/thunderstore';
import { hostDesktopCommands } from '../shared/desktop-commands';
import type { LibraryHost } from './host';
import { createPackageInstallations } from './package-installations';
import { serverDesktop } from './plugins/game-servers';
import { gameFootprintsDesktop } from './plugins/game-footprints';
import { launchDiagnosticsDesktop } from './plugins/launch-diagnostics';
import { minecraftDesktop } from './plugins/minecraft';
import { visualNovelDesktop } from './plugins/visual-novel';
import type { DesktopPluginEntries, DesktopRpcHandlers, HostRpcHandlers, PickSavePath } from './rpc-types';
import {
  catalogKind,
  minecraftRestoreConfirmation,
  optionalText,
  overlayPackageIds,
  overlayPreferencesPatch,
  overlayShortcut,
  packageEnabled,
  pinnedBackup,
  record,
  releaseReference,
  reviewRevision,
  saveRestoreReview,
  saveSelection,
  subject,
  text,
  visualNovelRestoreChoices,
} from './rpc-values';

function declaredHandlers(commands: readonly (keyof DesktopRpcHandlers)[], handlers: Partial<DesktopRpcHandlers>) {
  return commands.map((command) => {
    const handler = handlers[command];
    if (!Object.hasOwn(handlers, command) || typeof handler !== 'function') {
      throw new Error(`Missing desktop command handler: ${command}`);
    }
    return [command, handler] as const;
  });
}

export function createDesktopRpc(
  {
    core,
    links,
    overlay,
    tasks,
    importVisualNovels,
    resources,
  }: Pick<LibraryHost, 'core' | 'links' | 'overlay' | 'tasks' | 'importVisualNovels' | 'resources'>,
  getWindow: () => BrowserWindow | null,
  shelfOptions: DeviceOptions,
  t: GameText,
) {
  const selected = new Map<Picker, string>();
  let verification: { attempt: string; abort: AbortController; settled: Promise<void> } | undefined;
  const packageInstalls = createPackageInstallations(tasks, (attemptId, progress) => {
    const contents = getWindow()?.webContents;
    if (contents && !contents.isDestroyed()) contents.send(packageInstallProgressChannel, attemptId, progress);
  });

  async function choose(options: Electron.OpenDialogOptions) {
    const window = getWindow();
    if (!window) return [];
    const result = await dialog.showOpenDialog(window, options);
    return result.canceled || window !== getWindow() || window.isDestroyed() ? [] : result.filePaths;
  }

  let storage: import('@rezics/launcher-contract').GameStorageReview | undefined;
  async function pick(options: Electron.OpenDialogOptions) {
    return (await choose(options))[0] ?? null;
  }

  const savePath: PickSavePath = async (options) => {
    const window = getWindow();
    if (!window) return null;
    const result = await dialog.showSaveDialog(window, options);
    return result.canceled || window !== getWindow() || window.isDestroyed() ? null : result.filePath || null;
  };

  function chosen(value: unknown, field: Picker): string {
    if (typeof value !== 'string' || selected.get(field) !== value) {
      throw new Error('Choose the file or folder with the launcher file picker.');
    }
    return value;
  }

  function publishInstalled() {
    const contents = getWindow()?.webContents;
    if (contents && !contents.isDestroyed()) contents.send(installedChangedChannel);
  }

  async function transferFolder(fromTransfer: boolean | undefined) {
    if (fromTransfer === undefined || fromTransfer === false) return undefined;
    if (fromTransfer !== true) throw new Error('Choose a game transfer source.');
    return pick({
      title: t(
        'Choose the exported game folder inside REZICS Transfers',
        '选择 REZICS Transfers 内导出的游戏目录',
        '選取 REZICS Transfers 內匯出的遊戲資料夾',
      ),
      properties: ['openDirectory', 'noResolveAliases'],
    });
  }

  async function importInstance(value: unknown) {
    const fields = record(value);
    const { kind } = fields;
    if (kind !== 'visual-novel' && kind !== 'local') throw new Error('Select a supported game type.');
    const input: LocalInstanceInput = {
      kind,
      name: text(fields.name, 160),
      executable: chosen(fields.executable, 'executable'),
      ...subject(fields),
    };
    if (fields.installSource !== undefined) input.installSource = parseInstallSource(fields.installSource);
    if (fields.workingDirectory !== undefined) {
      input.workingDirectory = chosen(fields.workingDirectory, 'workingDirectory');
    }
    if (fields.saveDirectory !== undefined) input.saveDirectory = chosen(fields.saveDirectory, 'saveDirectory');
    if (fields.renpySaveName !== undefined) input.renpySaveName = text(fields.renpySaveName, 160);
    const instance = kind === 'local' ? await core.importLocalGame(input) : await core.importInstance(input);
    selected.clear();
    return instance;
  }

  const device = createRezicsDevice(shelfOptions);
  const metrics = gameInsights(core, device, shelfOptions);
  resources.connect(resourceDesktop(device, shelfOptions, getWindow));
  const library = resourceRpc(resources, pick);
  const shelf = createRezicsShelf(shelfOptions, () => core.listInstances(), undefined, device);
  device.subscribe(() => {
    resources.refresh();
    void shelf.abandonRendererRequests();
    const contents = getWindow()?.webContents;
    if (contents && !contents.isDestroyed()) contents.send(rezicsDeviceChannel);
  });
  const workbench = workbenchRpc(
    core.workbench,
    pick,
    () => {
      const contents = getWindow()?.webContents;
      if (contents && !contents.isDestroyed()) contents.send(extensionsChangedChannel);
    },
    (id) => {
      const contents = getWindow()?.webContents;
      if (contents && !contents.isDestroyed()) contents.send(modFolderChangedChannel, id);
    },
    device.authorize,
  );
  const manualMods = manualModDesktop(core, pick, savePath, shelfOptions.openExternal, approve, t);
  const gameImport = libraryImportDesktop(core.libraryImport, pick, publishInstalled);
  const steam = steamShortcutDesktop(
    core.steamShortcuts,
    pick,
    app.isPackaged && process.platform === 'win32' && process.arch === 'x64' ? process.execPath : undefined,
  );
  const local = localGameDesktop(core, chosen, () => selected.clear(), publishInstalled);
  const cloud = cloudRpc({
    prepareAgentRepair: local.prepareAgentRepair,
    pickAssetPath: (kind) =>
      pick(
        kind === 'file'
          ? { title: 'Choose a local copy of this version', properties: ['openFile', 'noResolveAliases'] }
          : {
              title: 'Choose a project folder for a new asset copy and record',
              properties: ['openDirectory', 'noResolveAliases'],
            },
      ),
    core,
    overlay,
    tasks,
    dataDir: shelfOptions.dataDir,
    catalogUrl: shelfOptions.catalogUrl,
    locale: shelfOptions.locale,
    currentAccount: device.currentAccount,
    authorize: device.authorize,
    changed: publishInstalled,
  });
  async function approve(message: string, detail: string, accept: string) {
    const window = getWindow();
    if (!window || window.isDestroyed() || !window.isVisible()) return false;
    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      buttons: [t('Cancel', '取消', '取消'), accept],
      defaultId: 0,
      cancelId: 0,
      message,
      detail,
    });
    return response === 1 && window === getWindow() && !window.isDestroyed() && window.isVisible();
  }
  const protectedGame = protectedGameDesktop(core, approve);
  const profiles = thunderstoreDesktop(
    { core, tasks },
    choose,
    savePath,
    approve,
    shelfOptions.openExternal,
    publishInstalled,
  );
  let toolRequest = 0;
  let gameSearch: AbortController | undefined;
  let platformSearch: AbortController | undefined;
  const host: HostRpcHandlers = {
    reviewLocalGameLocations: local.reviewLocalGameLocations,
    ...protectedGame.handlers,
    searchInstallGames(text, cursor) {
      gameSearch?.abort();
      gameSearch = new AbortController();
      return searchPublicGames(shelfOptions, text, gameSearch.signal, cursor);
    },
    searchInstallPlatforms(text, cursor) {
      platformSearch?.abort();
      platformSearch = new AbortController();
      return searchPublicPlatforms(shelfOptions, text, platformSearch.signal, cursor);
    },
    runCloudCommand: cloud.runCloudCommand,
    resourceCall: library.resourceCall,
    ...device.handlers,
    ...metrics.handlers,
    ...shelf.handlers,
    ...gameImport.handlers,
    ...steam.handlers,
    ...workbench.handlers,
    ...manualMods.handlers,
    readGameLibrary: () => core.library.list(),
    listCreativeTools: () => core.creativeTools.list(),
    async chooseCreativeTool() {
      const request = ++toolRequest;
      core.creativeTools.clear();
      const path = await pick({
        title: 'Choose an installed desktop application',
        properties: ['openFile', 'noResolveAliases'],
        ...(process.platform === 'win32' && { filters: [{ name: 'Desktop applications', extensions: ['exe'] }] }),
      });
      if (!path || request !== toolRequest) return null;
      return core.creativeTools.review(path);
    },
    saveCreativeTool: (ticket, name, replace) =>
      core.creativeTools.save(text(ticket, 36), text(name, 120), replace === undefined ? undefined : text(replace, 36)),
    startCreativeTool: (revision) => core.creativeTools.start(text(revision, 36)),
    forgetCreativeTool: (revision) => core.creativeTools.forget(text(revision, 36)),
    editGameLibrary: (change) => core.library.edit(change),
    listInstances: () => core.listInstances(),
    async restoreInstallationRecord(id, revision) {
      const game = await core.restoreInstallationRecord(text(id), reviewRevision(revision, 'installation record'));
      publishInstalled();
      return game;
    },
    listArchivedInstances: () => core.listArchivedInstances(),
    async reviewGameStorage(id, action) {
      storage = undefined;
      const folder =
        action === 'move' || action === 'export'
          ? await pick({
              title:
                action === 'export'
                  ? t(
                      'Choose a shared folder or removable drive',
                      '选择共享文件夹或移动硬盘',
                      '選取共用資料夾或卸除式磁碟',
                    )
                  : t('Choose a folder for the game', '选择游戏存放目录', '選取遊戲存放資料夾'),
              properties: ['openDirectory', 'noResolveAliases'],
            })
          : undefined;
      if (folder === null) return null;
      return (storage = await core.reviewGameStorage(text(id), action, folder));
    },
    async applyGameStorage(revision) {
      const review = storage;
      if (!review || review.revision !== reviewRevision(revision, 'game storage'))
        throw new Error('Review game storage again.');
      storage = undefined;
      try {
        await core.applyGameStorage(review);
      } finally {
        publishInstalled();
      }
    },
    setLocalGameArchived(id, archived) {
      if (typeof archived !== 'boolean') throw new Error('Choose whether to archive or restore the local game.');
      return core.setLocalGameArchived(text(id), archived);
    },
    overlayStatus: async () => links.desktopStatus(overlay.status()),
    overlayPreferences: async () => overlay.preferences(),
    updateOverlayPreferences: (value) => overlay.updatePreferences(overlayPreferencesPatch(value)),
    restartOverlay: async (id) => overlay.restart(text(id)),
    setOverlayShortcut: (id, shortcut) => overlay.setShortcut(text(id), overlayShortcut(shortcut)),
    async openWebView2Download(id) {
      const sessionId = text(id);
      const status = overlay.status();
      if (status.state !== 'failed' || status.sessionId !== sessionId || status.reason !== 'webview2') {
        throw new Error('WebView2 recovery is unavailable for this game session.');
      }
      await shell.openExternal('https://developer.microsoft.com/en-us/microsoft-edge/webview2/');
    },
    importInstance,
    async openInstanceFolder(id) {
      if (await shell.openPath(await core.instanceFolder(text(id))))
        throw new Error('Could not open the instance folder.');
    },
    launch(id, mode, setupRevision, ...extra) {
      if (extra.length || (mode !== undefined && mode !== 'direct' && mode !== 'handoff' && mode !== 'confirm'))
        throw new Error('Invalid tracking mode.');
      const instanceId = text(id);
      return metrics.launch(instanceId, () =>
        core.launch(
          instanceId,
          mode,
          setupRevision === undefined || setupRevision === null
            ? setupRevision
            : reviewRevision(setupRevision, 'launch setup'),
        ),
      );
    },
    stopGame: (id) => core.stopGame(text(id)),
    currentSession: () => core.currentSession(),
    openDestination(id, destination, selection) {
      if (!isDestinationId(destination)) throw new Error('Select an available REZICS destination.');
      return links.open(text(id), destination, selection);
    },
    openRezicsLibrary: () => core.openRezicsLibrary(),
    openGameInfo: (id) => core.openGameInfo(text(id)),
    readGameAtlas: (id) => core.readGameAtlas(text(id)),
    setGameAtlas: (id, version, href) =>
      core.setGameAtlas(
        text(id),
        version === null ? null : reviewRevision(version, 'Atlas link'),
        href === null ? null : text(href, gameAtlasLinkLimit),
      ),
    openGameAtlas: (id, version) => core.openGameAtlas(text(id), reviewRevision(version, 'Atlas link')),
    discoverGameAtlases: (id, expected) =>
      core.discoverGameAtlases(text(id), expected === null ? null : text(expected, 36)),
    setGameTransferPlan: async (plan) => tasks.setGameTransferPlan(plan),
    prioritizeGameDownload: async (id) => tasks.prioritizeGameDownload(text(id, 36)),
    readTasks: async () => tasks.snapshot(),
    cancelTask: async (id) => tasks.cancel(text(id, 36)),
    dismissTask: async (id) => tasks.dismiss(text(id, 36)),
    async retryTask(id) {
      await tasks.retryRepair(text(id, 36), core.repairOpenSourceGame);
      publishInstalled();
    },
    listSnapshots: (id) => core.listSnapshots(text(id)),
    readSnapshotHistory: (id) => core.readSnapshotHistory(text(id)),
    lastBackupFailure: (id) => core.lastBackupFailure(text(id)),
    automaticBackupStatus: (id) => core.automaticBackupStatus(text(id)),
    retryAutomaticBackup(id) {
      const instanceId = text(id);
      return tasks.run({ kind: 'backup', instanceId }, ({ commit }) => {
        commit();
        return core.retryAutomaticBackup(instanceId);
      });
    },
    createSnapshot(id, label, selection) {
      const instanceId = text(id);
      const name = optionalText(label, 160);
      const scope = saveSelection(selection);
      return tasks.run({ kind: 'backup', instanceId }, ({ signal, commit }) =>
        core.createSnapshot(instanceId, name, scope, signal, commit),
      );
    },
    setSnapshotPinned: (id, snapshot, pinned) => core.setSnapshotPinned(text(id), text(snapshot), pinnedBackup(pinned)),
    deleteSnapshot: (id, snapshot) => core.deleteSnapshot(text(id), text(snapshot)),
    async exportSnapshot(id, snapshot) {
      const instance = text(id);
      const snapshotId = text(snapshot);
      const folder = await pick({
        title: t('Choose where to export the backup', '选择备份导出位置', '選取備份匯出位置'),
        properties: ['openDirectory'],
      });
      return folder === null ? null : core.exportSnapshot(instance, snapshotId, folder);
    },
    async importSnapshot(id) {
      const instance = text(id);
      const folder = await pick({
        title: t('Choose a REZICS backup folder', '选择 REZICS 备份文件夹', '選取 REZICS 備份資料夾'),
        properties: ['openDirectory'],
      });
      return folder === null ? null : core.importSnapshot(instance, folder);
    },
    previewRestore: (id, snapshot, choices) =>
      core.previewRestore(text(id), text(snapshot), visualNovelRestoreChoices(choices)),
    restoreSnapshot(id, snapshot, confirmation, review) {
      const instanceId = text(id);
      const snapshotId = text(snapshot);
      const risk = minecraftRestoreConfirmation(confirmation);
      const reviewed = saveRestoreReview(review);
      return tasks.run({ kind: 'restore', instanceId }, ({ commit }) => {
        commit();
        return core.restoreSnapshot(instanceId, snapshotId, risk, reviewed);
      });
    },
    listPackages(kind, query, cursor) {
      return core.listPackages(catalogKind(kind), optionalText(query, 120), optionalText(cursor, 4096));
    },
    listReleases: (id, cursor) => core.listReleases(text(id), optionalText(cursor, 4096)),
    readInstalledOpenSourceRelease: (id, cursor) =>
      core.readInstalledOpenSourceRelease(text(id), optionalText(cursor, 4096)),
    async setGameUpdateChannel(id, channel) {
      const selected = [...gameChannels, 'pinned' as const].find((choice) => channel === choice);
      if (!selected) throw new Error('Choose a release channel.');
      await core.setGameUpdateChannel(text(id), selected);
      publishInstalled();
    },
    listOpenSourceDownloads: (cursor) => core.listOpenSourceDownloads(optionalText(cursor, 4096)),
    discardOpenSourceDownload: (key, revision) =>
      core.discardOpenSourceDownload(
        reviewRevision(key, 'saved game download'),
        reviewRevision(revision, 'saved game download'),
      ),
    reviewOpenSourceRelease(input) {
      const ref = releaseReference(record(input));
      return metrics.impression(ref, () => core.reviewOpenSourceRelease(ref));
    },
    openOpenSourceCommit(review) {
      const fields = record(review);
      return core.openOpenSourceCommit({
        ...releaseReference(fields),
        revision: reviewRevision(fields.revision, 'open-source release'),
      });
    },
    async installOpenSourceRelease(review, attempt, fromTransfer) {
      const fields = record(review);
      const ref = { ...releaseReference(fields), revision: reviewRevision(fields.revision, 'open-source release') };
      const observe = metrics.transfer(ref);
      const folder = await transferFolder(fromTransfer);
      if (folder === null) return false;
      const instance = await packageInstalls.runWithResult(
        text(attempt, 64),
        (control) =>
          observe(control, (observed) =>
            core.installOpenSourceRelease(ref, folder ? { ...observed, gameSourceFolder: folder } : observed),
          ),
        { kind: 'game-install', release: ref },
      );
      if (instance) publishInstalled();
      return instance;
    },
    resolveReleaseActivation(activation) {
      if (!isLauncherReleaseActivation(activation)) throw new Error('Invalid REZICS Library release link.');
      return metrics.impression(activation, () => core.resolveReleaseActivation(activation));
    },
    async installReleaseActivation(activation, revision, attempt, fromTransfer) {
      if (!isLauncherReleaseActivation(activation)) throw new Error('Invalid REZICS Library release link.');
      const pinned = reviewRevision(revision, 'open-source release');
      const observe = metrics.transfer(activation);
      const folder = await transferFolder(fromTransfer);
      if (folder === null) return false;
      const instance = await packageInstalls.runWithResult(
        text(attempt, 64),
        (control) =>
          observe(control, (observed) =>
            core.installReleaseActivation(
              activation,
              pinned,
              folder ? { ...observed, gameSourceFolder: folder } : observed,
            ),
          ),
        { kind: 'game-install', release: activation },
      );
      if (instance) publishInstalled();
      return instance;
    },
    async verifyOpenSourceGame(id, attemptId) {
      const instanceId = text(id),
        attempt = text(attemptId, 64);
      if (verification) throw new Error('Wait for the current file check to finish.');
      const abort = new AbortController();
      const done = Promise.withResolvers<void>();
      verification = { attempt, abort, settled: done.promise };
      const contents = getWindow()?.webContents;
      try {
        return await core.verifyOpenSourceGame(instanceId, {
          signal: abort.signal,
          report(progress) {
            if (!abort.signal.aborted && contents && !contents.isDestroyed())
              contents.send(gameVerificationProgressChannel, attempt, progress);
          },
        });
      } catch (error) {
        if (abort.signal.aborted) return null;
        throw error;
      } finally {
        verification = undefined;
        done.resolve();
      }
    },
    async cancelGameVerification(attemptId) {
      if (verification?.attempt === text(attemptId, 64)) verification.abort.abort();
    },
    async repairOpenSourceGame(id) {
      const instanceId = text(id);
      const instance = await metrics.repair(instanceId, () => tasks.repairGame(instanceId, core.repairOpenSourceGame));
      publishInstalled();
      return instance;
    },
    listInstalled: (id) => core.listInstalled(optionalText(id)),
    previewCatalogInstall: (ref, id) => core.previewCatalogInstall(releaseReference(record(ref)), optionalText(id)),
    installReviewedCatalogPackage(ref, revision, attempt, id) {
      const instanceId = optionalText(id);
      const target = releaseReference(record(ref));
      const reviewed = reviewRevision(revision, 'package installation');
      return packageInstalls.run(
        text(attempt, 64),
        (control) => core.installReviewedCatalogPackage(target, { revision: reviewed, ...control }, instanceId),
        instanceId,
      );
    },
    cancelPackageInstall: async (attempt) => packageInstalls.cancel(text(attempt, 64)),
    listOverlayExtensions: () => core.listOverlayExtensions(),
    reorderOverlayExtensions: (ids, revision) =>
      core.reorderOverlayExtensions(overlayPackageIds(ids), reviewRevision(revision, 'Overlay extension order')),
    repairOverlayExtension: (id, revision) =>
      core.repairOverlayExtension(text(id), reviewRevision(revision, 'installed Overlay extension')),
    uninstallPackage: (pkg, id) => core.uninstallPackage(text(pkg), optionalText(id)),
    setPackageEnabled: (pkg, enabled, id) =>
      core.setPackageEnabled(text(pkg), packageEnabled(enabled), optionalText(id)),
    async pickPath(kind) {
      if (kind !== 'executable' && kind !== 'workingDirectory' && kind !== 'saveDirectory') {
        throw new Error('Choose a supported file or folder.');
      }
      const file = await pick(
        kind === 'executable'
          ? {
              title: 'Choose a game executable',
              properties: ['openFile'],
              ...(process.platform === 'win32' && { filters: [{ name: 'Executable', extensions: ['exe'] }] }),
            }
          : {
              title: kind === 'workingDirectory' ? 'Choose a working folder' : 'Choose a save folder',
              properties: ['openDirectory'],
            },
      );
      if (file) selected.set(kind, file);
      return file;
    },
  };
  const plugins: DesktopPluginEntries = {
    'local-game': {
      handlers: {
        ...local.handlers,
        ...profiles.handlers,
      },
      abandonRendererRequests: profiles.abandonRendererRequests,
    },
    minecraft: {
      handlers: minecraftDesktop(
        core,
        pick,
        savePath,
        (url) => shell.openExternal(url),
        (path) => shell.openPath(path),
        packageInstalls.run,
        t,
      ),
    },
    'launch-diagnostics': { handlers: launchDiagnosticsDesktop(core, (value) => clipboard.writeText(value)) },
    'visual-novel': visualNovelDesktop(core, chosen, () => selected.clear(), pick, importVisualNovels, savePath),
    'game-footprints': { handlers: gameFootprintsDesktop(core, savePath) },
    'game-servers': serverDesktop(core, (value) => clipboard.writeText(value)),
  };

  const pluginIds = Object.keys(bundledPluginManifests) as BundledPluginId[];
  const commands = [
    ...declaredHandlers(hostDesktopCommands, host),
    ...pluginIds.flatMap((id) => declaredHandlers(bundledPluginManifests[id].desktopCommands, plugins[id].handlers)),
  ];
  return {
    handlers: Object.fromEntries(commands) as DesktopRpcHandlers,
    abandonRendererRequests() {
      verification?.abort.abort();
      selected.clear();
      library.reset();
      resources.reset();
      local.abandonRendererRequests();
      toolRequest++;
      core.creativeTools.clear();
      protectedGame.abandon();
      gameSearch?.abort();
      platformSearch?.abort();
      workbench.abandon();
      gameImport.abandonRendererRequests();
      for (const id of pluginIds) plugins[id].abandonRendererRequests?.();
      return Promise.all([
        steam.abandonRendererRequests(),
        manualMods.abandon(),
        cloud.abandonRendererRequests(),
        verification?.settled,
        packageInstalls.abandon(),
        shelf.abandonRendererRequests(),
        device.abandonRendererRequests(),
      ]).then(() => undefined);
    },
  };
}
