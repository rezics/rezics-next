export type HostCommandDeclaration =
  | { input: 'none'; runningHost?: true; description?: string }
  | {
      input: 'text' | 'path' | 'json' | 'json-with-base';
      argument?: string;
      runningHost?: true;
      description?: string;
    };

/** Build-time declarations. Executable entries belong to the host and desktop registries. */
export const minecraftPlugin = {
  id: 'minecraft',
  hostCommands: {
    'minecraft-versions': { input: 'none' },
    'minecraft-loaders': { input: 'json' },
    'create-minecraft': { input: 'json' },
    'rename-minecraft': { input: 'json' },
    'duplicate-minecraft': { input: 'json' },
    'archive-minecraft': { input: 'text', argument: 'instance-id' },
    'list-archived-minecraft': { input: 'none' },
    'restore-archived-minecraft': { input: 'text', argument: 'instance-id' },
    'delete-archived-minecraft': { input: 'json' },
    'set-minecraft-settings': { input: 'json' },
    'set-minecraft-java': { input: 'json' },
    'check-minecraft-java': { input: 'text', argument: 'instance-id', description: 'Check the selected Java runtime.' },
    'minecraft-download-source': {
      input: 'none',
      description: 'Read the Minecraft download preference for this Launcher profile.',
    },
    'set-minecraft-download-source': {
      input: 'text',
      argument: 'official|bmclapi',
      description: 'Choose a source for new Minecraft preparations in this profile.',
    },
    'prepare-minecraft': { input: 'json', runningHost: true },
    'preview-minecraft-version-change': { input: 'json' },
    'start-minecraft-version-change': { input: 'json', runningHost: true },
    'minecraft-preparation': { input: 'text', argument: 'instance-id' },
    'minecraft-preparations': { input: 'none' },
    'cancel-minecraft-preparation': { input: 'json' },
    'start-minecraft-sign-in': { input: 'json', runningHost: true },
    'minecraft-sign-in-status': { input: 'none' },
    'cancel-minecraft-sign-in': { input: 'none' },
    'minecraft-accounts': { input: 'none' },
    'create-minecraft-offline-profile': { input: 'json', runningHost: true },
    'edit-minecraft-offline-profile': { input: 'json', runningHost: true },
    'select-minecraft-account': { input: 'text', argument: 'account-id', runningHost: true },
    'forget-minecraft-account': { input: 'text', argument: 'account-id', runningHost: true },
    'minecraft-mod-folder': { input: 'text', argument: 'instance-id' },
    'set-minecraft-mod-file': { input: 'json' },
    'minecraft-mods': { input: 'text', argument: 'instance-id' },
    'search-minecraft-mods': { input: 'json' },
    'minecraft-mod-versions': { input: 'json' },
    'preview-minecraft-mod-install': { input: 'json' },
    'install-minecraft-mod': { input: 'json' },
    'preview-minecraft-mod-state': { input: 'json' },
    'apply-minecraft-mod-state': { input: 'json' },
    'import-minecraft-mod': { input: 'json' },
    'repair-minecraft-mod': { input: 'json' },
    'remove-minecraft-mod': { input: 'json' },
    'search-minecraft-packs': { input: 'json' },
    'minecraft-pack-versions': { input: 'json' },
    'preview-minecraft-pack': { input: 'json' },
    'install-minecraft-pack': { input: 'json' },
    'minecraft-pack': { input: 'text', argument: 'instance-id' },
    'repair-minecraft-pack': { input: 'text', argument: 'instance-id' },
    'preview-minecraft-pack-rollback': { input: 'text', argument: 'instance-id' },
    'rollback-minecraft-pack': { input: 'json' },
    'export-minecraft-pack': { input: 'json' },
    'preview-minecraft-world': { input: 'json' },
    'import-minecraft-world': { input: 'json' },
    'export-minecraft-world': { input: 'json' },
  } as const satisfies Record<string, HostCommandDeclaration>,
  desktopCommands: [
    'listMinecraftVersions',
    'listFabricVersions',
    'listForgeVersions',
    'listNeoForgeVersions',
    'createMinecraft',
    'previewMinecraftFolder',
    'importMinecraftFolder',
    'cancelMinecraftFolder',
    'renameMinecraft',
    'duplicateMinecraft',
    'archiveMinecraft',
    'listArchivedMinecraft',
    'restoreArchivedMinecraft',
    'deleteArchivedMinecraft',
    'setMinecraftSettings',
    'chooseMinecraftJava',
    'checkMinecraftJava',
    'readMinecraftLaunchProfiles',
    'restoreMinecraftLaunchProfiles',
    'chooseMinecraftUpgradeJava',
    'previewModrinthPack',
    'searchModrinthPacks',
    'listModrinthPackVersions',
    'previewOnlineModrinthPack',
    'cancelModrinthPackPreview',
    'chooseModrinthPackJava',
    'importModrinthPack',
    'cancelModrinthPackInstallation',
    'currentModrinthPack',
    'repairModrinthPack',
    'exportModrinthPack',
    'readMinecraftDownloadSource',
    'setMinecraftDownloadSource',
    'prepareMinecraft',
    'startMinecraftPreparation',
    'readMinecraftInPlaceUpgradeBlocker',
    'previewMinecraftWorldCopy',
    'startMinecraftUpgrade',
    'readMinecraftPreparation',
    'activeMinecraftPreparations',
    'readMinecraftPreparationActivity',
    'cancelMinecraftPreparation',
    'beginMinecraftSignIn',
    'readMinecraftSignIn',
    'cancelMinecraftSignIn',
    'openMicrosoftSignIn',
    'minecraftAccount',
    'minecraftAccounts',
    'createMinecraftOfflineProfile',
    'editMinecraftOfflineProfile',
    'selectMinecraftAccount',
    'forgetMinecraftAccount',
    'signOutMinecraft',
    'listMinecraftWorlds',
    'previewMinecraftWorld',
    'cancelMinecraftWorldTransfer',
    'discardMinecraftWorldPreview',
    'importMinecraftWorld',
    'exportMinecraftWorldArchive',
    'searchMods',
    'modVersions',
    'previewModInstall',
    'installMod',
    'previewModState',
    'applyModState',
    'readMinecraftModFolder',
    'readMinecraftContent',
    'searchMinecraftContent',
    'listMinecraftContentVersions',
    'previewOnlineMinecraftContent',
    'previewMinecraftContent',
    'importMinecraftContent',
    'cancelMinecraftContent',
    'setMinecraftContentEnabled',
    'openMinecraftContentFolder',
    'readMinecraftModels',
    'previewMinecraftModel',
    'importMinecraftModel',
    'cancelMinecraftModel',
    'setMinecraftModelEnabled',
    'openMinecraftModelsFolder',
    'setMinecraftManualModEnabled',
    'openMinecraftModFolder',
    'repairMod',
    'previewMinecraftJar',
    'confirmMinecraftJar',
    'cancelMinecraftJar',
  ],
  instanceKind: 'minecraft',
  collection: { id: 'rezics.minecraft', title: 'Minecraft' },
  createsInstance: true,
  contributesLocalImport: false,
  gamePanels: {
    overview: 'overview',
    version: 'game',
    mods: 'game',
    models: 'game',
    packs: 'game',
    content: 'game',
    settings: 'game',
  },
  libraryPanels: [],
  observesGameSessions: false,
} as const;

