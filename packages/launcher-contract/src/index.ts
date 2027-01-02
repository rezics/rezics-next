import type { PublishedArtifact } from '@rezics/distribution/published-artifact';
import type { InstallPlatform, InstallSource } from './install-source.ts';
export * from './install-source.ts';

export const gamePackFolders = { factorio: 'mods', mindustry: 'mods', terraria: 'ResourcePacks' } as const;
export type PackGame = keyof typeof gamePackFolders;
export function gamePackVersion(game: PackGame, value: string) {
  switch (game) {
    case 'factorio':
      return /^\d{1,5}\.\d{1,5}\.\d{1,5}$/u.test(value);
    case 'mindustry':
      return /^\d{3,5}(?:\.\d{1,4})?$/u.test(value);
    case 'terraria':
      return /^1\.4\.\d{1,4}(?:\.\d{1,4})?$/u.test(value) && Number(value.split('.')[2]) >= 2;
  }
}

/** A ZIP within budget still needs a local manifest, game and destination review. */
export const GAME_PACK_FILE_LIMIT = 128 * 1024 ** 2;

export function gamePackCandidate(file: { name: string; size: number }) {
  return (
    /\.zip$/i.test(file.name) && Number.isSafeInteger(file.size) && file.size > 0 && file.size <= GAME_PACK_FILE_LIMIT
  );
}

export * from './game-clip.ts';
import type {
  MinecraftDownloadSource,
  MinecraftInPlaceUpgradeBlocker,
  MinecraftPreparation,
  MinecraftPreparationMode,
  MinecraftUpgradeMode,
} from './minecraft-preparation.ts';
import type {
  AutomaticBackupStatus,
  MinecraftRestoreVersionRisk,
  MinecraftWorld,
  MinecraftWorldArchive,
  MinecraftWorldImportVersionRisk,
  MinecraftWorldVersionRisk,
  MinecraftWorldPreview,
  SaveSelection,
} from './save-management.ts';

export * from './minecraft-preparation.ts';
export * from './save-management.ts';
export * from './bundled-plugins.ts';
export * from './workbench.ts';
export * from './extension-trust.ts';
export * from './library.ts';
export * from './minecraft-folder.ts';
export * from './minecraft-content.ts';
export * from './minecraft-models.ts';
export * from './minecraft-jar-review.ts';
export * from './minecraft-accounts.ts';
export * from './visual-novel-journal.ts';
export * from './visual-novel-catalog.ts';
import type { VisualNovelCatalogApi } from './visual-novel-catalog.ts';
import type { VisualNovelPresetsApi } from './visual-novel-presets.ts';
export * from './visual-novel-presets.ts';
import type { MinecraftOfflineApi, MinecraftSavedAccount, MinecraftPlayingAccount } from './minecraft-accounts.ts';
export * from './local-game.ts';
export * from './thunderstore.ts';
export * from './library-import.ts';
import type { LocalGameApi } from './local-game.ts';

export * from './game-atlas.ts';
export * from './game-servers.ts';
import type { GameAtlasApi } from './game-atlas.ts';

export type DestinationId = 'info' | 'guide' | 'community' | 'atlas';

// A saved view can change without changing the displayed Atlas revision. Only a number
// within the current game session crosses into Overlay. The host keeps the file version.
export type GameDestination =
  | { id: Exclude<DestinationId, 'atlas'>; label: string; selection?: never }
  | { id: 'atlas'; label: string; selection: number };

export function gameDestinationKey(link: GameDestination) {
  return link.id === 'atlas' ? `atlas:${link.selection}:${link.label}` : link.id;
}

