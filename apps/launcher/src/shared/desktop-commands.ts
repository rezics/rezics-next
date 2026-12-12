import { bundledPluginManifests, type BundledPluginId } from '@rezics/launcher-contract';
import { deviceCommands } from './rezics-device';
import type { DesktopApi, DesktopRpc } from './desktop';

export const hostDesktopCommands = [
  'runCloudCommand',
  'readGameLibrary',
  'searchInstallPlatforms',
  'scanGameFolder',
  'scanSteamCovers',
  ...deviceCommands,
  'beginRezicsShelf',
  'finishRezicsShelf',
  'openRezicsShelfVerification',
  'cancelRezicsShelf',
  'cancelGameFolderScan',
  'importScannedGames',
  'editGameLibrary',
  'previewMarketplaceExample',
  'searchMarketplace',
  'searchExtensionCatalogue',
  'listExtensionVersions',
  'previewListedExtension',
  'checkExtensionListing',
  'reportExtensionListing',
  'copyMarketplaceLink',
  'listWorkbenchExtensions',
  'listExtensionActivity',
  'clearExtensionActivity',
  'chooseWorkbenchExtension',
  'previewGitHubExtension',
  'installWorkbenchExtension',
  'editWorkbenchExtension',
  'workbenchContext',
  'runWorkbenchCommand',
  'previewProviderSave',
  'applyProviderSave',
  'readWorkbenchMods',
  'previewWorkbenchMods',
  'chooseWorkbenchMod',
  'applyWorkbenchMods',
  'listInstances',
  'listArchivedInstances',
  'setLocalGameArchived',
  'overlayStatus',
  'overlayPreferences',
  'updateOverlayPreferences',
  'restartOverlay',
  'setOverlayShortcut',
  'openWebView2Download',
  'importInstance',
  'openInstanceFolder',
  'launch',
  'stopGame',
  'confirmGameClosed',
  'currentSession',
  'openDestination',
  'openRezicsLibrary',
  'openGameInfo',
  'readGameAtlas',
  'setGameAtlas',
  'openGameAtlas',
  'discoverGameAtlases',
  'readTasks',
  'cancelTask',
  'retryTask',
  'dismissTask',
  'listSnapshots',
  'readSnapshotHistory',
  'lastBackupFailure',
  'automaticBackupStatus',
  'retryAutomaticBackup',
  'createSnapshot',
  'setSnapshotPinned',
  'deleteSnapshot',
  'exportSnapshot',
  'importSnapshot',
  'previewRestore',
  'restoreSnapshot',
  'listPackages',
  'listReleases',
  'readInstalledOpenSourceRelease',
  'reviewOpenSourceRelease',
  'openOpenSourceCommit',
  'installOpenSourceRelease',
  'resolveReleaseActivation',
  'installReleaseActivation',
  'repairOpenSourceGame',
  'listInstalled',
  'previewCatalogInstall',
  'installReviewedCatalogPackage',
  'cancelPackageInstall',
  'listOverlayExtensions',
  'reorderOverlayExtensions',
  'repairOverlayExtension',
  'uninstallPackage',
  'setPackageEnabled',
  'pickPath',
] as const satisfies readonly (keyof DesktopRpc)[];

export type HostDesktopCommand = (typeof hostDesktopCommands)[number];
export type PluginDesktopCommand<Id extends BundledPluginId> =
  (typeof bundledPluginManifests)[Id]['desktopCommands'][number];
export type PluginDesktopApi<Id extends BundledPluginId> = Pick<
  DesktopApi,
  HostDesktopCommand | PluginDesktopCommand<Id> | Exclude<keyof DesktopApi, keyof DesktopRpc>
>;

type DeclaredCommand = HostDesktopCommand | PluginDesktopCommand<BundledPluginId>;
type CompleteDesktopCommands = Exclude<keyof DesktopRpc, DeclaredCommand> extends never ? (keyof DesktopRpc)[] : never;

export const desktopCommands = [
  ...hostDesktopCommands,
  ...Object.values(bundledPluginManifests).flatMap(({ desktopCommands }) => desktopCommands),
] satisfies CompleteDesktopCommands;

if (new Set(desktopCommands).size !== desktopCommands.length) {
  throw new Error('Each desktop command must have exactly one owner.');
}
