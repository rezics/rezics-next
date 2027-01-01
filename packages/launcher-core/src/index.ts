import { applyShopGamePack, type ShopGamePack } from './shop-game-pack.ts';
import { SteamShortcuts } from './steam-shortcuts.ts';
import { InstallationLocks, type InstallationLease } from './installation-locks.ts';
import { ManualModAcquisition } from './manual-mod-acquisition.ts';
import { createThunderstorePlay } from './thunderstore-play.ts';
import { ThunderstoreProfiles } from './thunderstore.ts';
import { CreativeTools } from './creative-tools.ts';
import { portableMinecraftMods } from './portable-mods.ts';
import {
  gamePackFolders,
  isDestinationId,
  hasGameDestination,
  overlayPanelLimit,
  isEarlierMinecraftRelease,
  minecraftInPlaceUpgradeMessages,
  minecraftLoaderVersion,
  minecraftMemoryMiB,
  minecraftReleaseIdPattern,
  sameMinecraftSelection,
  type AutomaticBackupStatus,
  type CatalogInstallPreview,
  type CatalogInstallReview,
  type DestinationId,
  type GameAtlas,
  type LauncherApi,
  type LauncherReleaseActivation,
  type LauncherReleaseActivationResult,
  type InstalledOverlayExtension,
  type LocalInstanceInput,
  type MinecraftInPlaceUpgradeBlocker,
  type MinecraftPreparation,
  type MinecraftSettings,
  type ModrinthPackInstallControl,
  type ModrinthPackPreview,
  type OpenSourceReleaseReview,
  type Instance,
  type OverlayPanel,
  type PackageInstallControl,
  type Session,
  type SaveSelection,
  type Snapshot,
  type ReleaseRef,
  type VisualNovelInstallation,
  type VisualNovelSettingsPatch,
  type VisualNovelSettingsResult,
} from '@rezics/launcher-contract';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { lstat, mkdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import {
  copyMinecraftMigrationWorlds,
  selectMinecraftMigrationWorlds,
  validateMinecraftWorldIds,
  type MigrationWorld,
} from './instance-files.ts';
import { InstalledStore, overlayPanelIssue, type Installed } from './installed.ts';
import {
  Instances,
  instanceView,
  parseSubjectId,
  pathOverlaps,
  type MinecraftInstance,
  type StoredInstance,
} from './instances.ts';
import { LaunchFailure, launchIssues, safeLaunchFailure, visualNovelExecutableIssue } from './launch-issues.ts';
import type { SecretStorage } from './minecraft-auth.ts';
import { existingModFolder, inspectModFolder, setManualModEnabled } from './minecraft-mod-folder.ts';
import { hasUnmanagedMinecraftMods, parseMinecraftUpgradeSelection } from './minecraft-upgrade.ts';
import type { MinecraftModTarget } from './modrinth.ts';
import { ModrinthRequests } from './modrinth-requests.ts';
import { storageReview } from './open-source-release/storage.ts';
import { verifyInstalledFiles } from './open-source-release/verify-files.ts';
import { OpenSourceGames } from './open-source-release/verified-artifact.ts';
import { overlayExtensionRevision, overlayExtensionViews, Packages, selectOverlayPanels } from './packages.ts';
import { atlasDestinations, gameAtlases } from './game-atlas.ts';
import { createRezicsLibraryReader } from './rezics-library.ts';
import { Workbench } from './extensions/workbench.ts';
import { GameLibraryStore } from './library.ts';
import { MinecraftFolders } from './plugins/minecraft-folder.ts';
import { MinecraftContent } from './plugins/minecraft-content.ts';
import { MinecraftModels } from './plugins/minecraft-models.ts';
import { MinecraftJarReviews } from './plugins/minecraft-jar-review.ts';
import { VisualNovelJournalStore } from './plugins/visual-novel-journal.ts';
import { createVisualNovelCatalog } from './plugins/visual-novel-catalog.ts';
import { createVisualNovelPresets } from './plugins/visual-novel-presets.ts';
import { GameHandoff, type GameObservation } from './game-handoff.ts';
import { prepareProtectedGame } from './protected-game/prepare.ts';
import {
  confirmProtectedGame,
  protectedFailure,
  protectedDestination,
  verifyProtectedPlan,
  reviewProtectedGame,
  type ProtectedGameReview,
} from './protected-game/review.ts';
import { createLibraryImport, libraryExecutableKey } from './library-import.ts';
import { createBuiltinPlugins, prepareGameSession } from './plugins/builtin-plugins.ts';
import { createMinecraftPreparation, type MinecraftPreparationJob } from './plugins/minecraft-preparation.ts';
import { visualNovelSettingsRevision } from './plugins/visual-novel-plugin.ts';
import {
  confirmMinecraftWorldCopy,
  listMinecraftWorlds,
  minecraftWorldCopyRisk,
  minecraftWorldRoot,
  minecraftWorldVersionRisk,
} from './saved-worlds.ts';
import {
  checkMinecraftWorldImportSource,
  exportMinecraftWorldArchive,
  importMinecraftWorldArchive,
  importMinecraftWorldFolder,
  inspectMinecraftWorldArchive,
  inspectMinecraftWorldFolder,
  suggestMinecraftWorldImportName,
} from './world-transfer.ts';
import { NoSaveFolderError, Saves, type SaveRoot } from './saves.ts';
import { checkLocalDirectory, fileInfo, humanText, Locks } from './storage.ts';
import type { LinuxDirectoryRename } from './directory-move.ts';

export type LauncherOptions = {
  dataDir: string;
  catalogUrl: string;
  webUrl: string;
  launcherVersion: string;
  gameObserver?: string;
  minecraftClientId?: string;
  readRezicsLibraryToken?: (signal?: AbortSignal) => string | undefined | Promise<string | undefined>;
  linuxRenameDirectory?: LinuxDirectoryRename;
  locale?: string;
  secretStorage?: SecretStorage;
  openExternal: (url: string) => Promise<void>;
  fetch?: typeof fetch;
};

type AutomaticBackupResult = { snapshot: Snapshot } | { snapshot: null; priorFailure: string | null };

export type Launcher = LauncherApi & {
  localGamePackTarget(id: string): Promise<{ name: string; executable: string; revision: string }>;
  installLocalGamePack(
    id: string,
    settingsRevision: string,
    input: ShopGamePack,
    revision: string,
    signal: AbortSignal,
  ): Promise<void>;
  installationIdentity(id: string, minecraft: boolean, world?: string): Promise<string | false>;
  openCatalogueSubject(id: string): Promise<void>;
  catalogueSubjectUrl(id: string): string;
  library: GameLibraryStore;
  gameServers: ReturnType<typeof createBuiltinPlugins>['game-servers'];
  creativeTools: CreativeTools;
  steamShortcuts: SteamShortcuts;
  manualMods: ManualModAcquisition;
  thunderstore: ThunderstoreProfiles;
  thunderstorePlay: ReturnType<typeof createThunderstorePlay>['api'];
  localCloudHistory(id: string): ReturnType<Saves['localCloudHistory']>;
  checkLocalCloudFolder(id: string, revision: string): Promise<void>;
  exportLocalCloudSnapshot(
    id: string,
    snapshotId: string,
    destination: string,
    revision: string,
    signal: AbortSignal,
  ): Promise<string>;
  importLocalCloudSnapshot(
    id: string,
    source: string,
    revision: string,
    signal: AbortSignal,
    beforeCommit: () => Promise<void>,
  ): Promise<Snapshot>;
  portableMinecraftMods(id: string, signal: AbortSignal): ReturnType<typeof portableMinecraftMods>;
  libraryImport: ReturnType<typeof createLibraryImport>;
  importLocalGame(input: Omit<LocalInstanceInput, 'kind'>): Promise<Instance>;
  checkLocalGameExecutable(executable: string, signal: AbortSignal): Promise<void>;
  minecraftFolders: MinecraftFolders;
  minecraftContent: MinecraftContent;
  minecraftModels: MinecraftModels;
  minecraftJars: MinecraftJarReviews;
  visualNovelJournal: VisualNovelJournalStore;
  workbench: Workbench;
  previewModrinthPackRollback(
    instanceId: string,
  ): Promise<{ current: ModrinthPackPreview; previous: ModrinthPackPreview; revision: string } | null>;
  rollbackModrinthPack(
    instanceId: string,
    revision: string,
    control?: ModrinthPackInstallControl,
  ): Promise<ModrinthPackPreview>;
  visualNovelInstallations(): Promise<VisualNovelInstallation[]>;
  backupReviewedVisualNovel(
    id: string,
    revision: string,
    signal: AbortSignal,
    beginCommit?: () => void,
  ): Promise<Snapshot>;
  editVisualNovelSettings(
    instanceId: string,
    patch: VisualNovelSettingsPatch,
    revision: string,
    signal?: AbortSignal,
  ): Promise<VisualNovelSettingsResult>;
  previewCatalogInstall(ref: ReleaseRef, instanceId?: string, signal?: AbortSignal): Promise<CatalogInstallPreview>;
  installReviewedCatalogPackage(ref: ReleaseRef, review: CatalogInstallReview, instanceId?: string): Promise<void>;
  reviewOpenSourceRelease(ref: ReleaseRef, signal?: AbortSignal): Promise<OpenSourceReleaseReview>;
  resolveReleaseActivation(activation: LauncherReleaseActivation): Promise<LauncherReleaseActivationResult>;
  installReleaseActivation(
    activation: LauncherReleaseActivation,
    revision: string,
    control?: PackageInstallControl,
  ): Promise<Instance>;
  repairOpenSourceGame(instanceId: string, control?: PackageInstallControl): Promise<Instance>;
  createSnapshot(
    instanceId: string,
    label?: string,
    selection?: SaveSelection,
    signal?: AbortSignal,
    beginCommit?: () => void,
  ): Promise<Snapshot>;
  listOverlayExtensions(): Promise<InstalledOverlayExtension[]>;
  repairOverlayExtension(id: string, revision: string, signal?: AbortSignal): Promise<void>;
  reorderOverlayExtensions(packageIds: string[], orderRevision: string): Promise<void>;
  changeOverlayExtension(id: string, revision: string, enabled: boolean | null): Promise<void>;
  reviewProtectedGame(id: string, signal?: AbortSignal): Promise<ProtectedGameReview>;
  launchProtectedGame(id: string, revision: string, network: boolean): Promise<Session>;
  gameWorkState(): 'idle' | 'playing' | 'finishing';
  waitForGameWork(): Promise<void>;
  waitForPreparationWork(): Promise<void>;
  subscribe(listener: (session: Session | null) => void): () => void;
  subscribeMinecraftDownloadSource(listener: () => void): () => void;
  subscribeMinecraftSignIn(listener: () => void): () => void;
  subscribeMinecraftPreparation(listener: (preparation: MinecraftPreparation) => void): () => void;
  subscribeAutomaticBackup(listener: (id: string, status: AutomaticBackupStatus) => void): () => void;
  subscribeLaunchReport(listener: (instanceId: string) => void): () => void;
};

export { visualNovelInstallationKey } from './visual-novel-discovery.ts';
export { CatalogRequestError } from './catalog.ts';
export { createRezicsLibraryReader, type DeviceAccess } from './rezics-library.ts';
export { searchCatalogueSubjects } from './catalogue-subjects.ts';
export { parseMinecraftUpgradeSelection } from './minecraft-upgrade.ts';
export { minecraftWorldImportName } from './world-transfer.ts';
export { LocalSaveProblem, localSaveChanged, nativeSaveScope } from './local-cloud-save.ts';
export { cloudWorldId, encodeCloudSave, decodeCloudSave } from './cloud-save.ts';

const preparationInProgress = 'Wait for Minecraft preparation to finish before playing.';

function openUrl(base: URL, instance: StoredInstance, destination: Exclude<DestinationId, 'atlas'>) {
  const subject = instance.subjectId;
  if (subject && destination === 'info') {
    return new URL(`/subjects/${encodeURIComponent(subject)}`, base).href;
  }
  const target = new URL('/search', base);
  const extra = destination === 'guide' ? ' guide' : destination === 'community' ? ' community' : '';
  target.searchParams.set('q', `${instance.kind === 'minecraft' ? 'Minecraft' : instance.name}${extra}`);
  return target.href;
}

function spawned(child: ChildProcess) {
  if (child.pid) return Promise.resolve(child.pid);
  return new Promise<number>((accept, reject) => {
    child.once('error', reject);
    child.once('spawn', () => {
      child.removeListener('error', reject);
      if (child.pid) accept(child.pid);
      else reject(new Error('Startup did not return a game process ID.'));
    });
  });
}

async function forceStop(child: ChildProcess, accepted: () => void) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const listener = new AbortController();
  const timeout = AbortSignal.timeout(10_000);
  const exited = once(child, 'exit', { signal: AbortSignal.any([listener.signal, timeout]) });
  try {
    if (!child.kill('SIGKILL')) throw new Error('The game process did not accept the stop request.');
    accepted();
    await exited;
  } catch {
    if (timeout.aborted) throw new Error('The game did not report that it stopped.');
    throw new Error('The game could not be stopped. Retry from the current session.');
  } finally {
    listener.abort();
    void exited.catch(() => {});
  }
}