function isAtlasSelection(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function hasGameDestination(session: Session, destination: DestinationId, selection?: number) {
  if (destination === 'atlas' ? !isAtlasSelection(selection) : selection !== undefined) return false;
  return session.destinations.some((link) => link.id === destination && link.selection === selection);
}

export function atlasChangeNotice(previous: string, destinations: readonly GameDestination[]) {
  const current = destinations.find(({ id }) => id === 'atlas');
  if (!current) return 'Atlas shortcut removed.';
  return current.label === previous
    ? 'Atlas view changed at this revision. Tab to choose again.'
    : 'Atlas revision changed. Tab to choose again.';
}

export type OverlayPanel = {
  id: string;
  title: string;
  text: string;
  destination?: Exclude<DestinationId, 'atlas'>;
};

export type Session = {
  sessionId: string;
  instanceId: string;
  protection?: {
    platform: 'linux' | 'win32';
    executable?: string;
    network?: boolean;
    failed?: boolean;
  };
  /** Direct process, sandbox client or Job Object observer. Zero while no verified process is attached. */
  pid: number;
  lifetime?: 'sandbox' | 'job' | 'manual' | 'confirm' | 'lost' | 'interrupted' | 'cleanup';
  title: string;
  startedAt: number;
  destinations: GameDestination[];
  panels?: OverlayPanel[];
};

export const overlayPanelLimit = 8;
export const overlayFrameLimit = 16_384;
export const overlaySessionFrameLimit = 32_768;
export const overlayShortcutLabels = {
  'ctrl-shift-space': 'Ctrl+Shift+Space',
  'ctrl-shift-f9': 'Ctrl+Shift+F9',
  'ctrl-shift-f10': 'Ctrl+Shift+F10',
} as const;
export type OverlayShortcut = keyof typeof overlayShortcutLabels;
export type ControllerPreferences = { primary: 'south' | 'east'; large: boolean; overlay: boolean };
export type OverlayPreferences = { enabled: boolean; shortcut: OverlayShortcut; controller?: ControllerPreferences };

export function isControllerPreferences(value: unknown): value is ControllerPreferences {
  return (
    !!value &&
    typeof value === 'object' &&
    Object.keys(value).length === 3 &&
    'primary' in value &&
    (value.primary === 'south' || value.primary === 'east') &&
    'large' in value &&
    typeof value.large === 'boolean' &&
    'overlay' in value &&
    typeof value.overlay === 'boolean'
  );
}

export const defaultOverlayShortcut: OverlayShortcut = 'ctrl-shift-space';
export function isOverlayShortcut(value: unknown): value is OverlayShortcut {
  return typeof value === 'string' && Object.hasOwn(overlayShortcutLabels, value);
}

export type OverlayInput = {
  v: 1;
  type: 'session';
  session: (Omit<Session, 'lifetime' | 'protection'> & { gameJob?: true }) | null;
};
export type OverlayOutput =
  | { v: 1; type: 'ready'; sessionFrameLimit: typeof overlaySessionFrameLimit; shortcut: OverlayShortcut }
  | { v: 1; type: 'hotkey-unavailable' }
  | { v: 1; type: 'webview2-unavailable'; runtimeDetected?: true }
  | { v: 1; type: 'session-status'; sessionId: string; attached: boolean }
  | { v: 1; type: 'open-destination'; sessionId: string; destination: DestinationId; selection?: number };

export type LocalInstanceInput = {
  installSource?: InstallSource;
  kind: 'visual-novel' | 'local';
  name: string;
  executable: string;
  workingDirectory?: string;
  saveDirectory?: string;
  renpySaveName?: string;
  subjectId?: string;
};

export type VisualNovelInspection = {
  engine: 'renpy' | 'kirikiri' | 'tyrano' | 'nscripter' | 'unknown';
  saveHint?: 'tyrano-file' | 'tyrano-browser' | 'nscripter-local';
  title?: string;
  version?: string;
  saveName?: string;
  gameSaveDirectory?: string;
  detectedSaveDirectory?: string;
};

export type VisualNovelInspectionInput = { executable: string; workingDirectory?: string };
export type VisualNovelInstallation = {
  executable: string;
  workingDirectory: string;
  instance: Instance;
  archived?: true;
};
export type VisualNovelLaunchEvidence =
  | 'renpy-bootstrap'
  | 'kirikiri-embedded-xp3'
  | 'tyrano-nw'
  | 'onscripter-runtime';
export type VisualNovelDiscovery = {
  root: string;
  installations: {
    directory: string;
    status: 'single' | 'multiple' | 'unrecognized' | 'incomplete';
    recommendedExecutable?: string;
    candidates: {
      executable: string;
      workingDirectory: string;
      metadata: VisualNovelInspection;
      platformMatch: boolean;
      launchEvidence?: VisualNovelLaunchEvidence;
      instance?: Instance;
      archived?: true;
    }[];
  }[];
  errors: { path: string; message: string }[];
};
export { rezicsSubjectIdPattern } from './subject-id.ts';
export const maxVisualNovelSubjectQueryLength = 2048;
export const maxSubjectSearchCursorLength = 4864;
export const videoGameType = 'schema:VideoGame';
/** Genre limits title discovery. The installed copy can stay linked to any game by ID. */
export type VisualNovelSubjectMatch = { id: string; title: string; type: typeof videoGameType; description?: string };
export type VisualNovelSubjectPage = { matches: VisualNovelSubjectMatch[]; next: string | null };
export type VisualNovelAssociationChange = {
  expectedSubjectId: string | null;
  subjectId: string | null;
};
export type VisualNovelAssociationResult = {
  status: 'changed' | 'unchanged' | 'conflict';
  instance: Instance;
};
export type VisualNovelSettings = Omit<LocalInstanceInput, 'kind'> & {
  revision: string;
  metadata: VisualNovelInspection | null;
};
export type VisualNovelSettingsPatch = {
  installSource?: InstallSource | null;
  name?: string;
  executable?: string;
  workingDirectory?: string | null;
  saveDirectory?: string | null;
  renpySaveName?: string | null;
  subjectId?: string | null;
};
export type VisualNovelSettingsResult = {
  status: 'changed' | 'unchanged' | 'conflict';
  instance: Instance;
  revision: string;
};

export type MinecraftLoader = 'vanilla' | 'fabric' | 'forge' | 'neoforge';

export const minecraftLoaderNames = {
  vanilla: 'Vanilla',
  fabric: 'Fabric',
  forge: 'Forge',
  neoforge: 'NeoForge',
} as const;

export type MinecraftInstanceInput = {
  name: string;
  loader: MinecraftLoader;
  version?: string;
  fabricVersion?: string;
  forgeVersion?: string;
  neoForgeVersion?: string;
  subjectId?: string;
};

export const defaultMinecraftVersion = '1.21.1';
export const defaultFabricVersion = '0.16.14';
export const minecraftReleaseIdPattern = /^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){1,2}$/u;

export function isEarlierMinecraftRelease(candidate: string, current: string) {
  if (!minecraftReleaseIdPattern.test(candidate) || !minecraftReleaseIdPattern.test(current)) return false;
  const earlier = candidate.split('.').map(Number);
  const installed = current.split('.').map(Number);
  for (let index = 0; index < 3; index++) {
    const left = earlier[index] ?? 0;
    const right = installed[index] ?? 0;
    if (left !== right) return left < right;
  }
  return false;
}

export type MinecraftVersion = { id: string; latest?: true };
export type MinecraftLoaderVersion = { id: string; stable: boolean; recommended?: boolean };
export type FabricLoaderVersion = MinecraftLoaderVersion;
export type MinecraftSelection =
  | { version: string; loader: 'vanilla' }
  | { version: string; loader: 'fabric'; fabricVersion: string }
  | { version: string; loader: 'forge'; forgeVersion: string }
  | { version: string; loader: 'neoforge'; neoForgeVersion: string };