export const launchDiagnosticsPlugin = {
  id: 'launch-diagnostics',
  hostCommands: {
    'launch-log': { input: 'text', argument: 'instance-id', description: 'Read filtered launch diagnostics.' },
    'launch-report': { input: 'text', argument: 'instance-id', description: 'Read the structured launch outcome.' },
  } as const satisfies Record<string, HostCommandDeclaration>,
  desktopCommands: ['readLaunchReport', 'readLastLaunchFailure', 'copyLaunchDiagnostic'],
  instanceKind: 'all',
  createsInstance: false,
  contributesLocalImport: false,
  gamePanels: { logs: 'utility' },
  libraryPanels: [],
  observesGameSessions: false,
} as const;

export const visualNovelPlugin = {
  id: 'visual-novel',
  hostCommands: {
    'search-vn': { input: 'text', argument: 'query' },
    'search-vn-batch': {
      input: 'json',
      description: 'Find public REZICS visual novel candidates for up to 100 queries.',
    },
    'discover-vn': { input: 'path', argument: 'folder' },
    'inspect-vn': { input: 'json-with-base' },
    'import-vn': { input: 'json-with-base' },
    'link-vn': { input: 'json' },
    'read-vn-settings': { input: 'json' },
    'edit-vn': { input: 'json-with-base' },
  } as const satisfies Record<string, HostCommandDeclaration>,
  desktopCommands: [
    'searchVisualNovelSubjects',
    'cancelVisualNovelSubjectSearch',
    'readLinkedVisualNovelSubject',
    'inspectVisualNovel',
    'scanVisualNovelFolder',
    'discardVisualNovelScan',
    'importScannedVisualNovels',
    'readVisualNovelSettings',
    'updateVisualNovelSettings',
    'listVisualNovelJournals',
    'readVisualNovelJournal',
    'updateVisualNovelJournal',
    'importVisualNovelJournal',
    'exportVisualNovelJournal',
    'readVisualNovelCatalog',
    'readVisualNovelPresets',
    'editVisualNovelPresets',
    'saveVisualNovelCatalog',
    'searchVisualNovelCatalog',
    'cancelVisualNovelCatalogSearch',
  ],
  instanceKind: 'visual-novel',
  collection: { id: 'rezics.visual-novel', title: 'Visual novels' },
  createsInstance: false,
  contributesLocalImport: true,
  gamePanels: { overview: 'overview', journal: 'game', catalog: 'game', presets: 'game', settings: 'game' },
  libraryPanels: [],
  observesGameSessions: false,
} as const;