async function waitForMinecraftExit(child: ChildProcess, signal: AbortSignal) {
  signal.throwIfAborted();
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const finish = () => resolve();
  const abort = () => reject(signal.reason);
  child.once('exit', finish);
  child.once('close', finish);
  signal.addEventListener('abort', abort, { once: true });
  try {
    await promise;
  } finally {
    child.removeListener('exit', finish);
    child.removeListener('close', finish);
    signal.removeEventListener('abort', abort);
  }
}

export { reviewShopGamePack, type ShopGamePack } from './shop-game-pack.ts';
export { openOverlayPreferences } from './overlay-preferences.ts';
export { syncPreferences } from './preference-sync.ts';
export {
  applyGamePack,
  listGamePacks,
  reviewGamePack,
  type GamePackRequest,
  type GamePackTarget,
} from './game-packs.ts';
export { packExtension, readBounded, validateExtensionFile } from './extensions/registry.ts';
export { searchMarketplace } from './extensions/marketplace.ts';
export type { SteamShortcutRequest, SteamShortcutPreview } from './steam-shortcuts.ts';
export { thunderstorePage } from './thunderstore-share.ts';
export { ManualModError, type ManualModRequirement, type ManualModStatus } from './manual-mod-acquisition.ts';
export type { ThunderstoreRequest, ThunderstoreReview } from './thunderstore.ts';
export type { LoaderRequest } from './extensions/mods.ts';