export function minecraftLoaderVersion(selection: MinecraftSelection): string | undefined {
  switch (selection.loader) {
    case 'vanilla':
      return undefined;
    case 'fabric':
      return selection.fabricVersion;
    case 'forge':
      return selection.forgeVersion;
    case 'neoforge':
      return selection.neoForgeVersion;
  }
}

export function sameMinecraftSelection(left: MinecraftSelection, right: MinecraftSelection): boolean {
  return (
    left.version === right.version &&
    left.loader === right.loader &&
    minecraftLoaderVersion(left) === minecraftLoaderVersion(right)
  );
}

export type MinecraftCustomJava = { kind: 'custom'; executable: string };
export type MinecraftJavaPolicy = { kind: 'managed' } | MinecraftCustomJava;
export type MinecraftLaunchProfiles =
  | { state: 'ready' }
  | { state: 'unavailable'; reason: 'storage' | 'source' }
  | { state: 'repairable'; selection: MinecraftSelection; revision: string; profiles: ('game' | 'loader')[] };

export type MinecraftJavaStatus = { version: string; requiredMajor: number } & (
  | { state: 'ready'; policy: MinecraftJavaPolicy['kind']; major: number; architecture: string }
  | { state: 'needs-preparation'; policy: 'managed' }
  | { state: 'invalid'; policy: MinecraftJavaPolicy['kind']; action: 'repair' | 'settings'; message: string }
);
export type MinecraftSettings = { java: MinecraftJavaPolicy; maxMemoryMiB?: number; accountId?: string };
export type MinecraftSettingsPatch = {
  useManagedJava?: boolean;
  maxMemoryMiB?: number | null;
  accountId?: string | null;
};
export const minecraftMemoryMiB = { min: 512, max: 32768 } as const;

export type ModrinthPackUpdatePreview = {
  revision: string;
  installed: { name: string; versionId: string } | null;
  added: { path: string; bytes: number }[];
  changed: { path: string; beforeBytes: number; bytes: number }[];
  removed: { path: string; bytes: number }[];
  downloadBytes: number;
};

export type ModrinthPackPreview = {
  name: string;
  versionId: string;
  summary?: string;
  selection: MinecraftSelection;
  files: { path: string; bytes: number; client: 'required' | 'optional' | 'unsupported' }[];
  overrides: { path: string; bytes: number; kind: 'shared' | 'client' }[];
  update?: ModrinthPackUpdatePreview;
};

export type GameTracking = 'direct' | 'handoff' | 'confirm';

export type GameStorageAction = 'unlink' | 'move' | 'export' | 'uninstall' | 'cleanup';
export type GameStorageReview = {
  instanceId: string;
  title: string;
  action: GameStorageAction;
  source: string;
  destination?: string;
  copyBytes?: number;
  allocatedBytes: number;
  revision: string;
};

export type Instance = {
  storageCleanup?: boolean;
  removed?: 'unlinked' | 'uninstalled';
  updateChannel?: GameUpdateChannel;
  /** Omitted for direct process tracking. */
  tracking?: Exclude<GameTracking, 'direct'>;
  modProfile?: import('./thunderstore.ts').ActiveThunderstoreProfile;
  installSource?: InstallSource;
  id: string;
  name: string;
  kind: 'minecraft' | 'visual-novel' | 'local';
  subjectId?: string;
  minecraft?: MinecraftSelection & { prepared: boolean; settings?: MinecraftSettings };
  openSource?: OpenSourceInstallation;
};

export type ArchivedMinecraftInstance = Instance & { kind: 'minecraft'; revision: string };
export type ArchivedInstance = ArchivedMinecraftInstance | (Instance & { kind: 'local' | 'visual-novel' });
export type LocalGameArchiveChange = { status: 'archived' | 'restored' | 'unchanged'; instance: Instance };

export type RezicsLibraryQuery = {
  kind: 'visual-novels' | 'video-games';
  cursor?: string;
  installedOnly?: boolean;
  installPlatform?: InstallPlatform;
};
export type RezicsLibraryPage =
  | { status: 'authorization-required' | 'denied' | 'unavailable' | 'installations-unavailable' | 'stale-cursor' }
  | {
      status: 'ready';
      entries: { subjectId: string; title: string | null; installations: Instance[] }[];
      next: string | null;
      metadataUnavailable?: true;
      installationsUnavailable?: true;
    };

export type VisualNovelSession =
  | { kind: 'direct' }
  | { kind: 'preset'; id: string; label: string; language?: string; patch?: string };

export type Snapshot = {
  visualNovelSession?: VisualNovelSession;
  id: string;
  createdAt: string;
  label?: string;
  selection?: SaveSelection;
  pinned?: boolean;
  files: number;
  bytes: number;
  minecraft?: { version: string; loader: MinecraftLoader; loaderVersion?: string; mods: string[] };
};

export type SnapshotHistory = {
  snapshots: Snapshot[];
  issues: { id: string; reason: 'unavailable' | 'invalid-metadata' }[];
};

export const visualNovelSaveRoots = ['game', 'renpy', 'kirikiri', 'selected'] as const;
export type VisualNovelSaveRoot = (typeof visualNovelSaveRoots)[number];

export function isVisualNovelSaveRoot(value: unknown): value is VisualNovelSaveRoot {
  return visualNovelSaveRoots.some((root) => root === value);
}