export const gameFootprintsPlugin = {
  id: 'game-footprints',
  hostCommands: {
    'footprint-status': { input: 'none', description: 'Read the current local recording setting and error state.' },
    'set-footprint-recording': {
      input: 'json',
      description: 'Set local recording using a JSON object with a boolean enabled field.',
    },
    'export-footprints': {
      input: 'json',
      description: 'Export JSON Lines to a new absolute .jsonl path supplied in the file field.',
    },
  } as const satisfies Record<string, HostCommandDeclaration>,
  desktopCommands: ['footprintStatus', 'setFootprintRecording', 'exportFootprints'],
  instanceKind: 'all',
  createsInstance: false,
  contributesLocalImport: false,
  gamePanels: {},
  libraryPanels: ['game-footprints'],
  observesGameSessions: true,
} as const;

export const gameServersPlugin = {
  id: 'game-servers',
  hostCommands: {
    'read-game-servers': { input: 'none', description: 'Read saved servers, recent launches and the local revision.' },
    'game-server-sources': { input: 'none', description: 'Read enabled server lists from installed extensions.' },
    'search-game-servers': {
      input: 'json',
      description: 'Search one public REZICS page by text, gameId, region or version.',
    },
    'change-game-servers': {
      input: 'json',
      description: 'Save, edit or remove a server or clear recent launches at the reviewed revision.',
    },
    'join-game-server': {
      input: 'json',
      runningHost: true,
      description: 'Start a prepared Minecraft Java instance at the selected server once.',
    },
  } as const satisfies Record<string, HostCommandDeclaration>,
  desktopCommands: [
    'readGameServers',
    'gameServerSources',
    'searchGameServers',
    'changeGameServers',
    'joinGameServer',
    'openServerSubject',
    'copyServerAddress',
    'checkMinecraftServer',
  ],
  instanceKind: 'all',
  createsInstance: false,
  contributesLocalImport: false,
  gamePanels: {},
  libraryPanels: [],
  observesGameSessions: false,
} as const;

import { localGamePlugin } from './local-game.ts';
export const bundledPluginManifests = {
  [localGamePlugin.id]: localGamePlugin,
  [minecraftPlugin.id]: minecraftPlugin,
  [launchDiagnosticsPlugin.id]: launchDiagnosticsPlugin,
  [visualNovelPlugin.id]: visualNovelPlugin,
  [gameFootprintsPlugin.id]: gameFootprintsPlugin,
  [gameServersPlugin.id]: gameServersPlugin,
};

type BundledPluginManifests = typeof bundledPluginManifests;
export type BundledPluginId = keyof BundledPluginManifests;
export type BundledHostCommand<Id extends BundledPluginId> = keyof BundledPluginManifests[Id]['hostCommands'];
export type BundledGamePanelPlacement = {
  [Id in BundledPluginId]: BundledPluginManifests[Id]['gamePanels'][keyof BundledPluginManifests[Id]['gamePanels']];
}[BundledPluginId];

export type BundledPluginEntries = {
  readonly [Id in BundledPluginId]: { readonly manifest: BundledPluginManifests[Id] };
};

export type CompletedGameSession = {
  sessionId: string;
  startedAt: number;
  elapsedMs: number;
};

export type GameSessionCompletion = (session: CompletedGameSession) => Promise<void>;
export type GameSessionObserver = (subjectId: string | undefined) => Promise<GameSessionCompletion | undefined>;
