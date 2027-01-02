import type { SteamShortcutDesktopApi } from './steam-shortcuts';
import type { GamePackApi } from './game-pack';
import type { ManualModApi, PortableModApi } from './manual-mods';
import type { ProtectedGameDesktopApi } from './protected-game';
import type { CataloguePage } from './library-cloud';
import type { CloudBridge } from './cloud';
import type {
  AutomaticBackupStatus,
  FootprintExport,
  CreativeToolsApi,
  GameServerApi,
  GameVerification,
  GameVerificationProgress,
  DestinationId,
  CatalogInstallPreview,
  Instance,
  InstalledOverlayExtension,
  LauncherApi,
  LaunchSummary,
  LaunchReport,
  LaunchIssue,
  LauncherReleaseActivation,
  LibraryActivation,
  LauncherReleaseActivationResult,
  LocalInstanceInput,
  LocalGameSettingsPatch,
  MinecraftCustomJava,
  MinecraftSelection,
  MinecraftJavaPolicy,
  MinecraftUpgradeMode,
  MinecraftWorld,
  MinecraftWorldPreview,
  MinecraftWorldImportVersionRisk,
  MinecraftWorldVersionRisk,
  MinecraftPreparation,
  MinecraftRestoreVersionRisk,
  ModrinthPackPreview,
  OverlayPreferences,
  OverlayShortcut,
  PackageInstallProgress,
  ReleaseRef,
  SaveRestoreReview,
  Session,
  Snapshot,
  VisualNovelDiscovery,
  VisualNovelInspection,
  VisualNovelSubjectPage,
  WorkbenchDesktopApi,
} from '@rezics/launcher-contract';

export type Picker = 'executable' | 'workingDirectory' | 'saveDirectory';

export type LocationReview = Record<Picker, string> & {
  revision: string;
  saveAvailable: boolean;
};

type VisualNovelDirectory = VisualNovelDiscovery['installations'][number];
export type DesktopVisualNovelCandidate = VisualNovelDirectory['candidates'][number] & {
  id: number;
};
export type DesktopVisualNovelScan = Omit<VisualNovelDiscovery, 'installations'> & {
  token: string;
  installations: (Omit<VisualNovelDirectory, 'candidates'> & { candidates: DesktopVisualNovelCandidate[] })[];
};
export type VisualNovelBatchResult =
  | { status: 'error'; index: number; executable?: string; message: string }
  | (Omit<LocalInstanceInput, 'kind'> & {
      index: number;
      workingDirectory: string;
      metadata: VisualNovelInspection;
    } & ({ status: 'inspected' } | { status: 'imported' | 'existing' | 'archived'; instance: Instance }));

export type DesktopPackPreview = { token: string; preview: ModrinthPackPreview };
export type WorldImportSource = 'folder' | 'zip';
export type DesktopWorldPreview = {
  token: string;
  world: MinecraftWorldPreview;
  versionRisk?: MinecraftWorldImportVersionRisk;
};
export type PackDestination =
  | 'new-instance'
  | { kind: 'copy-worlds'; worldIds: string[]; worldVersionConfirmation?: MinecraftWorldVersionRisk };
export type OverlayFailure =
  | 'missing'
  | 'hotkey'
  | 'shortcut-mismatch'
  | 'webview2'
  | 'webview2-startup'
  | 'startup'
  | 'timeout'
  | 'exited'
  | 'session';
export type OverlayStatus =
  | { state: 'inactive' }
  | ({ sessionId: string; shortcut: OverlayShortcut } & (
      | { state: 'starting' }
      | { state: 'ready' }
      | { state: 'disabled' }
      | { state: 'failed'; reason: OverlayFailure }
    ));

export type DesktopOverlayStatus = OverlayStatus & {
  failedLink?: { sessionId: string; destination: DestinationId };
};

import type { TaskHubApi } from './task-hub';
import type { MarketplaceApi } from './marketplace';
import type { RezicsDeviceApi } from './rezics-device';
import type { RezicsShelfApi } from './rezics-shelf';
import type { MinecraftContentDesktopApi } from '@rezics/launcher-contract';
import type { MinecraftModelsDesktopApi } from '@rezics/launcher-contract';
import type { MinecraftJarDesktopApi } from '@rezics/launcher-contract';
import type { VisualNovelJournalDesktopApi, VisualNovelCatalogDesktopApi } from '@rezics/launcher-contract';
import type { LibraryDesktopApi, LibraryImportDesktopApi, MinecraftFolderDesktopApi } from '@rezics/launcher-contract';