export type VisualNovelRestoreChoice = { sourceId: VisualNovelSaveRoot; targetId: VisualNovelSaveRoot | null };
export type SaveRestoreResult = { recoverySnapshotId: string | null };
export type SaveRestoreReview = { revision: string; choices?: VisualNovelRestoreChoice[]; confirmShared?: true };

export type SharedSaveLocation = Pick<Instance, 'id' | 'name' | 'installSource'> & { path: string; archived?: true };

export type RestorePreview = {
  snapshot: Snapshot;
  targets: { path: string; files: number; bytes: number; sharedWith?: SharedSaveLocation[] }[];
  currentSaves: Partial<Record<string, { files: number; bytes: number }>>;
  review?: SaveRestoreReview;
  minecraftVersionRisk?: MinecraftRestoreVersionRisk;
  visualNovel?: {
    sources: { id: VisualNovelSaveRoot; files: number; bytes: number; changedLocation?: true }[];
    destinations: { id: VisualNovelSaveRoot; path: string }[];
    choices: VisualNovelRestoreChoice[];
  };
};

export type PackageKind = 'overlay-panel' | 'minecraft-mod' | 'native-game';
export type CatalogPackage = {
  id: string;
  kind: PackageKind;
  publisher: string;
  title: string;
  summary: string;
  subjectId?: string;
};
export type ReleaseRef = { packageId: string; releaseId: string };
type CatalogReleaseIdentity = { id: string; packageId: string; version: string };

export type WorkshopDetails = { license: string; changes: string };
export type AddonCatalogRelease = CatalogReleaseIdentity & {
  compatibility:
    | { kind: 'overlay-panel'; launcherRange: string }
    | { kind: 'minecraft-mod'; gameVersion: string; loader: 'fabric'; workshop?: WorkshopDetails };
  artifact: PublishedArtifact;
  requires: ReleaseRef[];
};
export const openSourceLicenses = [
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'ISC',
  'MIT',
  'MPL-2.0',
] as const;

/** Relative to the managed game folder. Only one portable child name is allowed. */
export const nativeSaveDirectory =
  /^saves(?:\/(?!(?:[Cc][Oo][Nn]|[Pp][Rr][Nn]|[Aa][Uu][Xx]|[Nn][Uu][Ll]|[Cc][Oo][Mm][0-9]|[Ll][Pp][Tt][0-9])(?![\s\S]))[A-Za-z0-9][A-Za-z0-9_-]{0,63})?(?![\s\S])/u;
export const nativeSaveFormat = /^[a-z0-9][a-z0-9._-]{0,63}(?![\s\S])/u;
export type NativeSaveDeclaration = { directory: string; format: string; portable: boolean };

export type OpenSourceArtifact = AddonCatalogRelease['artifact'] & {
  platform: 'linux' | 'win32';
  arch: 'x64' | 'arm64';
  saves?: NativeSaveDeclaration;

  /** When present, the build is a stored ZIP and this file indexes its members and reusable byte ranges. */
  payload?: PublishedArtifact;
};
/** Maximum UTF-8 JSON metadata for a four-target game proposal, including ZIP indexes and mirrors. */
export const maxGameSubmissionBytes = 128 * 1024;
export const gameChannels = ['stable', 'preview', 'test'] as const;
export type GameChannel = (typeof gameChannels)[number];
export type GameUpdateChannel = GameChannel | 'pinned';
export type OpenSourceRelease = CatalogReleaseIdentity & {
  channel?: GameChannel;
  changes?: string;
  compatibility: { kind: 'native-game' };
  provenance: { repository: string; commit: string; license: (typeof openSourceLicenses)[number] };
  artifacts: OpenSourceArtifact[];
  requires: [];
};
export type CatalogRelease = AddonCatalogRelease | OpenSourceRelease;
export type OpenSourceInstallation = ReleaseRef & { version: string; saves?: NativeSaveDeclaration };
export type OpenSourceReleaseReview = {
  local?: 'archived' | 'uninstalled' | 'cleanup';
  /** The original managed location for a reinstall with retained saves. */
  restoreDirectory?: string;
  revision: string;
  package: CatalogPackage;
  release: OpenSourceRelease;
  artifact: OpenSourceArtifact;
  /** Local observations are independent of the publisher's release revision. */
  retainedBytes?: number;
  retainedIndexBytes?: number;
  space: PackageInstallSpace;
};

export type OpenSourceArtifactIdentity = Pick<OpenSourceArtifact, 'platform' | 'arch' | 'size' | 'sha256'> & {
  payload?: Pick<PublishedArtifact, 'size' | 'sha256'>;
};

export type GameFileCheck = 'verified' | 'missing' | 'changed' | 'blocked';
export type GameVerificationProgress = {
  phase: 'index' | 'files' | 'recovery';
  checked: number;
  total: number;
  problems: number;
};
export type GameVerificationControl = {
  signal?: AbortSignal | undefined;
  report?: (progress: GameVerificationProgress) => void;
};
export type GameVerification = ReleaseRef & {
  instanceId: string;
  version: string;
  artifact: OpenSourceArtifactIdentity;
  /** Installed file counts exclude the recovery artifact and its optional index. */
  checked: number;
  missing: number;
  changed: number;
  blocked: number;
  examples: { path: string; status: Exclude<GameFileCheck, 'verified'> }[];
  index?: GameFileCheck;
  recovery: GameFileCheck;
  next: 'none' | 'repair-local' | 'repair-online' | 'check-access';
};

export function nativeBuildIdentity({
  platform,
  arch,
  size,
  sha256,
  payload,
}: OpenSourceArtifactIdentity): OpenSourceArtifactIdentity {
  return { platform, arch, size, sha256, ...(payload && { payload: { size: payload.size, sha256: payload.sha256 } }) };
}