export function createLauncher(options: LauncherOptions): Launcher {
  const root = resolve(options.dataDir);
  const web = new URL(options.webUrl);
  if (!['http:', 'https:'].includes(web.protocol) || web.username || web.password) {
    throw new Error('Invalid REZICS website origin.');
  }
  const catalogueSubjectUrl = (id: string) => new URL('/subjects/' + parseSubjectId(id), web).href;
  const manualMods = new ManualModAcquisition(root);
  const instances = new Instances(root, options.linuxRenameDirectory);
  const atlases = gameAtlases(instances, web, options.locale);
  const fetcher = options.fetch ?? fetch;
  const modrinth = new ModrinthRequests(fetcher, options.launcherVersion);
  const packages = new Packages(options.catalogUrl, options.launcherVersion, fetcher, modrinth);
  const openSource = new OpenSourceGames(packages.catalog, instances, fetcher);
  const plugins = createBuiltinPlugins({
    dataDir: root,
    instanceDirectory: (id) => instances.directory(id),
    minecraftClientId: options.minecraftClientId,
    secretStorage: options.secretStorage,
    fetch: options.fetch,
    packages,
    modrinth,
    localGames: { instances, dataDir: root },
    servers: {
      endpoint: options.catalogUrl,
      locale: options.locale,
      website: web,
      fetch: options.fetch,
      open: options.openExternal,
      sources: () => workbench.serverSources(),
      start: (instanceId, address) => launchGame(instanceId, undefined, undefined, address),
    },
    visualNovels: {
      instances,
      endpoint: options.catalogUrl,
      website: web,
      locale: options.locale,
      fetch: options.fetch,
    },
  });
  const {
    minecraft: {
      auth,
      downloadSource,
      versions: minecraftVersions,
      game: minecraft,
      mods: minecraftMods,
      packs: modrinthPacks,
      packProvider,
    },
    'launch-diagnostics': diagnostics,
    'visual-novel': visualNovels,
    'game-footprints': footprints,
    'local-game': localGames,
  } = plugins;
  const extensions = new InstalledStore(join(root, 'extensions'));
  const locks = new Locks();
  const subscriptions = new Set<(session: Session | null) => void>();
  const backupObservers = new Set<(id: string, status: AutomaticBackupStatus) => void>();
  const automaticBackups = new Map<string, Promise<AutomaticBackupResult>>();
  const backupStatuses = new Map<string, AutomaticBackupStatus>();
  const gameWork = new Set<Promise<unknown>>();
  let gameStarts = 0;
  const handoff = new GameHandoff(root);
  const reservations = new InstallationLocks(root);
  const interruptedRun = reservations.interrupted();
  let session: Session | null = handoff.interrupted() ?? interruptedRun;
  let runningLease: InstallationLease | undefined;
  const savePaths = async (game: StoredInstance) => (await instances.saveRoots(game)).map(({ path }) => path);
  let confirmHandoff: (() => Promise<void>) | undefined;
  let sessionAtlasVersion: string | null = null;
  let sessionAtlasSelection = 0;
  function updateAtlas(atlas: GameAtlas | null) {
    const version = atlas?.version ?? null;
    if (version !== sessionAtlasVersion) {
      sessionAtlasVersion = version;
      sessionAtlasSelection++;
    }
    return atlasDestinations(atlas, sessionAtlasSelection);
  }
  let latestEditedPanels: OverlayPanel[] = [];
  let activeProcess:
    | { sessionId: string; child: ChildProcess; stopped: () => void; stopping?: Promise<void> }
    | undefined;
  let minecraftProcess: ChildProcess | undefined;

  function notify(value: Session | null) {
    if (!value?.pid || value.protection) {
      sessionAtlasVersion = null;
      sessionAtlasSelection = 0;
      if (value) value = { ...value, destinations: value.destinations.filter((link) => link.id !== 'atlas') };
    }
    session = value;
    for (const handler of subscriptions) {
      try {
        handler(value);
      } catch {
        // A disconnected window cannot release or strand the active game.
      }
    }
  }

  function trackGameWork<T>(work: Promise<T>): Promise<T> {
    gameWork.add(work);
    const settled = () => gameWork.delete(work);
    void work.then(settled, settled);
    return work;
  }

  const instanceLock = (id: string) => `instance:${id}`;
  const savesFor = (instance: StoredInstance) =>
    new Saves(
      instances.directory(instance.id),
      async (selection) => scopedSaveRoots(instance, await instances.saveRoots(instance), selection, true),
      instance.kind,
      options.linuxRenameDirectory,
      instance.kind === 'local'
        ? { game: instance, dataDir: root, activeGames: () => instances.activeRecords() }
        : undefined,
      instance.kind === 'minecraft' ? undefined : { instances, instanceId: instance.id },
    );
  const manualHistory = (id: string) => join(instances.directory(id), 'manual-mod-change.json');
  const modStore = (id: string) =>
    new InstalledStore(join(instances.directory(id), 'installed-mods'), join(instances.gamePath(id), 'mods'));

  function closed(id: string) {
    if (session?.instanceId === id) throw new Error('Close the game before changing this instance.');
  }

  async function lockedGameFolders(current: Session) {
    const game = await instances.find(current.instanceId);
    if (current.protection && game.kind === 'local') return [game.workingDirectory];
    return (await instances.saveRoots(game)).map(({ path }) => path);
  }

  const novelPresets = createVisualNovelPresets(root, instances, locks, closed);
  let contributedPanels: OverlayPanel[] = [];
  let loaderScripts = new AbortController();
  function withClosedGame<T>(id: string, run: (game: StoredInstance) => Promise<T>) {
    return locks.run('session', () =>
      locks.run(instanceLock(id), () =>
        locks.run('save-folders', async () => {
          closed(id);
          const game = await instances.find(id);
          if (session && game.kind === 'local') {
            const active = await instances.find(session.instanceId);
            if (
              active.kind !== 'minecraft' &&
              pathOverlaps(resolve(active.executable, '..'), resolve(game.executable, '..'))
            ) {
              throw new Error('Close the game sharing this installation before managing mods.');
            }
          }
          return reservations.use(game, await savePaths(game), () => run(game));
        }),
      ),
    );
  }

  async function packTarget(game: StoredInstance) {
    if (session || game.kind !== 'local' || game.openSource || game.modProfile || game.cleanupDirectory)
      throw new Error('Choose a closed, imported game with its original files.');
    await profiles.requireRecovered(game);
    const current = await localGames.settings(game.id);
    if (current.issues.executable || current.issues.workingDirectory)
      throw new Error('Check this installation in Settings before installing a pack.');
    return current;
  }

  const profiles = createThunderstorePlay(
    root,
    instances,
    withClosedGame,
    options.linuxRenameDirectory,
    (id) => session?.instanceId === id || automaticBackups.has(id),
  );
  const workbench: Workbench = new Workbench({
    catalogUrl: options.catalogUrl,
    profile: root,
    playSignal: () => loaderScripts.signal,
    fetcher,
    find: (id) => instances.find(id),
    // The workbench holds session, instance and save-folder locks through review and commit.
    async planSave(game, folder) {
      if (game.modProfile) throw new Error('Choose Original game in Mod profiles before changing the save folder.');
      const settings = await localGames.settings(game.id);
      if (session) {
        const active = await lockedGameFolders(session);
        if (active.some((path) => pathOverlaps(path, settings.saveDirectory) || pathOverlaps(path, folder))) {
          throw new Error('Close the game sharing this save folder before changing it.');
        }
      }
      const { next } = await localGames.edit(game.id, { saveDirectory: folder }, settings.revision);
      if (!next.saveDirectory || relative(next.saveDirectory, folder))
        throw new Error('The suggested save folder moved. Review it again.');
      return {
        current: settings.saveDirectory,
        async commit(recheck) {
          await savesFor(game).recover();
          await recheck();
          await instances.write(next);
        },
      };
    },
    withClosedGame: (id, run) =>
      withClosedGame(id, async (game) => {
        await profiles.requireRecovered(game);
        return run(game);
      }),
    refreshPanels: () =>
      locks.run('session', async () => {
        const current = session;
        if (!current || current.protection) return;
        const panels = await workbench.panels(await instances.find(current.instanceId));
        if (session?.sessionId !== current.sessionId) return;
        contributedPanels = panels;
        notify({ ...session, panels: [...latestEditedPanels, ...panels].slice(0, overlayPanelLimit) });
      }),
  });

  const library = new GameLibraryStore(root, instances, workbench);

  function diagnosticInstance(id: string) {
    return instances.find(id).catch(() => {
      throw new LaunchFailure({ ...launchIssues.unknown, summary: 'The selected game instance could not be opened.' });
    });
  }

  async function modTarget(id: string): Promise<MinecraftModTarget> {
    const instance = await instances.find(id);
    if (instance.kind !== 'minecraft' || instance.minecraft.loader === 'vanilla') {
      throw new Error('Select an instance with Fabric, Forge or NeoForge to manage Minecraft mods.');
    }
    return { version: instance.minecraft.version, loader: instance.minecraft.loader };
  }

  function withSaveStore<T>(id: string, work: (saves: Saves, instance: StoredInstance) => Promise<T>) {
    return locks.run(instanceLock(id), async () => {
      const instance = await instances.find(id);
      return work(savesFor(instance), instance);
    });
  }

  function editVisualNovelSettings(
    id: string,
    patch: VisualNovelSettingsPatch,
    expectedRevision?: string,
    signal?: AbortSignal,
  ): Promise<VisualNovelSettingsResult> {
    return locks.run(instanceLock(id), async () => {
      closed(id);
      const instance = await instances.visualNovel(id);
      const revision = visualNovelSettingsRevision(instance);
      const next = await visualNovels.edit(instance, patch);
      const nextRevision = visualNovelSettingsRevision(next);
      if (revision === nextRevision) return { status: 'unchanged', instance: instanceView(instance), revision };
      if (expectedRevision !== undefined && expectedRevision !== revision) {
        return { status: 'conflict', instance: instanceView(instance), revision };
      }
      const changesSaveRoots =
        next.executable !== instance.executable ||
        next.workingDirectory !== instance.workingDirectory ||
        next.saveDirectory !== instance.saveDirectory ||
        next.renpySaveName !== instance.renpySaveName;
      const persist = () => {
        signal?.throwIfAborted();
        return next.executable !== instance.executable || next.workingDirectory !== instance.workingDirectory
          ? instances.relinkVisualNovel(next, signal)
          : instances.write(next);
      };
      const saved = changesSaveRoots
        ? await withSaveFolders(savesFor(instance), instance, true, persist)
        : await persist();
      return { status: 'changed', instance: saved, revision: nextRevision };
    });
  }

  function withSaves<T>(
    id: string,
    work: (saves: Saves, roots: SaveRoot[], instance: StoredInstance) => Promise<T>,
    needsClosed: boolean,
  ) {
    return withSaveStore(id, (saves, instance) =>
      withSaveFolders(saves, instance, needsClosed, (roots) => work(saves, roots, instance)),
    );
  }

  function withSaveFolders<T>(
    saves: Saves,
    instance: StoredInstance,
    needsClosed: boolean,
    work: (roots: SaveRoot[]) => Promise<T>,
    continuation?: InstallationLease,
  ) {
    return locks.run('save-folders', async () => {
      const roots = await instances.saveRoots(instance);
      if (needsClosed && session) {
        const current = session;
        const activeRoots = await lockedGameFolders(current);
        if (
          current.instanceId === instance.id ||
          roots.some((root) => activeRoots.some((path) => pathOverlaps(root.path, path)))
        ) {
          throw new Error('Close the game before changing its saves.');
        }
      }
      if (session && !needsClosed) return work(roots);
      const recover = async () => {
        await saves.recover();
        return work(roots);
      };
      const paths = roots.map(({ path }) => path);
      if (continuation) {
        await continuation.checkSaves(paths);
        return recover();
      }
      return reservations.use(instance, paths, recover, 'saves');
    });
  }

  function scopedSaveRoots(
    instance: StoredInstance,
    roots: SaveRoot[],
    selection?: SaveSelection,
    allowMissing = false,
  ) {
    if (!selection) return Promise.resolve(roots);
    if (instance.kind !== 'minecraft') throw new Error('Select a Minecraft instance to manage a world.');
    return minecraftWorldRoot(instances.gamePath(instance.id), selection, allowMissing).then((root) => [root]);
  }

  async function snapshotContext(instance: StoredInstance): Promise<Snapshot['minecraft']> {
    if (instance.kind !== 'minecraft') return undefined;
    const pack = await modrinthPacks.current(instances.directory(instance.id), instances.gamePath(instance.id));
    const mods = (await modStore(instance.id).list())
      .filter((item) => item.enabled)
      .map((item) => `${item.id}@${item.version}`);
    if (pack) mods.push(`${pack.name}@${pack.versionId}`);
    const loaderVersion = minecraftLoaderVersion(instance.minecraft);
    return {
      version: instance.minecraft.version,
      loader: instance.minecraft.loader,
      ...(loaderVersion && { loaderVersion }),
      mods,
    };
  }

  function backup(
    id: string,
    label?: string,
    selection?: SaveSelection,
    signal?: AbortSignal,
    beginCommit?: () => void,
  ) {
    return withSaves(
      id,
      async (saves, roots, instance) => {
        const selected = await scopedSaveRoots(instance, roots, selection);
        return saves.create(selected, await snapshotContext(instance), label, selection, signal, beginCommit);
      },
      true,
    );
  }

  function backupFailure(error: unknown) {
    return error instanceof Error && error.message.trim() ? error.message.slice(0, 320) : 'The save backup failed.';
  }

  function announceBackup(id: string, status: AutomaticBackupStatus) {
    backupStatuses.set(id, status);
    for (const observer of backupObservers) {
      try {
        observer(id, status);
      } catch {
        // A connected window can disappear while the backup runs.
      }
    }
  }

  function automaticBackup(
    id: string,
    source?: ProtectedGameReview | 'retry',
    novelSession?: Snapshot['visualNovelSession'],
  ) {
    // Transfer the running reservation to the backup without reopening shared roots.
    // A direct process can exit before the session is announced.
    const continuation = source !== 'retry' ? runningLease : undefined;
    if (continuation) runningLease = undefined;
    const active = automaticBackups.get(id);
    if (active) return continuation ? active.finally(() => continuation.release()) : active;
    let started = false;
    const work = withSaveStore<AutomaticBackupResult>(id, async (saves, instance) => {
      const requiredDestination =
        source === 'retry' ? await saves.protectedDestination() : source && protectedDestination(source);
      started = true;
      announceBackup(id, { state: 'running' });
      try {
        const snapshot = await withSaveFolders(
          saves,
          instance,
          true,
          async (roots) => {
            if (requiredDestination) {
              const review = await reviewProtectedGame(root, instances, instance);
              if (
                roots.length !== 1 ||
                roots[0]?.path !== review.saves ||
                protectedDestination(review) !== requiredDestination
              ) {
                throw protectedFailure('The game or save folder was replaced. Review the files before backing up.');
              }
            }
            return saves.createAutomatic(roots, novelSession ?? (await snapshotContext(instance)));
          },
          continuation,
        );
        return { snapshot };
      } catch (error) {
        if (error instanceof NoSaveFolderError) return { snapshot: null, priorFailure: await saves.failure() };
        await saves.recordFailure(backupFailure(error), requiredDestination).catch(() => {});
        throw error;
      }
    }).finally(() => continuation?.release());
    automaticBackups.set(id, work);
    function finish(status: AutomaticBackupStatus) {
      automaticBackups.delete(id);
      if (started) announceBackup(id, status);
    }
    void work.then(
      (result) =>
        finish(
          result.snapshot === null && result.priorFailure
            ? { state: 'failed', message: result.priorFailure }
            : { state: 'idle' },
        ),
      (error: unknown) => finish({ state: 'failed', message: backupFailure(error) }),
    );
    return work;
  }

  function withLaunchLocks<T>(id: string, work: (instance: StoredInstance) => Promise<T>, signal?: AbortSignal) {
    const locked = (key: string, run: () => Promise<T>) => locks.run(key, run, signal);
    return locked('session', () => {
      if (preparation.active(id)) throw new Error(preparationInProgress);
      return locked(instanceLock(id), () =>
        locked('save-folders', async () => {
          if (session) throw new Error('Close the current game before starting another.');
          return work(await diagnosticInstance(id));
        }),
      );
    });
  }

  function startGame(id: string, launch: (instance: StoredInstance) => Promise<Session>) {
    gameStarts++;
    // Preempt script work ahead of play. Keep the session lock until any file publication finishes.
    loaderScripts.abort();
    loaderScripts = new AbortController();
    return trackGameWork(
      withLaunchLocks(id, async (instance) => {
        const reservation = await reservations.acquire(instance, await savePaths(instance), 'run');
        // Keep the installation reserved through process tracking, save backup and loader cleanup.
        // A failed cleanup keeps its journal and the recovery claim for this instance.
        const lease: InstallationLease = {
          ...reservation,
          async release() {
            // An interrupted loader has its own journal and recovery UI. It does not change
            // the outcome of the save backup or replace the original launch failure.
            await profiles.recover(instance).catch(() => {});
            await reservation.release();
          },
        };
        runningLease = lease;
        try {
          return await launch(instance);
        } catch (error) {
          if (runningLease === lease) {
            runningLease = undefined;
            await lease.release();
          }
          throw error;
        }
      }).finally(() => {
        gameStarts--;
      }),
    );
  }

  function trackHandoff(
    observation: GameObservation,
    snapshot: (pid: number, startedAt: number) => Session,
    recording: ReturnType<typeof diagnostics.begin>,
    completeSession: Awaited<ReturnType<typeof prepareGameSession>>,
    novelSession?: Snapshot['visualNovelSession'],
  ) {
    const startedAt = Date.now();
    const start = performance.now();
    const { sandbox } = observation;
    const current: Session = { ...snapshot(observation.pid, startedAt), lifetime: observation.lifetime };
    if (sandbox) {
      current.protection = {
        platform: sandbox.review.platform,
        executable: basename(sandbox.review.executable),
        network: sandbox.network,
      };
    }
    const { instanceId: id, sessionId } = current;
    const hold = Promise.withResolvers<void>();
    trackGameWork(hold.promise);
    recording.tracking(observation.lifetime);
    trackGameWork(library.recordLaunch(id, startedAt).catch(() => {}));
    notify(current);
    void observation.ended.then(async (result) => {
      const completed = { sessionId, startedAt, elapsedMs: performance.now() - start };
      const failed = sandbox && result.code !== 0;
      const finish = async () => {
        if (sandbox?.cleanup) {
          await sandbox.cleanup().catch(() => {
            throw new Error('Could not remove the sandbox configuration. Check file access and retry.');
          });
          delete sandbox.cleanup;
        }
        await handoff.clear();
        confirmHandoff = undefined;
        const backup = failed ? runningLease?.release() : automaticBackup(id, sandbox?.review, novelSession);
        if (failed) runningLease = undefined;
        notify(null);
        await Promise.allSettled([
          backup,
          recording.handoff(result.code, result.state, sandbox?.review.platform),
          ...(result.state === 'drained' ? completeSession.map(async (complete) => complete(completed)) : []),
        ]);
        if (!session) notify(null);
        hold.resolve();
      };
      if (result.state === 'drained') {
        try {
          await finish();
          return;
        } catch {
          // Keep the same instance protected until the marker can be cleared.
        }
      }
      if (session?.sessionId !== sessionId) return;
      confirmHandoff = finish;
      if (!sandbox && result.state !== 'drained') recording.tracking('manual');
      notify({
        ...session,
        pid: 0,
        lifetime: result.state === 'drained' ? 'cleanup' : result.state,
        ...(failed && session.protection && { protection: { ...session.protection, failed: true } }),
      });
    });
    return current;
  }

  async function automaticBackupStatus(id: string): Promise<AutomaticBackupStatus> {
    const known = backupStatuses.get(id);
    if (known) {
      await instances.find(id);
      return backupStatuses.get(id) ?? known;
    }
    return withSaveStore(id, async (saves) => {
      const failure = await saves.failure();
      return failure ? { state: 'failed', message: failure } : { state: 'idle' };
    });
  }

  async function requireMinecraft(id: string) {
    const instance = await instances.find(id);
    if (instance.kind !== 'minecraft') throw new Error('Select a Minecraft instance.');
    return instance;
  }

  function worldImportVersion(instance: StoredInstance, expectedVersion?: string) {
    if (instance.kind !== 'minecraft') throw new Error('Select a Minecraft instance to import a world.');
    const version = instance.minecraft.version;
    if (expectedVersion !== undefined && expectedVersion !== version) {
      throw new Error('The destination Minecraft release changed. Preview the world import again.');
    }
    return version;
  }

  function editMinecraftInstance<T>(id: string, edit: () => Promise<T>) {
    return locks.run(instanceLock(id), async () => {
      closed(id);
      await requireMinecraft(id);
      return edit();
    });
  }

  function launchProfiles(id: string, revision?: string) {
    return locks.run(instanceLock(id), async () => {
      const instance = await requireMinecraft(id);
      const { installation } = instance;
      if (!installation || !instance.minecraft.prepared)
        throw new Error('Prepare Minecraft before checking launch profiles.');
      const selection = parseMinecraftUpgradeSelection(instance.minecraft);
      if (preparation.hasActiveJobs()) throw new Error(preparationInProgress);
      return locks.run('minecraft-resources', async () => {
        if (revision !== undefined && minecraftProcess)
          throw new Error('Close Minecraft before restoring launch profiles.');
        return minecraft.launchProfiles(id, selection, installation, revision);
      });
    });
  }

  async function settleInstanceFiles(id: string) {
    await modrinthPacks.recover(instances.directory(id), instances.gamePath(id));
    await modStore(id).recover();
    const instance = await instances.find(id);
    await locks.run('save-folders', () => savesFor(instance).recover());
  }

  function withMinecraftResources<T>(job: MinecraftPreparationJob, work: () => Promise<T>) {
    return locks.run(
      'minecraft-resources',
      async () => {
        const game = minecraftProcess;
        if (game) {
          await job.report('waiting-for-game');
          if (minecraftProcess === game) await waitForMinecraftExit(game, job.signal);
        }
        job.signal.throwIfAborted();
        return work();
      },
      job.signal,
    );
  }

  async function inPlaceVersionChangeBlocker(
    instance: MinecraftInstance,
    version: string,
    signal?: AbortSignal,
  ): Promise<MinecraftInPlaceUpgradeBlocker | null> {
    signal?.throwIfAborted();
    const { id, minecraft } = instance;
    const game = instances.gamePath(id);
    if (isEarlierMinecraftRelease(version, minecraft.version) && (await listMinecraftWorlds(game)).length)
      return 'worlds';
    if (await minecraftWorldCopyRisk(game, version, undefined, signal)) return 'newer-worlds';
    if (await modrinthPacks.current(instances.directory(id), game)) return 'modpack';
    if ((await modStore(id).list()).length || (await hasUnmanagedMinecraftMods(game, signal))) return 'mods';
    return null;
  }

  async function confirmInPlaceVersionChange(instance: MinecraftInstance, version: string, signal: AbortSignal) {
    const blocker = await inPlaceVersionChangeBlocker(instance, version, signal);
    if (blocker) throw new Error(minecraftInPlaceUpgradeMessages[blocker]);
  }

  async function runMinecraftUpgrade(
    instance: MinecraftInstance,
    job: Extract<MinecraftPreparationJob, { mode: 'upgrade' }>,
  ) {
    const { selection, upgradeMode, worldIds, worldVersionConfirmation, java, signal } = job;
    const { id } = instance;
    const downgrade = isEarlierMinecraftRelease(selection.version, instance.minecraft.version);
    const copySuffix = downgrade ? ' (downgraded copy)' : ' (upgraded copy)';
    await job.report('version');
    if (sameMinecraftSelection(instance.minecraft, selection))
      throw new Error('Choose a different Minecraft release or loader.');
    if (upgradeMode === 'in-place') await confirmInPlaceVersionChange(instance, selection.version, signal);
    let copyWorlds: MigrationWorld[] | undefined;
    if (worldIds !== undefined) {
      copyWorlds = worldIds.length > 0 ? await selectIdleWorlds(instance, worldIds, signal) : [];
    }
    if (upgradeMode === 'copy') {
      await confirmMinecraftWorldCopy(
        instances.gamePath(id),
        selection.version,
        worldVersionConfirmation,
        worldIds,
        signal,
      );
    }

    const selected = await minecraftVersions.select({ name: instance.name, ...selection }, signal);
    const settings = java ? { ...instance.minecraft.settings, java } : instance.minecraft.settings;
    const change = {
      ...selected,
      prepared: true,
      ...(settings && { settings }),
    };
    await job.report('queued');
    const installation = await withMinecraftResources(job, () => minecraft.prepare(change, job));
    const resultId = upgradeMode === 'copy' ? `game-${job.id}` : id;
    const candidate: MinecraftInstance = {
      ...instance,
      id: resultId,
      name: upgradeMode === 'copy' ? instance.name.slice(0, 120 - copySuffix.length) + copySuffix : instance.name,
      minecraft: change,
      installation,
      lastPreparationId: job.id,
    };

    await job.report('worlds');
    await locks.run(
      'save-folders',
      async () => {
        signal.throwIfAborted();
        const saves = savesFor(instance);
        if (upgradeMode === 'copy') {
          if (copyWorlds === undefined || copyWorlds.length > 0) {
            await checkMigrationSourceIdle(id);
            await saves.recover();
          }
          await instances.copyMinecraftUpgrade(
            id,
            candidate,
            signal,
            (publish) => job.commit(publish, resultId),
            copyWorlds,
            worldVersionConfirmation,
          );
          return;
        }
        await saves.recover();
        await confirmInPlaceVersionChange(instance, selection.version, signal);
        await checkLocalDirectory(instances.gamePath(id), 'Minecraft game');
        const roots = await instances.saveRoots(instance);
        const worlds = roots[0];
        if (worlds) await checkLocalDirectory(worlds.path, 'Minecraft saves');
        if (worlds && (await fileInfo(worlds.path))) {
          await saves.create(
            roots,
            await snapshotContext(instance),
            'Before Minecraft version or loader change',
            undefined,
            signal,
          );
        }
        await job.commit(() => instances.write(candidate), resultId);
      },
      signal,
    );
  }

  const preparation = createMinecraftPreparation({
    readDownloadSource: downloadSource.read,
    directory: (id) => instances.directory(id),
    withInstance: (id, work) => locks.run(instanceLock(id), work),
    async recoverCommitted(status) {
      const upgrade = status.mode === 'upgrade';
      const selection = status.selection;
      if (upgrade && (!status.upgradeMode || !selection)) return undefined;
      const id = upgrade && status.upgradeMode === 'copy' ? `game-${status.id}` : status.instanceId;
      const record = await instances.find(id).catch(() => null);
      if (record?.kind !== 'minecraft' || !record.installation) return undefined;
      if (record.lastPreparationId !== status.id) return undefined;
      if (upgrade && selection && !sameMinecraftSelection(record.minecraft, selection)) return undefined;
      return id;
    },
    async prepare(id, job) {
      closed(id);
      const instance = await requireMinecraft(id);
      if (job.mode === 'upgrade') return runMinecraftUpgrade(instance, job);
      await withMinecraftResources(job, async () => {
        const installation = await minecraft.prepare(instance.minecraft, job, instance.installation);
        await job.commit(() =>
          instances.write({
            ...instance,
            minecraft: { ...instance.minecraft, prepared: true },
            installation,
            lastPreparationId: job.id,
          }),
        );
      });
    },
  });

  async function readMinecraftPreparation(id: string) {
    const current = preparation.active(id);
    if (current) return current;
    return locks.run(instanceLock(id), async () => {
      await requireMinecraft(id);
      return preparation.read(id);
    });
  }

  function withInstanceMods<T>(
    instanceId: string,
    work: (store: InstalledStore, target: MinecraftModTarget) => Promise<T>,
    signal?: AbortSignal,
  ) {
    return locks.run(
      instanceLock(instanceId),
      async () => {
        closed(instanceId);
        const target = await modTarget(instanceId);
        await modrinthPacks.recover(instances.directory(instanceId), instances.gamePath(instanceId));
        return work(modStore(instanceId), target);
      },
      signal,
    );
  }

  async function committedModNames(id: string, store: InstalledStore) {
    const [launcher, pack] = await Promise.all([
      store.committedModNames(),
      modrinthPacks.committedModNames(instances.directory(id), instances.gamePath(id)),
    ]);
    return { launcher, pack };
  }

  async function editMods(
    instanceId: string,
    edit: (store: InstalledStore, target: MinecraftModTarget) => Promise<unknown>,
    signal?: AbortSignal,
  ) {
    await withInstanceMods(instanceId, edit, signal);
  }

  function editPackages(
    instanceId: string | undefined,
    edit: (store: InstalledStore, target?: MinecraftModTarget) => Promise<Installed[]>,
    signal?: AbortSignal,
  ) {
    if (instanceId) return editMods(instanceId, edit, signal);
    return locks.run(
      'extensions',
      async () => {
        latestEditedPanels = selectOverlayPanels(await edit(extensions));
        if (session && !session.protection)
          notify({ ...session, panels: [...latestEditedPanels, ...contributedPanels].slice(0, overlayPanelLimit) });
      },
      signal,
    );
  }

  function changeInstalledPackage(
    id: string,
    instanceId: string | undefined,
    enabled: boolean | null,
    revision?: string,
  ) {
    return editPackages(instanceId, (store) =>
      store.edit(async (current) => {
        const record = current.find((item) => item.id === id);
        if (revision !== undefined && (!record || overlayExtensionRevision(record) !== revision)) {
          throw new Error('The installed Overlay extension changed. Review it again.');
        }
        if (enabled !== null && !record) throw new Error('This package is no longer installed.');
        if (!instanceId && enabled === true && record && overlayPanelIssue(record)) {
          throw new Error('Repair this Overlay extension before enabling it.');
        }
        const next =
          enabled === null
            ? current.filter((item) => item.id !== id)
            : current.map((item) => (item.id === id ? { ...item, enabled } : item));
        return { next, artifacts: new Map() };
      }),
    );
  }

  function installCatalogPackage(ref: ReleaseRef, instanceId?: string, review?: CatalogInstallReview) {
    return editPackages(
      instanceId,
      (store, target) =>
        packages.installCatalog(store, ref, target && instanceId ? { ...target, instanceId } : undefined, review),
      review?.signal,
    );
  }

  async function publishModrinthPack(
    source: string,
    digest: string,
    preview: ModrinthPackPreview,
    control?: ModrinthPackInstallControl,
    destination: { settings?: MinecraftSettings; copyWorlds?: (game: string) => Promise<void> } = {},
  ) {
    const input = { name: preview.name, ...preview.selection };
    const signal = control?.signal;
    const selection = await minecraftVersions.select(input, signal);
    let settings = destination.settings;
    if (settings?.java.kind === 'custom') {
      const runtime = await minecraft.probeReleaseJava(selection.version, settings.java.executable, signal);
      settings = { ...settings, java: { kind: 'custom', executable: runtime.executable } };
    }
    return locks.run(
      'modrinth-instance-import',
      () =>
        instances.publishMinecraftImport(
          input,
          selection,
          async (directory, game) => {
            // The pack's internal commit is still inside the unpublished instance directory.
            await modrinthPacks.apply(directory, game, source, digest, selection, signal && { signal });
            signal?.throwIfAborted();
            await destination.copyWorlds?.(game);
          },
          settings,
          control,
        ),
      signal,
    );
  }

  async function packComparisonTarget(id: string) {
    const { minecraft } = await requireMinecraft(id);
    return { instanceDir: instances.directory(id), gameDir: instances.gamePath(id), selection: minecraft };
  }

  async function checkMigrationSourceIdle(id: string) {
    closed(id);
    if (!session) return;
    const active = await instances.find(session.instanceId);
    const activeRoots = await instances.saveRoots(active);
    const worlds = join(instances.gamePath(id), 'saves');
    if (activeRoots.some(({ path }) => pathOverlaps(path, worlds))) {
      throw new Error('Close the game before copying these worlds.');
    }
  }

  function selectIdleWorlds(instance: MinecraftInstance, worldIds: readonly string[], signal?: AbortSignal) {
    return locks.run(
      'save-folders',
      async () => {
        await checkMigrationSourceIdle(instance.id);
        await savesFor(instance).recover();
        return selectMinecraftMigrationWorlds(instances.directory(instance.id), worldIds);
      },
      signal,
    );
  }

  function launchGame(
    id: string,
    mode?: 'direct' | 'handoff' | 'confirm',
    setupRevision?: string | null,
    serverAddress?: string,
  ): Promise<Session> {
    if (mode !== undefined && mode !== 'direct' && mode !== 'handoff' && mode !== 'confirm') {
      return Promise.reject(new Error('Choose a supported game tracking mode.'));
    }
    return startGame(id, async (instance) => {
      if (serverAddress !== undefined && (instance.kind !== 'minecraft' || !instance.installation)) {
        throw new Error('Choose a prepared Minecraft Java instance to join a server.');
      }
      if (
        setupRevision !== undefined &&
        (instance.kind === 'minecraft' || instance.openSource || (setupRevision === null && instance.kind !== 'local'))
      )
        throw new Error('Choose an imported game for this launch setup.');
      if (mode && (instance.kind === 'minecraft' || instance.openSource)) {
        throw new Error('Choose an imported local game or visual novel for launcher tracking.');
      }
      if (instance.kind === 'minecraft' && preparation.hasActiveJobs()) throw new Error(preparationInProgress);
      const startupIssue =
        instance.kind === 'minecraft'
          ? launchIssues.java
          : instance.kind === 'visual-novel'
            ? visualNovelExecutableIssue
            : instance.openSource
              ? launchIssues['open-source-game']
              : launchIssues.executable;
      const recording = diagnostics.begin(id, instance.kind === 'minecraft', startupIssue);
      const completeSession = await prepareGameSession(plugins, instance.subjectId);
      const sessionId = randomUUID();
      let gameDestinations: Session['destinations'] = [];
      const snapshot = (pid: number, startedAt: number): Session => ({
        sessionId,
        instanceId: id,
        pid,
        title: instance.name,
        startedAt,
        destinations: [
          { id: 'info', label: 'Game info' },
          { id: 'guide', label: 'Find guides' },
          { id: 'community', label: 'Community' },
          ...gameDestinations,
        ],
        panels: [...latestEditedPanels, ...contributedPanels].slice(0, overlayPanelLimit),
      });
      const loadPanels = async () => {
        const atlas = await atlases.read(id).catch(() => null);
        gameDestinations = updateAtlas(atlas);
        // Use the latest committed edit if one completed during the startup ledger read.
        const previousPanels = latestEditedPanels;
        contributedPanels = await workbench.panels(instance);
        const storedPanels = await extensions
          .readCommitted()
          .then(selectOverlayPanels)
          .catch(() => []);
        if (latestEditedPanels === previousPanels) latestEditedPanels = storedPanels;
      };
      let child: ChildProcess;
      let novelSession: Snapshot['visualNovelSession'];
      try {
        await savesFor(instance)
          .recoverRestore()
          .catch(() => {
            throw new LaunchFailure(launchIssues.saves);
          });
        await profiles.recover(instance).catch(() => {
          throw new LaunchFailure(launchIssues.thunderstore);
        });
        await workbench.recoverModsForPlay(instance, () => instances.localGameLocations());
        if (instance.kind === 'minecraft' && !instance.installation) {
          throw new LaunchFailure({
            ...launchIssues.installation,
            summary: 'Prepare this Minecraft instance before launching.',
          });
        }
        if (instance.kind === 'minecraft') {
          const damaged = await modrinthPacks
            .firstDamagedDownload(instances.directory(id), instances.gamePath(id))
            .catch(() => {
              throw new LaunchFailure(launchIssues.modpack);
            });
          if (damaged) {
            throw new LaunchFailure({
              ...launchIssues.modpack,
              summary: `An installed Modrinth pack file is missing or damaged (${damaged}). Open Packs to repair it.`,
            });
          }
        }
        const installedMods = modStore(id);
        let problem: Awaited<ReturnType<InstalledStore['firstEnabledFileIssue']>>;
        try {
          if (instance.kind === 'minecraft' && instance.minecraft.loader !== 'vanilla') {
            problem = await installedMods.firstEnabledFileIssue();
          } else {
            await installedMods.recover();
          }
        } catch (error) {
          if (instance.kind === 'minecraft') {
            throw new LaunchFailure({
              ...launchIssues.mods,
              summary: 'Launcher could not recover the instance’s installed mods. Check Mods for details.',
            });
          }
          throw error;
        }
        if (problem?.fileIssue) {
          const title = problem.title.replace(/[\x00-\x1f\x7f]/gu, ' ').slice(0, 100);
          throw new LaunchFailure({
            ...launchIssues.mods,
            summary: `${title}: its installed file is ${problem.fileIssue}. Open Mods to resolve it.`,
          });
        }
        // Resolve overlay content before spawning. Even a short-lived game needs its session
        // published before the process exits so diagnostics own the outcome.
        await loadPanels();
        if (instance.kind === 'minecraft') {
          if (preparation.hasActiveJobs()) {
            throw new LaunchFailure({ ...launchIssues.unknown, summary: preparationInProgress });
          }
          child = await locks.run('minecraft-resources', async () => {
            const gamePath = instances.gamePath(id);
            await recording.prepareMinecraftCrashReports(gamePath);
            const result = await minecraft.start(
              gamePath,
              instance.installation!,
              instance.minecraft,
              (process, secret, cleanup) => {
                trackGameWork(recording.watch(process, secret, serverAddress !== undefined));
                trackGameWork(cleanup);
              },
              serverAddress,
            );
            if (result.child.exitCode === null && result.child.signalCode === null) {
              const running = result.child;
              minecraftProcess = running;
              const ended = () => {
                if (minecraftProcess === running) minecraftProcess = undefined;
                running.removeListener('exit', ended);
                running.removeListener('close', ended);
              };
              running.once('exit', ended);
              running.once('close', ended);
            }
            return result.child;
          });
        } else {
          try {
            if (instance.openSource) await openSource.verify(instance);
            const preset =
              instance.kind === 'visual-novel'
                ? await novelPresets.launch(instance, setupRevision ?? undefined)
                : undefined;
            const args =
              preset?.args ??
              (instance.kind === 'local' && !instance.openSource ? await localGames.launchArguments(instance) : []);
            if (instance.kind === 'visual-novel') novelSession = preset?.session ?? { kind: 'direct' };
            const executable = preset?.executable ?? instance.executable;
            const cwd = preset?.workingDirectory ?? instance.workingDirectory;
            await profiles.beforePlay(instance, setupRevision);
            await runningLease?.verify();
            // The instance lock covers choosing a tracking policy and starting this exact installation.
            const tracking = mode ?? (instance.openSource ? undefined : instance.tracking);
            if (mode && mode !== (instance.tracking ?? 'direct')) {
              const updated = { ...instance };
              if (mode === 'direct') delete updated.tracking;
              else updated.tracking = mode;
              await instances.write(updated);
            }
            if (tracking && tracking !== 'direct') {
              const observation = await handoff.start(
                instance,
                sessionId,
                { executable, cwd, args },
                tracking === 'handoff' ? options.gameObserver : undefined,
              );
              return trackHandoff(observation, snapshot, recording, completeSession, novelSession);
            }
            recording.directLaunch(
              instance.kind === 'visual-novel' ? (preset?.session.id ?? null) : undefined,
              args.length > 0,
            );
            child = spawn(executable, args, {
              shell: false,
              cwd,
              stdio: args.length ? 'ignore' : ['ignore', 'pipe', 'pipe'],
              windowsHide: false,
            });
          } catch (error) {
            if (error instanceof LaunchFailure) throw error;
            throw new LaunchFailure(recording.startupIssue);
          }
          trackGameWork(recording.watch(child));
        }
      } catch (error) {
        const failure = safeLaunchFailure(error);
        await recording.fail(failure).catch(() => {});
        throw failure;
      }
      let recordExit: ((end: number) => Promise<unknown>) | undefined;
      let exited = child.exitCode !== null || child.signalCode !== null;
      child.on('error', () => {});
      child.once('exit', () => {
        exited = true;
        if (activeProcess?.sessionId === sessionId) activeProcess = undefined;
        const recorded = recordExit?.(performance.now());
        if (session?.sessionId !== sessionId) return;
        const backup = automaticBackup(id, undefined, novelSession);
        trackGameWork(
          Promise.allSettled([recorded, backup]).then(() => {
            if (!session) notify(null);
          }),
        );
        notify(null);
      });
      const pid = await spawned(child).catch(async () => {
        const failure = new LaunchFailure(recording.startupIssue);
        await recording.fail(failure).catch(() => {});
        throw failure;
      });
      const startedAt = Date.now();
      if (completeSession.length) {
        const monotonicStart = performance.now();
        recordExit = (monotonicEnd) => {
          const completed = { sessionId, startedAt, elapsedMs: monotonicEnd - monotonicStart };
          return Promise.allSettled(completeSession.map(async (complete) => complete(completed)));
        };
      }
      const current = snapshot(pid, startedAt);
      if (exited) {
        void automaticBackup(id, undefined, novelSession).catch(() => {});
        throw new Error('The game exited during startup.');
      }
      activeProcess = { sessionId, child, stopped: recording.stopped };
      trackGameWork(library.recordLaunch(id, startedAt).catch(() => {}));
      notify(current);
      return current;
    });
  }

  return {
    subscribe(listener) {
      subscriptions.add(listener);
      return () => subscriptions.delete(listener);
    },
    subscribeMinecraftDownloadSource: downloadSource.subscribe,
    subscribeMinecraftSignIn: (listener) => auth.subscribeSignIn(listener),
    subscribeMinecraftPreparation: preparation.subscribe,
    subscribeLaunchReport: diagnostics.subscribe,
    subscribeAutomaticBackup(listener) {
      backupObservers.add(listener);
      return () => {
        backupObservers.delete(listener);
      };
    },
    library,
    creativeTools: new CreativeTools(root),
    gameServers: plugins['game-servers'],
    steamShortcuts: new SteamShortcuts(root, (id, work) =>
      locks.run(instanceLock(id), async () => work(await instances.find(id))),
    ),
    manualMods,
    thunderstore: new ThunderstoreProfiles(root, options.linuxRenameDirectory, manualMods),
    thunderstorePlay: profiles.api,
    minecraftFolders: new MinecraftFolders(root, instances, minecraftVersions),
    visualNovelJournal: new VisualNovelJournalStore(
      root,
      (id, work) => locks.run(instanceLock(id), async () => work(await instances.visualNovel(id))),
      footprints.status,
    ),
    ...createVisualNovelCatalog(instances, locks, fetcher),
    ...novelPresets.api,
    minecraftJars: new MinecraftJarReviews({
      instances,
      modStore,
      committedModNames,
      withInstanceMods,
      readClosed: (id, work, signal) =>
        locks.run(
          instanceLock(id),
          async () => {
            closed(id);
            return work();
          },
          signal,
        ),
    }),
    minecraftModels: new MinecraftModels(
      root,
      async (id, work) => {
        if (preparation.active(id)) throw new Error('Wait for Minecraft preparation to finish.');
        return editMinecraftInstance(id, async () => {
          if (preparation.active(id)) throw new Error('Wait for Minecraft preparation to finish.');
          const game = instances.gamePath(id);
          const instance = await requireMinecraft(id);
          return work(game, instance.minecraft.loader, async () => {
            const pack = await modrinthPacks.current(instances.directory(id), game);
            await modStore(id).recover();
            return pack;
          });
        });
      },
      (id, provider) => workbench.resourceProvider(id, provider),
    ),
    minecraftContent: new MinecraftContent(
      root,
      async (id, work) => {
        if (preparation.active(id)) throw new Error('Wait for Minecraft preparation to finish.');
        return editMinecraftInstance(id, async () => {
          if (preparation.active(id)) throw new Error('Wait for Minecraft preparation to finish.');
          const game = instances.gamePath(id);
          const instance = await requireMinecraft(id);
          return work(game, () => modrinthPacks.current(instances.directory(id), game), instance.minecraft);
        });
      },
      modrinth,
    ),
    libraryImport: createLibraryImport({
      dataDir: root,
      installations: () => instances.libraryInstallations(),
      withLibraryImport: (work, signal) => instances.withLibraryImport(work, signal),
    }),
    workbench,
    listInstances: () => instances.list(),
    restoreInstallationRecord: (id, revision) =>
      locks.run(instanceLock(id), () => {
        closed(id);
        return instances.restoreRecord(id, revision);
      }),
    async installationIdentity(id, minecraft, world) {
      const active = await instances.findActiveInstallation(id);
      if (!active || ((minecraft || world !== undefined) && active.kind !== 'minecraft')) return false;
      // Reusing a directory name after deleting a save must not inherit its previous associations.
      const directory =
        world === undefined
          ? instances.directory(id)
          : (await minecraftWorldRoot(instances.gamePath(id), { kind: 'world', id: world })).path;
      const info = await lstat(directory, { bigint: true });
      if (!info.isDirectory()) return false;
      return [active.kind, info.dev, info.ino, info.birthtimeNs].join('/');
    },
    listArchivedInstances: () => instances.listArchivedInstances(),
    reviewGameStorage: (id, action, folder) =>
      locks.run(instanceLock(id), async () => {
        closed(id);
        return storageReview(await instances.storageRecord(id), instances.directory(id), action, folder);
      }),
    applyGameStorage: (review) =>
      locks.run(instanceLock(review.instanceId), () =>
        instances.applyGameStorage(review, async (record, work) => {
          closed(record.id);
          await profiles.requireRecovered(record);
          await withSaveFolders(savesFor(record), record, true, work);
        }),
      ),
    setLocalGameArchived: (id, archived) =>
      locks.run(instanceLock(id), () =>
        instances.setLocalGameArchived(id, archived, async (instance) => {
          closed(id);
          await profiles.requireRecovered(instance);
          await withSaveFolders(savesFor(instance), instance, true, async () => {});
        }),
      ),
    visualNovelInstallations: () => instances.visualNovelInstallations(),
    waitForPreparationWork: preparation.waitForWork,
    footprintStatus: footprints.status,
    setFootprintRecording: footprints.enable,
    exportFootprints: footprints.export,
    importInstance: (input) => instances.local(input),
    importLocalGame: (input) => instances.importLocalGame(input),
    checkLocalGameExecutable: (executable, signal) => instances.checkLocalGameExecutable(executable, signal),
    readLocalGameSettings: localGames.settings,
    localGamePackTarget: (id) =>
      withClosedGame(id, async (game) => {
        const { name, executable, revision } = await packTarget(game);
        return { name, executable, revision };
      }),
    installLocalGamePack: (id, settingsRevision, input, revision, signal) =>
      withClosedGame(id, async (game) => {
        signal.throwIfAborted();
        const current = await packTarget(game);
        const folder = join(input.root, gamePackFolders[input.game]);
        if (
          current.revision !== settingsRevision ||
          pathOverlaps(folder, root) ||
          pathOverlaps(folder, current.saveDirectory)
        )
          throw new Error('Review the installation and a separate game pack folder.');
        await applyShopGamePack(input, revision, signal);
      }),
    updateLocalGameSettings: (id, patch, revision) =>
      locks.run(instanceLock(id), async () => {
        closed(id);
        const { current, next, pathsChanged } = await localGames.edit(id, patch, revision);
        await profiles.requireRecovered(current);
        if (!pathsChanged) return instances.write(next);
        if (current.modProfile)
          throw new Error('Choose Original game in Mod profiles before moving the game or its saves.');
        return withSaveFolders(savesFor(current), current, true, () =>
          libraryExecutableKey(current.executable) === libraryExecutableKey(next.executable)
            ? instances.write(next)
            : instances.registerLocalGame(next),
        );
      }),
    inspectVisualNovel: visualNovels.inspect,
    discoverVisualNovels: (directory, signal) => instances.discoverVisualNovels(directory, signal),
    searchVisualNovelSubjects: visualNovels.search,
    readLinkedVisualNovelSubject: visualNovels.linkedSubject,
    setVisualNovelAssociation: (id, change) =>
      locks.run(instanceLock(id), async () => {
        const expected = change.expectedSubjectId === null ? null : parseSubjectId(change.expectedSubjectId);
        const target = change.subjectId === null ? null : parseSubjectId(change.subjectId);
        const instance = await instances.visualNovel(id);
        const current = instance.subjectId?.toLowerCase() ?? null;
        if (target === current) return { status: 'unchanged', instance: instanceView(instance) };
        if (current !== expected) return { status: 'conflict', instance: instanceView(instance) };
        closed(id);
        const next = await visualNovels.edit(instance, { subjectId: target });
        return { status: 'changed', instance: await instances.write(next) };
      }),
    readVisualNovelSettings: visualNovels.settings,
    editVisualNovelSettings,
    async updateVisualNovelSettings(id, patch, revision) {
      const change = await editVisualNovelSettings(id, patch, revision);
      if (change.status === 'conflict') throw new Error('These visual novel settings changed. Review them again.');
      return change.instance;
    },
    listMinecraftVersions: () => minecraftVersions.listMinecraftVersions(),
    listFabricVersions: (version) => minecraftVersions.listFabricVersions(version),
    listForgeVersions: (version) => minecraftVersions.listForgeVersions(version),
    listNeoForgeVersions: (version) => minecraftVersions.listNeoForgeVersions(version),
    createMinecraft: async (input) => instances.minecraft(input, await minecraftVersions.select(input)),
    renameMinecraft: (id, name) => editMinecraftInstance(id, () => instances.renameMinecraft(id, name)),
    duplicateMinecraft: (id, name, copyWorlds) =>
      editMinecraftInstance(id, async () => {
        await settleInstanceFiles(id);
        return instances.duplicateMinecraft(id, name, copyWorlds);
      }),
    archiveMinecraft: (id) =>
      editMinecraftInstance(id, async () => {
        await settleInstanceFiles(id);
        await instances.archiveMinecraft(id);
      }),
    listArchivedMinecraft: () => instances.listArchivedMinecraft(),
    restoreArchivedMinecraft: (id) => locks.run(instanceLock(id), () => instances.restoreArchivedMinecraft(id)),
    deleteArchivedMinecraft: (id, revision) =>
      locks.run(instanceLock(id), () => instances.deleteArchivedMinecraft(id, revision)),
    setMinecraftSettings(id, patch) {
      return locks.run(instanceLock(id), async () => {
        closed(id);
        const instance = await requireMinecraft(id);
        const settings: MinecraftSettings = { java: { kind: 'managed' }, ...instance.minecraft.settings };
        if (patch.useManagedJava) settings.java = { kind: 'managed' };
        if (patch.accountId === null) delete settings.accountId;
        else if (patch.accountId !== undefined) {
          const accounts = await auth.accounts();
          if (!accounts.profiles.some(({ id }) => id === patch.accountId))
            throw new Error('Select a saved Minecraft account.');
          settings.accountId = patch.accountId;
        }
        if (patch.maxMemoryMiB === null) delete settings.maxMemoryMiB;
        else if (patch.maxMemoryMiB !== undefined) {
          const { min, max } = minecraftMemoryMiB;
          if (!Number.isInteger(patch.maxMemoryMiB) || patch.maxMemoryMiB < min || patch.maxMemoryMiB > max) {
            throw new Error(`Choose a memory limit from ${min} to ${max} MiB.`);
          }
          settings.maxMemoryMiB = patch.maxMemoryMiB;
        }
        const prepared = instance.minecraft.prepared && (!patch.useManagedJava || !!instance.installation?.javaRuntime);
        return instances.write({ ...instance, minecraft: { ...instance.minecraft, prepared, settings } });
      });
    },
    setMinecraftJava(id, executable) {
      return locks.run(instanceLock(id), async () => {
        closed(id);
        const instance = await requireMinecraft(id);
        const requiredMajor = await minecraft.requiredJavaMajor(instance.installation ?? instance.minecraft.version);
        const java = await minecraft.verifyJavaRuntime({ kind: 'custom', executable }, requiredMajor);
        return instances.write({
          ...instance,
          minecraft: {
            ...instance.minecraft,
            prepared: !!instance.installation,
            settings: { ...instance.minecraft.settings, java: { kind: 'custom', executable: java.executable } },
          },
        });
      });
    },
    readMinecraftLaunchProfiles: (id) => launchProfiles(id),
    async restoreMinecraftLaunchProfiles(id, revision) {
      if (!revision) throw new Error('Check the launch profiles before restoring.');
      await launchProfiles(id, revision);
    },
    checkMinecraftJava(id) {
      return locks.run(instanceLock(id), async () => {
        closed(id);
        const {
          minecraft: { version, settings },
          installation,
        } = await requireMinecraft(id);
        const policy = settings?.java ?? { kind: 'managed' };
        const check = () => minecraft.checkJavaRuntime(version, policy, installation);
        if (policy.kind === 'custom' || !installation?.javaRuntime) return check();
        return locks.run('minecraft-resources', () => {
          if (minecraftProcess) throw new Error('Close Minecraft before checking the managed Java runtime.');
          return check();
        });
      });
    },
    instanceFolder(id) {
      return locks.run(instanceLock(id), async () => {
        const instance = await instances.find(id);
        if (instance.kind === 'local') return localGames.folder(instance);
        await requireMinecraft(id);
        const directory = instances.gamePath(id);
        const info = await fileInfo(directory);
        if (info && !info.isDirectory()) throw new Error('The instance folder is unavailable or is a link.');
        await mkdir(directory, { recursive: true });
        return directory;
      });
    },
    async inspectModrinthPack(source, signal, id) {
      return modrinthPacks.inspect(source, signal, id ? await packComparisonTarget(id) : undefined);
    },
    searchModrinthPacks: (query, cursor) => packProvider.search(query, cursor),
    listModrinthPackVersions: (projectId, cursor) => packProvider.list(projectId, cursor),
    async stageOnlineModrinthPack(projectId, versionId, signal, id) {
      return packProvider.stage(projectId, versionId, signal, id ? await packComparisonTarget(id) : undefined);
    },
    async importModrinthPack(source, digest, preview, id, control, java) {
      if (id) {
        if (java) throw new Error('Choose a separate instance to select Java for this pack.');
        return locks.run(
          instanceLock(id),
          async () => {
            closed(id);
            const instance = await requireMinecraft(id);
            await modStore(id).recover();
            await modrinthPacks.apply(
              instances.directory(id),
              instances.gamePath(id),
              source,
              digest,
              instance.minecraft,
              control,
              preview.update?.revision,
            );
            return instanceView(instance);
          },
          control?.signal,
        );
      }
      return publishModrinthPack(source, digest, preview, control, java && { settings: { java } });
    },
    migrateModrinthPack(source, digest, preview, fromInstanceId, worldIds, control, worldVersionConfirmation, java) {
      const signal = control?.signal;
      return locks.run(
        instanceLock(fromInstanceId),
        async () => {
          closed(fromInstanceId);
          const instance = await requireMinecraft(fromInstanceId);
          const home = instances.directory(instance.id);
          const selected = await selectIdleWorlds(instance, worldIds, signal);
          await confirmMinecraftWorldCopy(
            instances.gamePath(instance.id),
            preview.selection.version,
            worldVersionConfirmation,
            worldIds,
            signal,
          );
          const { accountId, maxMemoryMiB } = instance.minecraft.settings ?? {};
          const settings: MinecraftSettings = {
            java: java ?? { kind: 'managed' },
            ...(accountId && { accountId }),
            ...(maxMemoryMiB !== undefined && { maxMemoryMiB }),
          };
          return publishModrinthPack(source, digest, preview, control, {
            settings,
            copyWorlds: (game) =>
              locks.run(
                'save-folders',
                async () => {
                  await checkMigrationSourceIdle(instance.id);
                  await copyMinecraftMigrationWorlds(home, game, selected, signal);
                  await confirmMinecraftWorldCopy(
                    game,
                    preview.selection.version,
                    worldVersionConfirmation,
                    worldIds,
                    signal,
                  );
                },
                signal,
              ),
          });
        },
        signal,
      );
    },
    currentModrinthPack(id) {
      return locks.run(instanceLock(id), async () => {
        await requireMinecraft(id);
        return modrinthPacks.current(instances.directory(id), instances.gamePath(id));
      });
    },
    repairModrinthPack(id, control) {
      return locks.run(
        instanceLock(id),
        async () => {
          closed(id);
          const instance = await requireMinecraft(id);
          await modStore(id).recover();
          return modrinthPacks.repair(instances.directory(id), instances.gamePath(id), instance.minecraft, control);
        },
        control?.signal,
      );
    },
    previewModrinthPackRollback(id) {
      return locks.run(instanceLock(id), async () => {
        await requireMinecraft(id);
        return modrinthPacks.previewRollback(instances.directory(id), instances.gamePath(id));
      });
    },
    rollbackModrinthPack(id, revision, control) {
      return locks.run(
        instanceLock(id),
        async () => {
          closed(id);
          const instance = await requireMinecraft(id);
          await modStore(id).recover();
          return modrinthPacks.restorePrevious(
            instances.directory(id),
            instances.gamePath(id),
            instance.minecraft,
            revision,
            control,
          );
        },
        control?.signal,
      );
    },
    exportModrinthPack(id, destination) {
      return locks.run(instanceLock(id), async () => {
        closed(id);
        await requireMinecraft(id);
        return modrinthPacks.export(instances.directory(id), instances.gamePath(id), destination);
      });
    },
    readMinecraftDownloadSource: downloadSource.read,
    setMinecraftDownloadSource: downloadSource.set,
    async prepareMinecraft(id) {
      await editMinecraftInstance(id, () => preparation.start(id, 'install'));
      const result = await preparation.wait(id);
      if (result?.state !== 'ready') throw new Error(result?.error ?? 'Minecraft preparation did not finish.');
      return instances.find(id).then(instanceView);
    },
    async startMinecraftPreparation(id, mode) {
      if (mode !== 'install' && mode !== 'repair') throw new Error('Choose installation or repair.');
      const active = preparation.active(id);
      if (active?.mode === 'upgrade') throw new Error('Wait for the current Minecraft change to finish.');
      if (active) return active;
      return editMinecraftInstance(id, () => preparation.start(id, mode));
    },
    async readMinecraftInPlaceUpgradeBlocker(id, version) {
      if (typeof version !== 'string' || !minecraftReleaseIdPattern.test(version)) {
        throw new Error('Choose an exact Minecraft release.');
      }
      return locks.run(instanceLock(id), async () => inPlaceVersionChangeBlocker(await requireMinecraft(id), version));
    },
    async previewMinecraftWorldCopy(id, targetVersion, worldIds) {
      if (typeof targetVersion !== 'string' || !minecraftReleaseIdPattern.test(targetVersion)) {
        throw new Error('Choose an exact Minecraft release.');
      }
      if (worldIds !== undefined) validateMinecraftWorldIds(worldIds, true);
      return locks.run(instanceLock(id), async () => {
        const instance = await requireMinecraft(id);
        return locks.run('save-folders', () =>
          minecraftWorldCopyRisk(instances.gamePath(instance.id), targetVersion, worldIds),
        );
      });
    },
    async startMinecraftUpgrade(id, selection, upgradeMode, worldIds, worldVersionConfirmation, java, expectedSource) {
      if (upgradeMode !== 'copy' && upgradeMode !== 'in-place')
        throw new Error('Choose how to change this Minecraft instance.');
      if (preparation.active(id)) throw new Error('Wait for the current Minecraft preparation to finish.');
      const requested = parseMinecraftUpgradeSelection(selection);
      if (worldIds !== undefined) {
        if (upgradeMode !== 'copy') throw new Error('Choose a separate instance to copy worlds.');
        validateMinecraftWorldIds(worldIds, true);
      }
      const chosen = worldIds === undefined ? undefined : [...worldIds];
      const source = await requireMinecraft(id);
      closed(id);
      return editMinecraftInstance(id, async () => {
        const current = await requireMinecraft(id);
        if (!sameMinecraftSelection(expectedSource ?? source.minecraft, current.minecraft)) {
          throw new Error('This Minecraft selection changed. Review the version change again.');
        }
        if (sameMinecraftSelection(current.minecraft, requested))
          throw new Error('Choose a different Minecraft release or loader.');
        return preparation.start(id, {
          mode: 'upgrade',
          selection: requested,
          upgradeMode,
          ...(chosen !== undefined && { worldIds: chosen }),
          ...(worldVersionConfirmation && { worldVersionConfirmation }),
          ...(java && { java }),
        });
      });
    },
    readMinecraftPreparation,
    activeMinecraftPreparations: async () => preparation.activeJobs(),
    async readMinecraftPreparationActivity() {
      const attempts = new Map<string, MinecraftPreparation>();
      for (const { id, kind } of await instances.list()) {
        if (kind !== 'minecraft') continue;
        const attempt = await readMinecraftPreparation(id).catch(() => null);
        if (attempt?.interrupted) attempts.set(id, attempt);
      }
      for (const attempt of preparation.activeJobs()) attempts.set(attempt.instanceId, attempt);
      return [...attempts.values()];
    },
    async cancelMinecraftPreparation(id, attemptId) {
      if (preparation.active(id)) return preparation.cancel(id, attemptId);
      return locks.run(instanceLock(id), async () => {
        await requireMinecraft(id);
        return preparation.cancel(id, attemptId);
      });
    },
    beginMinecraftSignIn: (accountId) => auth.begin(accountId),
    readMinecraftSignIn: async () => auth.readSignIn(),
    cancelMinecraftSignIn: () => auth.cancelSignIn(),
    minecraftAccount: () => auth.account(),
    minecraftAccounts: () => auth.accounts(),
    createMinecraftOfflineProfile: (input) => auth.createOffline(input),
    editMinecraftOfflineProfile: (id, input) => auth.editOffline(id, input),
    async selectMinecraftAccount(id) {
      await auth.select(id);
    },
    async forgetMinecraftAccount(id) {
      await auth.forget(id);
    },
    signOutMinecraft: () => auth.signOut(),
    launch: (id, mode, setupRevision) => launchGame(id, mode, setupRevision),
    reviewProtectedGame(id, signal) {
      return withLaunchLocks(
        id,
        async (instance) => {
          await profiles.requireRecovered(instance);
          if (instance.modProfile)
            throw protectedFailure('Choose Original game in Mod profiles before protected play.');
          await workbench.recoverModsForPlay(instance, () => instances.localGameLocations(signal), 'review');
          return reviewProtectedGame(root, instances, instance, signal);
        },
        signal,
      );
    },
    launchProtectedGame(id, revision, network) {
      if (typeof network !== 'boolean' || typeof revision !== 'string' || !/^[a-f0-9]{64}$/u.test(revision)) {
        return Promise.reject(new Error('Review protected play again.'));
      }
      return startGame(id, async (instance) => {
        const recording = diagnostics.begin(id);
        const sessionId = randomUUID();
        try {
          if (instance.kind !== 'local' || instance.openSource !== undefined) {
            throw protectedFailure('Choose an imported local game.');
          }
          await savesFor(instance)
            .recoverRestore()
            .catch(() => {
              throw new LaunchFailure(launchIssues.saves);
            });
          await workbench.recoverModsForPlay(instance, () => instances.localGameLocations());
          await profiles.requireRecovered(instance);
          if (instance.modProfile)
            throw protectedFailure('Choose Original game in Mod profiles before protected play.');
          const review = await confirmProtectedGame(root, instances, instance, revision);
          const plan = await prepareProtectedGame(review, network, sessionId);
          let observation: GameObservation;
          try {
            await verifyProtectedPlan(root, instances, review);
            await runningLease?.verify();
            observation = await handoff.startProtected(instance, review, network, plan);
          } catch (error) {
            await plan.cleanup?.().catch(() => {});
            if (error instanceof LaunchFailure) throw error;
            throw protectedFailure('Could not start the sandbox. Check system support and Library profile access.');
          }
          return trackHandoff(
            observation,
            (pid, startedAt) => ({ sessionId, instanceId: id, title: instance.name, pid, startedAt, destinations: [] }),
            recording,
            [],
          );
        } catch (error) {
          const failure = safeLaunchFailure(error);
          await recording.fail(failure).catch(() => {});
          throw failure;
        }
      });
    },
    confirmGameClosed(sessionId) {
      return trackGameWork(
        locks.run('session', async () => {
          if (!session || session.sessionId !== sessionId) throw new Error('That game session is no longer running.');
          if (session.lifetime === 'interrupted') {
            // A restart lost the monotonic clock and process handles. Never synthesize play time
            // or schedule writes against a target reconstructed from an untrusted marker.
            await handoff.clear();
            await reservations.confirmClosed();
            notify(null);
            return;
          }
          if (!confirmHandoff) throw new Error('Wait for the starting program and tracked processes to close.');
          await confirmHandoff();
        }),
      );
    },
    async stopGame(sessionId) {
      if (session?.sessionId === sessionId && session.lifetime) {
        throw new Error('Close the game normally and follow the tracking status in Launcher.');
      }
      const active = activeProcess;
      if (!active || active.sessionId !== sessionId || session?.sessionId !== sessionId) {
        throw new Error('That game session is no longer running.');
      }
      active.stopping ??= forceStop(active.child, active.stopped);
      try {
        await active.stopping;
      } finally {
        delete active.stopping;
      }
    },
    currentSession: async () => session,
    gameWorkState() {
      if (gameStarts || (session && session.lifetime !== 'interrupted')) return 'playing';
      return gameWork.size || automaticBackups.size ? 'finishing' : 'idle';
    },
    async waitForGameWork() {
      while (gameWork.size || automaticBackups.size) {
        await Promise.allSettled([...gameWork, ...automaticBackups.values()]);
      }
    },
    async readLaunchReport(id) {
      await diagnosticInstance(id);
      return diagnostics.read(id);
    },
    async launchDiagnosticText(id) {
      const instance = await diagnosticInstance(id);
      const paths = [root, instances.directory(id), homedir()];
      if (instance.kind === 'minecraft') {
        const java = instance.minecraft.settings?.java;
        if (java?.kind === 'custom') paths.push(java.executable);
      } else {
        paths.push(instance.executable, instance.workingDirectory);
        if (instance.saveDirectory) paths.push(instance.saveDirectory);
      }
      return diagnostics.copy(id, paths);
    },
    readGameAtlas: (id) => locks.run(instanceLock(id), () => atlases.read(id)),
    setGameAtlas: (id, version, href) =>
      locks.run(instanceLock(id), async () => {
        const atlas = await atlases.set(id, version, href);
        if (session?.instanceId === id && session.pid > 0 && !session.protection) {
          const other = session.destinations.filter((item) => item.id !== 'atlas');
          notify({ ...session, destinations: [...other, ...updateAtlas(atlas)] });
        }
        return atlas;
      }),
    openGameAtlas: (id, version) =>
      locks.run(instanceLock(id), async () => options.openExternal(await atlases.resolve(id, version))),
    discoverGameAtlases: (id, subject) =>
      locks.run(instanceLock(id), async () => options.openExternal(await atlases.discover(id, subject))),
    async openDestination(sessionId, destination, selection) {
      const current = session;
      if (
        !current ||
        current.sessionId !== sessionId ||
        !isDestinationId(destination) ||
        !hasGameDestination(current, destination, selection)
      ) {
        throw new Error('This game session or destination is no longer available.');
      }
      if (destination === 'atlas') {
        if (!current.pid) throw new Error('This game session has ended.');
        const version = sessionAtlasVersion;
        return locks.run(instanceLock(current.instanceId), async () => {
          const href = await atlases.resolve(current.instanceId, version);
          if (session?.sessionId !== sessionId || !session.pid) throw new Error('This game session has ended.');
          if (sessionAtlasSelection !== selection) throw new Error('The Atlas shortcut changed.');
          await options.openExternal(href);
        });
      }
      const instance = await instances.find(current.instanceId);
      if (session?.sessionId !== sessionId) throw new Error('This game session has ended.');
      await options.openExternal(openUrl(web, instance, destination));
    },
    catalogueSubjectUrl,
    openCatalogueSubject: (id) => options.openExternal(catalogueSubjectUrl(id)),
    openRezicsLibrary: () => options.openExternal(new URL('/library', web).href),
    readRezicsLibraryPage: createRezicsLibraryReader(
      options.catalogUrl,
      () => instances.list(),
      options.readRezicsLibraryToken,
      options.locale ?? 'en',
      options.fetch,
    ),
    async openGameInfo(id) {
      await options.openExternal(openUrl(web, await instances.find(id), 'info'));
    },
    listSnapshots: (id) => withSaveStore(id, (saves) => saves.list()),
    readSnapshotHistory: (id) => withSaveStore(id, (saves) => saves.history()),
    async lastBackupFailure(id) {
      await automaticBackups.get(id)?.catch(() => {});
      const status = await automaticBackupStatus(id);
      return status.state === 'failed' ? status.message : null;
    },
    automaticBackupStatus,
    retryAutomaticBackup: (id) =>
      locks.run('session', async () => {
        // A retry must not queue an unguarded backup between protected approval and session publication.
        closed(id);
        const result = await automaticBackup(id, 'retry');
        if (!result.snapshot) throw new NoSaveFolderError();
        return result.snapshot;
      }),
    listMinecraftWorlds: (id) =>
      withSaves(
        id,
        async (_saves, _roots, instance) => {
          if (instance.kind !== 'minecraft') throw new Error('Select a Minecraft instance to manage worlds.');
          return listMinecraftWorlds(instances.gamePath(id));
        },
        false,
      ),
    async inspectMinecraftWorldArchive(source, id, signal) {
      const instance = id === undefined ? undefined : await requireMinecraft(id);
      if (instance) await checkMinecraftWorldImportSource(instances.directory(instance.id), source);
      const result = await inspectMinecraftWorldArchive(source, signal);
      const targetVersion = instance?.minecraft.version;
      const archive = instance
        ? {
            ...result.archive,
            name: await suggestMinecraftWorldImportName(instances.gamePath(instance.id), result.archive.name, signal),
          }
        : result.archive;
      const versionRisk = targetVersion && minecraftWorldVersionRisk(result.archive.minecraftVersion, targetVersion);
      return { ...result, archive, ...(targetVersion && { targetVersion }), ...(versionRisk && { versionRisk }) };
    },
    importMinecraftWorldArchive: (id, source, digest, name, confirmation, expectedVersion, signal) =>
      withSaves(
        id,
        async (_saves, _roots, instance) => {
          return importMinecraftWorldArchive(
            instances.directory(id),
            instances.gamePath(id),
            source,
            digest,
            name,
            worldImportVersion(instance, expectedVersion),
            confirmation,
            signal,
            options.linuxRenameDirectory,
          );
        },
        true,
      ),
    exportMinecraftWorldArchive: (id, world, destination, signal) =>
      withSaves(
        id,
        async (_saves, _roots, instance) => {
          if (instance.kind !== 'minecraft') throw new Error('Select a Minecraft instance to export a world.');
          return exportMinecraftWorldArchive(instances.gamePath(id), world, destination, signal);
        },
        true,
      ),
    async inspectMinecraftWorldFolder(source, id, signal) {
      const instance = id === undefined ? undefined : await requireMinecraft(id);
      if (instance) await checkMinecraftWorldImportSource(instances.directory(instance.id), source);
      const result = await inspectMinecraftWorldFolder(source, signal);
      const targetVersion = instance?.minecraft.version;
      const folder = instance
        ? {
            ...result.folder,
            name: await suggestMinecraftWorldImportName(instances.gamePath(instance.id), result.folder.name, signal),
          }
        : result.folder;
      const versionRisk = targetVersion && minecraftWorldVersionRisk(result.folder.minecraftVersion, targetVersion);
      return { ...result, folder, ...(targetVersion && { targetVersion }), ...(versionRisk && { versionRisk }) };
    },
    importMinecraftWorldFolder: (id, source, digest, name, confirmation, expectedVersion, signal) =>
      withSaves(
        id,
        async (_saves, _roots, instance) => {
          signal?.throwIfAborted();
          const targetVersion = worldImportVersion(instance, expectedVersion);
          if (session) {
            const active = await instances.find(session.instanceId);
            const roots = await instances.saveRoots(active);
            const canonicalSource = await realpath(source);
            const paths = await Promise.all(roots.map(({ path }) => realpath(path).catch(() => path)));
            if (paths.some((path) => pathOverlaps(path, canonicalSource))) {
              throw new Error('Close the source game before copying its world.');
            }
          }
          return importMinecraftWorldFolder(
            instances.directory(id),
            instances.gamePath(id),
            source,
            digest,
            name,
            targetVersion,
            confirmation,
            signal,
            options.linuxRenameDirectory,
          );
        },
        true,
      ),
    createSnapshot: (
      id: string,
      label?: string,
      selection?: SaveSelection,
      signal?: AbortSignal,
      beginCommit?: () => void,
    ) =>
      backup(id, label?.trim() ? humanText(label, 120, 'snapshot label') : undefined, selection, signal, beginCommit),
    backupReviewedVisualNovel: (id, revision, signal, beginCommit) =>
      withSaves(
        id,
        (saves, roots, instance) => {
          signal.throwIfAborted();
          if (instance.kind !== 'visual-novel' || visualNovelSettingsRevision(instance) !== revision) {
            throw new Error('Review the new installation settings before backing up.');
          }
          return saves.create(roots, undefined, 'Reviewed agent backup', undefined, signal, beginCommit);
        },
        true,
      ),
    setSnapshotPinned: (id, snapshotId, pinned) => withSaveStore(id, (saves) => saves.setPinned(snapshotId, pinned)),
    deleteSnapshot: (id, snapshotId) => withSaveStore(id, (saves) => saves.delete(snapshotId)),
    localCloudHistory: (id) => withSaveStore(id, (saves) => saves.localCloudHistory()),
    checkLocalCloudFolder: (id, revision) =>
      withSaveStore(id, async (saves) => {
        await saves.checkLocalCloudFolder(revision);
      }),
    exportLocalCloudSnapshot: (id, snapshotId, destination, revision, signal) =>
      withSaveStore(id, (saves) => saves.exportSnapshot(snapshotId, destination, { revision, signal })),
    importLocalCloudSnapshot: (id, source, revision, signal, beforeCommit) =>
      withSaves(
        id,
        (saves, roots, instance) =>
          saves.importSnapshot(source, instance.kind, async () => roots, { revision, signal, beforeCommit }),
        false,
      ),
    exportSnapshot: (id, snapshotId, destination) =>
      withSaveStore(id, (saves) => saves.exportSnapshot(snapshotId, destination)),
    importSnapshot: (id, source) =>
      withSaves(
        id,
        (saves, roots, instance) =>
          saves.importSnapshot(source, instance.kind, (selection) => scopedSaveRoots(instance, roots, selection, true)),
        false,
      ),
    previewRestore: (id, snapshotId, choices) =>
      withSaves(
        id,
        async (saves, roots, instance) => {
          const selected = await scopedSaveRoots(instance, roots, await saves.selection(snapshotId), true);
          return saves.preview(snapshotId, selected, instance.minecraft?.version, choices);
        },
        false,
      ),
    restoreSnapshot: (id, snapshotId, confirmation, review) =>
      withSaves(
        id,
        async (saves, roots, instance) =>
          saves.restore(snapshotId, await snapshotContext(instance), confirmation, {
            ...(review && { review }),
            allowedRoots: await scopedSaveRoots(instance, roots, await saves.selection(snapshotId), true),
          }),
        true,
      ),
    listPackages: (kind, q, cursor) => packages.catalog.list(kind, q, cursor),
    listReleases: (id, cursor) => packages.catalog.releases(id, cursor),
    readInstalledOpenSourceRelease: (id, cursor) => openSource.readInstalledRelease(id, cursor),
    setGameUpdateChannel: (id, channel) =>
      locks.run(instanceLock(id), async () => {
        closed(id);
        await openSource.setChannel(id, channel);
      }),
    reviewOpenSourceRelease: (ref, signal?: AbortSignal) => openSource.review(ref, signal),
    listOpenSourceDownloads: (cursor) => instances.gameDownloads.list(cursor),
    discardOpenSourceDownload: (key, revision) => instances.gameDownloads.discard(key, revision),
    resolveReleaseActivation: (activation) => openSource.resolveActivation(activation),
    installReleaseActivation: (activation, revision, control) =>
      openSource.install(
        { packageId: activation.packageId, releaseId: activation.releaseId, revision },
        control,
        activation,
      ),
    async openOpenSourceCommit(ref) {
      const { release } = await openSource.confirm(ref);
      const { repository, commit } = release.provenance;
      await options.openExternal(`${repository}/commit/${commit}`);
    },
    installOpenSourceRelease: (review, control) => openSource.install(review, control),
    verifyOpenSourceGame(id, control) {
      return locks.run(
        instanceLock(id),
        async () => {
          closed(id);
          return verifyInstalledFiles(await instances.find(id), instances.directory(id), control);
        },
        control?.signal,
      );
    },
    repairOpenSourceGame(id, control?: PackageInstallControl) {
      return locks.run(
        instanceLock(id),
        async () => {
          closed(id);
          return openSource.repair(await instances.find(id), control);
        },
        control?.signal,
      );
    },
    portableMinecraftMods: (id, signal) =>
      withInstanceMods(
        id,
        (store, { loader }) =>
          portableMinecraftMods(store, instances.gamePath(id), id, loader, () => committedModNames(id, store), signal),
        signal,
      ),
    listInstalled(instanceId) {
      return locks.run(instanceId ? instanceLock(instanceId) : 'extensions', async () => {
        if (instanceId) await modTarget(instanceId);
        return (instanceId ? modStore(instanceId) : extensions).views();
      });
    },
    previewCatalogInstall: (ref, instanceId, signal) =>
      instanceId
        ? withInstanceMods(instanceId, (store, target) =>
            packages.previewCatalog(store, ref, { ...target, instanceId }, signal),
          )
        : locks.run('extensions', () => packages.previewCatalog(extensions, ref, undefined, signal), signal),
    listOverlayExtensions: () => locks.run('extensions', async () => overlayExtensionViews(await extensions.list())),
    repairOverlayExtension: (id, revision, signal) =>
      editPackages(undefined, (store) => packages.repairOverlayExtension(store, id, revision, signal)),
    reorderOverlayExtensions: (packageIds, orderRevision) =>
      editPackages(undefined, (store) => packages.reorderOverlayExtensions(store, packageIds, orderRevision)),
    changeOverlayExtension: (id, revision, enabled) => changeInstalledPackage(id, undefined, enabled, revision),
    installPackage: (ref, instanceId) => installCatalogPackage(ref, instanceId),
    installReviewedCatalogPackage: (ref, review, instanceId) => installCatalogPackage(ref, instanceId, review),
    uninstallPackage: (id, instanceId) => changeInstalledPackage(id, instanceId, null),
    setPackageEnabled: (id, enabled, instanceId) => changeInstalledPackage(id, instanceId, enabled),
    async searchMods(id, q, cursor) {
      return minecraftMods.search(q, await modTarget(id), cursor);
    },
    async modVersions(id, project) {
      return minecraftMods.versions(project, await modTarget(id));
    },
    async previewModInstall(id, versionId, signal) {
      const { store, installed, target } = await withInstanceMods(
        id,
        async (store, target) => ({
          store,
          target,
          installed: await store.list(),
        }),
        signal,
      );
      return minecraftMods.preview(store, installed, versionId, { ...target, instanceId: id }, signal);
    },
    installMod: (id, versionId, revision, control) =>
      editMods(
        id,
        (store, target) => minecraftMods.install(store, versionId, { ...target, instanceId: id }, revision, control),
        control?.signal,
      ),
    previewModState: (id, packageId, enabled) =>
      withInstanceMods(id, (store, target) => store.previewModState({ ...target, instanceId: id }, packageId, enabled)),
    applyModState: (id, packageId, enabled, revision) =>
      withInstanceMods(id, (store, target) =>
        store.applyModState({ ...target, instanceId: id }, packageId, enabled, revision),
      ),
    readMinecraftModFolder: (id) =>
      locks.run(instanceLock(id), async () => {
        const { loader } = await modTarget(id);
        const game = instances.gamePath(id);
        const folder = await existingModFolder(game);
        if (!folder) return { exists: false, files: [], duplicates: [] };
        return inspectModFolder(
          folder,
          { instanceId: id, loader },
          await committedModNames(id, modStore(id)),
          manualHistory(id),
        );
      }),
    setMinecraftManualModEnabled: (id, name, enabled, revision, undo) =>
      withInstanceMods(id, async (store, { loader }) => {
        await store.recover();
        const folder = await existingModFolder(instances.gamePath(id));
        if (!folder) throw new Error('This instance does not have a mods folder yet.');
        return setManualModEnabled(
          folder,
          { instanceId: id, loader },
          await committedModNames(id, store),
          name,
          enabled,
          revision,
          manualHistory(id),
          undo,
        );
      }),
    minecraftModFolder: (id) =>
      locks.run(instanceLock(id), async () => {
        await modTarget(id);
        return existingModFolder(instances.gamePath(id));
      }),
    repairMod: (id, packageId, file) =>
      editMods(id, (store, target) => minecraftMods.repair(store, packageId, target, file)),
    importMod: (id, file) => editMods(id, (store, target) => minecraftMods.importLocal(store, file, target)),
  };
}