import type { ThunderstoreApi } from './thunderstore';
import type { ResourceBridge } from './resource-api';

export type GameDiagnostics = { enabled: boolean; permitted: boolean; online: boolean };

export type DesktopApi = GameServerApi &
  ResourceBridge &
  CreativeToolsApi &
  ThunderstoreApi &
  WorkbenchDesktopApi &
  ProtectedGameDesktopApi &
  CloudBridge &
  TaskHubApi &
  GamePackApi &
  ManualModApi &
  PortableModApi &
  MarketplaceApi &
  RezicsDeviceApi &
  RezicsShelfApi &
  LibraryDesktopApi &
  MinecraftJarDesktopApi &
  MinecraftModelsDesktopApi &
  MinecraftContentDesktopApi &
  MinecraftFolderDesktopApi &
  LibraryImportDesktopApi &
  SteamShortcutDesktopApi &
  VisualNovelJournalDesktopApi &
  VisualNovelCatalogDesktopApi &
  Omit<
    LauncherApi,
    | 'verifyOpenSourceGame'
    | 'reviewGameStorage'
    | 'applyGameStorage'
    | 'searchVisualNovelCatalog'
    | 'importMod'
    | 'installMod'
    | 'previewModInstall'
    | 'repairMod'
    | 'importInstance'
    | 'updateLocalGameSettings'
    | 'discoverVisualNovels'
    | 'searchVisualNovelSubjects'
    | 'setVisualNovelAssociation'
    | 'readRezicsLibraryPage'
    | 'installPackage'
    | 'installOpenSourceRelease'
    | 'exportSnapshot'
    | 'importSnapshot'
    | 'restoreSnapshot'
    | 'inspectMinecraftWorldArchive'
    | 'importMinecraftWorldArchive'
    | 'inspectMinecraftWorldFolder'
    | 'importMinecraftWorldFolder'
    | 'exportMinecraftWorldArchive'
    | 'setMinecraftJava'
    | 'startMinecraftUpgrade'
    | 'instanceFolder'
    | 'minecraftModFolder'
    | 'inspectModrinthPack'
    | 'stageOnlineModrinthPack'
    | 'importModrinthPack'
    | 'migrateModrinthPack'
    | 'repairModrinthPack'
    | 'exportModrinthPack'
    | 'exportFootprints'
    | 'launchDiagnosticText'
  > & {
    readGameDiagnostics(accountId: string): Promise<GameDiagnostics>;
    setGameDiagnostics(accountId: string, enabled: boolean): Promise<GameDiagnostics>;
    previewCatalogInstall(ref: ReleaseRef, instanceId?: string): Promise<CatalogInstallPreview>;
    installReviewedCatalogPackage(
      ref: ReleaseRef,
      revision: string,
      attemptId: string,
      instanceId?: string,
    ): Promise<boolean>;
    installOpenSourceRelease(
      review: ReleaseRef & { revision: string },
      attemptId: string,
      fromTransfer?: boolean,
    ): Promise<Instance | false>;
    resolveReleaseActivation(activation: LauncherReleaseActivation): Promise<LauncherReleaseActivationResult>;
    installReleaseActivation(
      activation: LauncherReleaseActivation,
      revision: string,
      attemptId: string,
      fromTransfer?: boolean,
    ): Promise<Instance | false>;
    cancelPackageInstall(attemptId: string): Promise<boolean>;
    listOverlayExtensions(): Promise<InstalledOverlayExtension[]>;
    reorderOverlayExtensions(packageIds: string[], orderRevision: string): Promise<void>;
    repairOverlayExtension(packageId: string, revision: string): Promise<void>;
    exportFootprints(): Promise<FootprintExport | null>;
    reviewGameStorage(
      id: string,
      action: import('@rezics/launcher-contract').GameStorageAction,
    ): Promise<import('@rezics/launcher-contract').GameStorageReview | null>;
    applyGameStorage(revision: string): Promise<void>;
    importInstance(input: LocalInstanceInput): Promise<Awaited<ReturnType<LauncherApi['importInstance']>>>;
    reviewLocalGameLocations(id: string, patch: LocalGameSettingsPatch, revision: string): Promise<LocationReview>;
    updateLocalGameSettings(
      id: string,
      patch: LocalGameSettingsPatch,
      revision: string,
      locations?: string,
    ): Promise<Instance>;
    scanVisualNovelFolder(requestId: string): Promise<DesktopVisualNovelScan | null>;
    discardVisualNovelScan(requestId: string): Promise<void>;
    importScannedVisualNovels(token: string, candidateIds: number[]): Promise<VisualNovelBatchResult[]>;
    searchInstallGames(text: string, cursor?: string): Promise<CataloguePage>;
    searchInstallPlatforms(text: string, cursor?: string): Promise<CataloguePage>;
    searchVisualNovelSubjects(query: string, requestId?: string, cursor?: string): Promise<VisualNovelSubjectPage>;
    cancelVisualNovelSubjectSearch(requestId: string): Promise<void>;
    previewModInstall(instanceId: string, versionId: string): ReturnType<LauncherApi['previewModInstall']>;
    installMod(instanceId: string, versionId: string, revision: string, attemptId: string): Promise<boolean>;
    repairMod(instanceId: string, packageId: string, fromFile: boolean): Promise<boolean>;
    exportSnapshot(instanceId: string, snapshotId: string): Promise<string | null>;
    importSnapshot(instanceId: string): Promise<Snapshot | null>;
    restoreSnapshot(
      instanceId: string,
      snapshotId: string,
      confirmation: MinecraftRestoreVersionRisk | undefined,
      review: SaveRestoreReview,
    ): ReturnType<LauncherApi['restoreSnapshot']>;
    previewMinecraftWorld(
      instanceId: string,
      kind: WorldImportSource,
      attemptId?: string,
    ): Promise<DesktopWorldPreview | null>;
    cancelMinecraftWorldTransfer(attemptId: string): Promise<void>;
    discardMinecraftWorldPreview(token: string): Promise<void>;
    importMinecraftWorld(
      token: string,
      name: string,
      confirmNewerWorld?: boolean,
      attemptId?: string,
    ): Promise<MinecraftWorld | null>;
    exportMinecraftWorldArchive(instanceId: string, worldId: string, attemptId?: string): Promise<string | null>;
    chooseMinecraftJava(instanceId: string): Promise<Instance | null>;
    startMinecraftUpgrade(
      instanceId: string,
      selection: MinecraftSelection,
      mode: MinecraftUpgradeMode,
      worldIds: readonly string[] | undefined,
      confirmation: MinecraftWorldVersionRisk | undefined,
      java: MinecraftJavaPolicy | undefined,
      expectedSource: MinecraftSelection,
    ): Promise<MinecraftPreparation>;
    chooseMinecraftUpgradeJava(instanceId: string, version: string): Promise<MinecraftCustomJava | null>;
    openInstanceFolder(instanceId: string): Promise<void>;
    openMinecraftModFolder(instanceId: string): Promise<void>;
    previewModrinthPack(instanceId?: string): Promise<DesktopPackPreview | null>;
    previewOnlineModrinthPack(
      projectId: string,
      versionId: string,
      instanceId?: string,
    ): Promise<DesktopPackPreview | null>;
    cancelModrinthPackPreview(): Promise<void>;
    chooseModrinthPackJava(token: string): Promise<MinecraftCustomJava | null>;
    importModrinthPack(
      token: string,
      destination?: PackDestination,
      attemptId?: string,
      useSelectedJava?: boolean,
    ): Promise<Instance | null>;
    cancelModrinthPackInstallation(token: string, attemptId: string): Promise<boolean>;
    repairModrinthPack(instanceId: string, attemptId: string): Promise<number | null>;
    exportModrinthPack(instanceId: string): Promise<boolean>;
    pickPath(kind: Picker): Promise<string | null>;
    overlayStatus(): Promise<DesktopOverlayStatus>;
    overlayPreferences(): Promise<OverlayPreferences>;
    updateOverlayPreferences(patch: Partial<OverlayPreferences>): Promise<OverlayPreferences>;
    restartOverlay(sessionId: string): Promise<void>;
    setOverlayShortcut(sessionId: string, shortcut: OverlayShortcut): Promise<void>;
    openWebView2Download(sessionId: string): Promise<void>;
    openMicrosoftSignIn(): Promise<void>;
    readLastLaunchFailure(
      instanceId: string,
    ): Promise<(LaunchSummary & Pick<LaunchReport, 'visualNovelSetup'> & { action: LaunchIssue['action'] }) | null>;
    copyLaunchDiagnostic(instanceId: string): Promise<boolean>;
    onSession(listener: (session: Session | null) => void): () => void;
    onOverlayStatus(listener: (value: DesktopOverlayStatus) => void): () => void;
    onOverlayPreferences(listener: (value: OverlayPreferences) => void): () => void;
    onMinecraftSignInChanged(listener: () => void): () => void;
    onMinecraftDownloadSourceChanged(listener: () => void): () => void;
    onMinecraftPreparation(listener: (preparation: MinecraftPreparation) => void): () => void;
    verifyOpenSourceGame(instanceId: string, attemptId: string): Promise<GameVerification | null>;
    cancelGameVerification(attemptId: string): Promise<void>;
    onGameVerificationProgress(listener: (attemptId: string, progress: GameVerificationProgress) => void): () => void;
    onPackageInstallProgress(listener: (attemptId: string, progress: PackageInstallProgress) => void): () => void;
    onAutomaticBackup(listener: (instanceId: string, status: AutomaticBackupStatus) => void): () => void;
    onLaunchReportChanged(listener: (instanceId: string) => void): () => void;
    onReleaseActivation(listener: (activation: LibraryActivation) => void): () => void;
    onInstalledChanged(listener: (archivedInstanceIds?: readonly string[]) => void): () => void;
    onSaveHistoryChanged(listener: (instanceId: string) => void): () => void;
    onModFolderChanged(listener: (instanceId: string) => void): () => void;
    onExtensionActivityChanged(listener: () => void): () => void;
    onExtensionsChanged(listener: () => void): () => void;
    onFootprintRecordingChanged(listener: () => void): () => void;
  };