export function sameNativeBuild(left: OpenSourceArtifactIdentity, right: OpenSourceArtifactIdentity) {
  return (
    left.platform === right.platform &&
    left.arch === right.arch &&
    left.size === right.size &&
    left.sha256 === right.sha256 &&
    left.payload?.size === right.payload?.size &&
    left.payload?.sha256 === right.payload?.sha256
  );
}
/** A local partial has no download location, activation ticket or authority to publish. */
export type OpenSourceDownload = OpenSourceInstallation & {
  key: string;
  revision: string;
  title: string;
  artifact: OpenSourceArtifactIdentity;
  bytes: number;
  /** Bytes present in the separately resumable file list. */
  indexBytes?: number;
  repairInstanceId?: string;
};
export type OpenSourceReplacement = Pick<OpenSourceRelease, 'id' | 'version' | 'provenance' | 'channel' | 'changes'> & {
  publisher: CatalogPackage['publisher'];
  artifact: OpenSourceArtifactIdentity;
};
export type InstalledOpenSourceRelease = {
  installed: OpenSourceInstallation & { artifact: OpenSourceArtifactIdentity };
  status: 'published' | 'metadata-changed' | 'unknown' | 'unavailable';
  updateChannel: GameUpdateChannel;
  recommendation?: { releaseId: string; notes: string };
  replacements: Page<OpenSourceReplacement> | null;
};

export type Page<T> = { items: T[]; nextCursor: string | null };

export type PackageInstallProgress =
  | { phase: 'checking' | 'staging' | 'publishing' }
  | {
      phase: 'downloading' | 'verifying';
      title: string;
      position: number;
      total: number;
      bytes: number;
      totalBytes: number;
      sourceOrigin?: string;
      reusedBytes?: number;
    };
export type PackageInstallControl = {
  /** A host-selected export folder. Valid only for the current confirmed native install. */
  gameSourceFolder?: string;
  /** Host backpressure for bytes from game download responses, before writing or comparing them. */
  receiveBytes?: (bytes: number) => Promise<void>;
  signal?: AbortSignal;
  beginCommit?: () => void;
  report?: (progress: PackageInstallProgress) => void;
};
export type CatalogInstallReview = PackageInstallControl & { revision: string };
export type PackageInstallSpace =
  | {
      status: 'ready' | 'insufficient';
      requiredBytes: string;
      availableBytes: string;
      destination?: { requiredBytes: string; availableBytes: string };
    }
  | { status: 'unavailable' | 'different-volume' | 'disconnected' };
export type CatalogInstallPreview = ReleaseRef & {
  instanceId?: string;
  space?: PackageInstallSpace;
  revision: string;
  changes: (ReleaseRef & {
    title: string;
    version: string;
    installedVersion?: string;
    action: 'install' | 'replace' | 'enable' | 'keep' | 'reinstall';
    enables?: true;
    size: number;
    sha256: string;
    /** In attempt order, without URL paths, signed query strings or redirect targets. */
    sourceOrigins: string[];
    workshop?: WorkshopDetails;
    requires: ReleaseRef[];
  })[];
};

export type ModrinthProject = { id: string; title: string; summary: string };
export type ModrinthProjectPage = Page<ModrinthProject> & { truncated?: true };
export type ModrinthVersion = {
  id: string;
  projectId: string;
  version: string;
  title: string;
  channel?: 'release' | 'beta' | 'alpha';
};
export type ModrinthInstallPreview = {
  revision: string;
  space?: PackageInstallSpace;
  release: ModrinthVersion;
  changes: (ModrinthVersion & {
    action: 'install' | 'replace' | 'enable' | 'reinstall';
    installedVersion?: string;
    enables?: true;
  })[];
};
export type ModrinthPackRelease = ModrinthVersion & {
  channel: 'release' | 'beta' | 'alpha';
  gameVersions: string[];
  loaders: string[];
  publishedAt: string;
};
export type InstalledPackage = {
  id: string;
  title: string;
  version: string;
  source: 'rezics' | 'modrinth' | 'local';
  releaseId?: string;
  enabled: boolean;
  modDetails?: {
    requires: { id: string; releaseId?: string }[];
    conflicts: { id: string; releaseId?: string }[];
    jarIds: string[];
    fileName: string;
    integrity: { size: number; algorithm: 'sha256' | 'sha512'; digest: string };
  };
  fileIssue?: 'missing' | 'damaged' | 'unavailable';
};

export type InstalledOverlayExtension = InstalledPackage & {
  releaseId: string;
  revision: string;
  orderRevision: string;
  visible: boolean;
};

export type MinecraftModStatePreview = {
  revision: string;
  enabled: boolean;
  changes: Pick<InstalledPackage, 'id' | 'title' | 'version'>[];
};

export type FabricModInfo = {
  provides: string[];
  requires: {
    id: string;
    versions: string[];
    /** One matching top-level ID or alias, preferring an active file. Versions are unchecked. */
    match?: { name: string; version: string; enabled: boolean };
  }[];
  /** Up to eight active files declaring a requirement on this ID or its aliases. */
  requiredBy?: string[];
};

export type MinecraftModFolderFile = {
  name: string;
  owner: 'launcher' | 'pack' | 'manual';
  state: 'active' | 'disabled' | 'ignored';
  revision?: string;
} & (
  | { status: 'identified'; title: string; version: string; ids: string[]; fabric?: FabricModInfo }
  | { status: 'linked' | 'unknown' }
);

export type MinecraftModFolder = {
  lastChange?: { revision: string; changedAt: number };
  exists: boolean;
  files: MinecraftModFolderFile[];
  duplicates: { id: string; files: string[] }[];
};

export type MinecraftAccount = { id: string; name: string };
export type MinecraftAccounts = {
  activeId: string | null;
  profiles: MinecraftSavedAccount[];
  persistent: boolean;
  /** Offline selections are unavailable. A caller must explicitly choose a verified profile. */
  offlineError?: string;
  playing?: MinecraftPlayingAccount;
};
export type MinecraftSignIn = { url: string; code: string; expiresAt: number };
export type MinecraftSignInStatus =
  | { state: 'idle' | 'requesting' | 'saving' | 'signed-in' }
  | { state: 'waiting'; device: MinecraftSignIn }
  | { state: 'failed'; message: string };

export type LaunchIssue = {
  kind:
    | 'account'
    | 'java'
    | 'memory'
    | 'installation'
    | 'mods'
    | 'modpack'
    | 'thunderstore'
    | 'saves'
    | 'executable'
    | 'open-source-game'
    | 'crash'
    | 'unknown';
  action:
    | 'account'
    | 'settings'
    | 'presets'
    | 'mods'
    | 'packs'
    | 'thunderstore'
    | 'repair'
    | 'open-source-repair'
    | 'saves'
    | 'none';
  summary: string;
};

export type LaunchSummary = {
  finishedAt: number;
  state: 'exited' | 'failed';
  exitCode: number | null;
  issue?: LaunchIssue['kind'];
};

export type LaunchReport = {
  visualNovelSetup?: { presetId: string | null };
  outputSuppressed?: 'launch-arguments';
  state: 'running' | 'exited' | 'failed';
  output: string;
  truncated: boolean;
  exitCode: number | null;
  signal: string | null;
  error?: string;
  issue?: LaunchIssue;
  crashReport?: { text: string; truncated: boolean };
  terminalSummaries?: LaunchSummary[];
};

export type ModrinthPackInstallControl = { signal: AbortSignal; beginCommit?: () => void };

export type FootprintExport = { manifest: string; volumes: number; records: number };