export type DesktopRpc = Omit<
  DesktopApi,
  | 'onTasksChanged'
  | 'onRezicsDeviceChanged'
  | 'onSession'
  | 'onOverlayStatus'
  | 'onOverlayPreferences'
  | 'onMinecraftSignInChanged'
  | 'onMinecraftDownloadSourceChanged'
  | 'onMinecraftPreparation'
  | 'onGameVerificationProgress'
  | 'onPackageInstallProgress'
  | 'onAutomaticBackup'
  | 'onLaunchReportChanged'
  | 'onReleaseActivation'
  | 'onInstalledChanged'
  | 'onSaveHistoryChanged'
  | 'onModFolderChanged'
  | 'onExtensionActivityChanged'
  | 'onExtensionsChanged'
  | 'onFootprintRecordingChanged'
>;
export type RpcResult<T> = { ok: true; value: T } | { ok: false; error: string };
export const rpcChannel = 'rezics-library:call';
export const tasksChannel = 'rezics-library:tasks';
export const rezicsDeviceChannel = 'rezics-library:device';
export const sessionChannel = 'rezics-library:session';
export const overlayStatusChannel = 'rezics-library:overlay-status';
export const overlayPreferencesChannel = 'rezics-library:overlay-preferences';
export const minecraftSignInChannel = 'rezics-library:minecraft-sign-in';
export const minecraftDownloadSourceChannel = 'rezics-library:minecraft-download-source';
export const minecraftPreparationChannel = 'rezics-library:minecraft-preparation';
export const gameVerificationProgressChannel = 'rezics-library:game-verification-progress';
export const packageInstallProgressChannel = 'rezics-library:package-install-progress';
export const automaticBackupChannel = 'rezics-library:automatic-backup';
export const launchReportChangedChannel = 'rezics-library:launch-report-changed';
export const windowPickerLocaleChannel = 'rezics-library:window-picker-locale';
export const releaseActivationChannel = 'rezics-library:release-activation';
export const installedChangedChannel = 'rezics-library:installed-changed';
export const saveHistoryChangedChannel = 'rezics-library:save-history-changed';
export const modFolderChangedChannel = 'rezics-library:mod-folder-changed';
export const extensionActivityChannel = 'rezics-library:extension-activity';
export const extensionsChangedChannel = 'rezics-library:extensions-changed';
export const footprintRecordingChangedChannel = 'rezics-library:footprint-recording-changed';