export interface LauncherApi
  extends GameAtlasApi, LocalGameApi, MinecraftOfflineApi, VisualNovelCatalogApi, VisualNovelPresetsApi {
  footprintStatus(): Promise<{ enabled: boolean; error: string | null }>;
  setFootprintRecording(enabled: boolean): Promise<{ enabled: boolean; error: string | null }>;
  exportFootprints(destination: string, replace?: boolean): Promise<FootprintExport>;
  listInstances(): Promise<Instance[]>;
  restoreInstallationRecord(instanceId: string, revision: string): Promise<Instance>;
  listArchivedInstances(): Promise<ArchivedInstance[]>;
  reviewGameStorage(id: string, action: GameStorageAction, directory?: string): Promise<GameStorageReview>;
  applyGameStorage(review: GameStorageReview): Promise<void>;
  setLocalGameArchived(instanceId: string, archived: boolean): Promise<LocalGameArchiveChange>;
  importInstance(input: LocalInstanceInput): Promise<Instance>;
  inspectVisualNovel(input: VisualNovelInspectionInput): Promise<VisualNovelInspection>;
  discoverVisualNovels(directory: string, signal?: AbortSignal): Promise<VisualNovelDiscovery>;
  searchVisualNovelSubjects(query: string, signal?: AbortSignal, cursor?: string): Promise<VisualNovelSubjectPage>;
  readLinkedVisualNovelSubject(instanceId: string): Promise<VisualNovelSubjectMatch | null>;
  setVisualNovelAssociation(
    instanceId: string,
    change: VisualNovelAssociationChange,
  ): Promise<VisualNovelAssociationResult>;
  readVisualNovelSettings(instanceId: string): Promise<VisualNovelSettings>;
  updateVisualNovelSettings(instanceId: string, patch: VisualNovelSettingsPatch, revision?: string): Promise<Instance>;
  listMinecraftVersions(): Promise<MinecraftVersion[]>;
  listFabricVersions(gameVersion: string): Promise<FabricLoaderVersion[]>;
  listForgeVersions(gameVersion: string): Promise<MinecraftLoaderVersion[]>;
  listNeoForgeVersions(gameVersion: string): Promise<MinecraftLoaderVersion[]>;
  createMinecraft(input: MinecraftInstanceInput): Promise<Instance>;
  renameMinecraft(instanceId: string, name: string): Promise<Instance>;
  duplicateMinecraft(instanceId: string, name: string, copyWorlds: boolean): Promise<Instance>;
  archiveMinecraft(instanceId: string): Promise<void>;
  listArchivedMinecraft(): Promise<ArchivedMinecraftInstance[]>;
  restoreArchivedMinecraft(instanceId: string): Promise<Instance>;
  deleteArchivedMinecraft(instanceId: string, revision: string): Promise<void>;
  setMinecraftSettings(instanceId: string, patch: MinecraftSettingsPatch): Promise<Instance>;
  setMinecraftJava(instanceId: string, executable: string): Promise<Instance>;
  readMinecraftLaunchProfiles(instanceId: string): Promise<MinecraftLaunchProfiles>;
  restoreMinecraftLaunchProfiles(instanceId: string, revision: string): Promise<void>;
  checkMinecraftJava(instanceId: string): Promise<MinecraftJavaStatus>;
  instanceFolder(instanceId: string): Promise<string>;
  inspectModrinthPack(
    source: string,
    signal?: AbortSignal,
    instanceId?: string,
  ): Promise<{ digest: string; preview: ModrinthPackPreview }>;
  searchModrinthPacks(query: string, cursor?: string): Promise<Page<ModrinthProject>>;
  listModrinthPackVersions(projectId: string, cursor?: string): Promise<Page<ModrinthPackRelease>>;
  stageOnlineModrinthPack(
    projectId: string,
    versionId: string,
    signal?: AbortSignal,
    instanceId?: string,
  ): Promise<{
    source: string;
    digest: string;
    preview: ModrinthPackPreview;
    release(): Promise<void>;
  }>;
  importModrinthPack(
    source: string,
    digest: string,
    preview: ModrinthPackPreview,
    instanceId?: string,
    control?: ModrinthPackInstallControl,
    java?: MinecraftCustomJava,
  ): Promise<Instance>;
  migrateModrinthPack(
    source: string,
    digest: string,
    preview: ModrinthPackPreview,
    fromInstanceId: string,
    worldIds: string[],
    control?: ModrinthPackInstallControl,
    worldVersionConfirmation?: MinecraftWorldVersionRisk,
    java?: MinecraftCustomJava,
  ): Promise<Instance>;
  currentModrinthPack(instanceId: string): Promise<ModrinthPackPreview | null>;
  repairModrinthPack(instanceId: string, control?: ModrinthPackInstallControl): Promise<number>;
  exportModrinthPack(instanceId: string, destination: string): Promise<string>;
  readMinecraftDownloadSource(): Promise<MinecraftDownloadSource>;
  setMinecraftDownloadSource(source: MinecraftDownloadSource): Promise<MinecraftDownloadSource>;
  prepareMinecraft(instanceId: string): Promise<Instance>;
  startMinecraftPreparation(
    instanceId: string,
    mode: Exclude<MinecraftPreparationMode, 'upgrade'>,
  ): Promise<MinecraftPreparation>;
  readMinecraftInPlaceUpgradeBlocker(
    instanceId: string,
    version: string,
  ): Promise<MinecraftInPlaceUpgradeBlocker | null>;
  previewMinecraftWorldCopy(
    instanceId: string,
    targetVersion: string,
    worldIds?: readonly string[],
  ): Promise<MinecraftWorldVersionRisk | null>;
  startMinecraftUpgrade(
    instanceId: string,
    selection: MinecraftSelection,
    mode: MinecraftUpgradeMode,
    worldIds?: readonly string[],
    worldVersionConfirmation?: MinecraftWorldVersionRisk,
    java?: MinecraftJavaPolicy,
    expectedSource?: MinecraftSelection,
  ): Promise<MinecraftPreparation>;
  readMinecraftPreparation(instanceId: string): Promise<MinecraftPreparation | null>;
  activeMinecraftPreparations(): Promise<MinecraftPreparation[]>;
  readMinecraftPreparationActivity(): Promise<MinecraftPreparation[]>;
  cancelMinecraftPreparation(instanceId: string, attemptId?: string): Promise<MinecraftPreparation | null>;
  beginMinecraftSignIn(accountId?: string): Promise<void>;
  readMinecraftSignIn(): Promise<MinecraftSignInStatus>;
  cancelMinecraftSignIn(): Promise<void>;
  minecraftAccount(): Promise<MinecraftAccount | null>;
  minecraftAccounts(): Promise<MinecraftAccounts>;
  selectMinecraftAccount(accountId: string): Promise<void>;
  forgetMinecraftAccount(accountId: string): Promise<void>;
  signOutMinecraft(): Promise<void>;
  launch(instanceId: string, mode?: GameTracking, setupRevision?: string | null): Promise<Session>;
  confirmGameClosed(sessionId: string): Promise<void>;
  stopGame(sessionId: string): Promise<void>;
  currentSession(): Promise<Session | null>;
  readLaunchReport(instanceId: string): Promise<LaunchReport | null>;
  launchDiagnosticText(instanceId: string): Promise<string | null>;
  readRezicsLibraryPage(query: RezicsLibraryQuery, signal?: AbortSignal): Promise<RezicsLibraryPage>;
  openRezicsLibrary(): Promise<void>;
  openGameInfo(instanceId: string): Promise<void>;
  openDestination(sessionId: string, destination: DestinationId, selection?: number): Promise<void>;
  listSnapshots(instanceId: string): Promise<Snapshot[]>;
  readSnapshotHistory(instanceId: string): Promise<SnapshotHistory>;
  lastBackupFailure(instanceId: string): Promise<string | null>;
  automaticBackupStatus(instanceId: string): Promise<AutomaticBackupStatus>;
  retryAutomaticBackup(instanceId: string): Promise<Snapshot>;
  listMinecraftWorlds(instanceId: string): Promise<MinecraftWorld[]>;
  inspectMinecraftWorldArchive(
    source: string,
    instanceId?: string,
    signal?: AbortSignal,
  ): Promise<{
    archive: MinecraftWorldArchive;
    digest: string;
    targetVersion?: string;
    versionRisk?: MinecraftWorldImportVersionRisk;
  }>;
  importMinecraftWorldArchive(
    instanceId: string,
    source: string,
    digest: string,
    name: string,
    confirmation?: MinecraftWorldImportVersionRisk,
    expectedVersion?: string,
    signal?: AbortSignal,
  ): Promise<MinecraftWorld>;
  exportMinecraftWorldArchive(
    instanceId: string,
    worldId: string,
    destination: string,
    signal?: AbortSignal,
  ): Promise<string>;
  inspectMinecraftWorldFolder(
    source: string,
    instanceId?: string,
    signal?: AbortSignal,
  ): Promise<{
    folder: MinecraftWorldPreview;
    digest: string;
    targetVersion?: string;
    versionRisk?: MinecraftWorldImportVersionRisk;
  }>;
  importMinecraftWorldFolder(
    instanceId: string,
    source: string,
    digest: string,
    name: string,
    confirmation?: MinecraftWorldImportVersionRisk,
    expectedVersion?: string,
    signal?: AbortSignal,
  ): Promise<MinecraftWorld>;
  createSnapshot(instanceId: string, label?: string, selection?: SaveSelection): Promise<Snapshot>;
  setSnapshotPinned(instanceId: string, snapshotId: string, pinned: boolean): Promise<void>;
  deleteSnapshot(instanceId: string, snapshotId: string): Promise<void>;
  exportSnapshot(instanceId: string, snapshotId: string, destinationFolder: string): Promise<string>;
  importSnapshot(instanceId: string, sourceFolder: string): Promise<Snapshot>;
  previewRestore(instanceId: string, snapshotId: string, choices?: VisualNovelRestoreChoice[]): Promise<RestorePreview>;
  restoreSnapshot(
    instanceId: string,
    snapshotId: string,
    confirmation?: MinecraftRestoreVersionRisk,
    review?: SaveRestoreReview,
  ): Promise<SaveRestoreResult>;
  listPackages(kind: PackageKind, q?: string, cursor?: string): Promise<Page<CatalogPackage>>;
  listReleases(packageId: string, cursor?: string): Promise<Page<CatalogRelease>>;
  readInstalledOpenSourceRelease(instanceId: string, cursor?: string): Promise<InstalledOpenSourceRelease>;
  setGameUpdateChannel(instanceId: string, channel: GameUpdateChannel): Promise<void>;
  reviewOpenSourceRelease(ref: ReleaseRef): Promise<OpenSourceReleaseReview>;
  listOpenSourceDownloads(cursor?: string): Promise<Page<OpenSourceDownload>>;
  discardOpenSourceDownload(key: string, revision: string): Promise<void>;
  openOpenSourceCommit(review: ReleaseRef & { revision: string }): Promise<void>;
  installOpenSourceRelease(
    review: ReleaseRef & { revision: string },
    control?: PackageInstallControl,
  ): Promise<Instance>;
  verifyOpenSourceGame(instanceId: string, control?: GameVerificationControl): Promise<GameVerification>;
  repairOpenSourceGame(instanceId: string): Promise<Instance>;
  listInstalled(instanceId?: string): Promise<InstalledPackage[]>;
  installPackage(ref: ReleaseRef, instanceId?: string): Promise<void>;
  uninstallPackage(packageId: string, instanceId?: string): Promise<void>;
  setPackageEnabled(packageId: string, enabled: boolean, instanceId?: string): Promise<void>;
  searchMods(instanceId: string, q: string, cursor?: string): Promise<ModrinthProjectPage>;
  modVersions(instanceId: string, projectId: string): Promise<ModrinthVersion[]>;
  previewModInstall(instanceId: string, versionId: string, signal?: AbortSignal): Promise<ModrinthInstallPreview>;
  installMod(instanceId: string, versionId: string, revision?: string, control?: PackageInstallControl): Promise<void>;
  previewModState(instanceId: string, packageId: string, enabled: boolean): Promise<MinecraftModStatePreview>;
  applyModState(instanceId: string, packageId: string, enabled: boolean, revision: string): Promise<void>;
  readMinecraftModFolder(instanceId: string): Promise<MinecraftModFolder>;
  setMinecraftManualModEnabled(
    instanceId: string,
    name: string,
    enabled: boolean,
    revision: string,
    undo?: true,
  ): Promise<{ name: string; enabled: boolean; revision: string; undoUnavailable?: true }>;
  minecraftModFolder(instanceId: string): Promise<string | null>;
  repairMod(instanceId: string, packageId: string, file?: string): Promise<void>;
  importMod(instanceId: string, file: string): Promise<void>;
}

export function isDestinationId(value: unknown): value is DestinationId {
  return value === 'info' || value === 'guide' || value === 'community' || value === 'atlas';
}

export function parseOverlayOutput(frame: string): OverlayOutput | undefined {
  if (new TextEncoder().encode(frame).length > overlayFrameLimit) return;
  try {
    const data: unknown = JSON.parse(frame);
    if (!data || typeof data !== 'object' || !('v' in data) || data.v !== 1 || !('type' in data)) return;
    if (data.type === 'ready') {
      if (
        Object.keys(data).length !== 4 ||
        !('shortcut' in data) ||
        !isOverlayShortcut(data.shortcut) ||
        !('sessionFrameLimit' in data) ||
        data.sessionFrameLimit !== overlaySessionFrameLimit
      )
        return;
      return { v: 1, type: 'ready', shortcut: data.shortcut, sessionFrameLimit: overlaySessionFrameLimit };
    }
    if (data.type === 'hotkey-unavailable') {
      return { v: 1, type: data.type };
    }
    if (data.type === 'webview2-unavailable') {
      return {
        v: 1,
        type: data.type,
        ...('runtimeDetected' in data && data.runtimeDetected === true && { runtimeDetected: true }),
      };
    }
    if (!('sessionId' in data) || typeof data.sessionId !== 'string' || !data.sessionId.trim()) return;
    if (data.type === 'session-status' && 'attached' in data && typeof data.attached === 'boolean') {
      return { v: 1, type: data.type, sessionId: data.sessionId, attached: data.attached };
    }
    if (data.type === 'open-destination' && 'destination' in data && isDestinationId(data.destination)) {
      if (data.destination === 'atlas') {
        if (!('selection' in data) || !isAtlasSelection(data.selection)) return;
        return {
          v: 1,
          type: data.type,
          sessionId: data.sessionId,
          destination: data.destination,
          selection: data.selection,
        };
      }
      if ('selection' in data) return;
      return { v: 1, type: data.type, sessionId: data.sessionId, destination: data.destination };
    }
  } catch {
    return;
  }
}
export * from './release-activation.ts';
export * from './creative-tools.ts';
