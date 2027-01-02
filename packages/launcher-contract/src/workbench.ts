import {
  dependencyGitHubPattern,
  dependencyVersionPattern,
  maxExtensionDependencies,
  type ExtensionDependency,
  type ExtensionDependencyPlan,
} from './extension-dependencies.ts';
export {
  satisfiesExtensionVersion,
  type ExtensionDependency,
  type ExtensionDependencyPlan,
  type ResolvedDependency,
} from './extension-dependencies.ts';
import type { ExtensionPermissionReview, ExtensionRollback } from './extension-trust.ts';
import { normalizeServerEntry, type GameServerEntry, type GameServerSource } from './game-servers.ts';
import { isMinecraftModelScope } from './minecraft-models.ts';

/** A .rezext is one UTF-8 manifest. No package files, paths or imports are resolved implicitly. */
export const maxExtensionBytes = 256 * 1024;
export const extensionIdPattern = /^[a-z][a-z0-9-]{0,47}\.[a-z][a-z0-9-]{0,47}$/u;
export const builtInGameTargets = ['rezics.minecraft', 'rezics.local', 'rezics.visual-novel'] as const;
export type GitHubExtensionSource = {
  kind: 'github';
  repository: string;
  repositoryId: number;
  tag: string;
  releaseId: number;
  asset: string;
  assetId: number;
  sha256: string;
  url: string;
};
export type CatalogueSelection = { packageId: string; releaseId: string; signature: string };
export type CatalogueReceipt = { publisher: string; accountId: string; publicKey: string; signature: string };
export type ExtensionSource =
  | ({ kind: 'catalogue' } & CatalogueSelection)
  | { kind: 'file'; file: string }
  | { kind: 'github'; url: string; sha256?: string; updateId?: string };
export type ExtensionOrigin =
  | (GitHubExtensionSource & { catalogue?: CatalogueReceipt })
  | { kind: 'file'; sha256: string };
type Contribution = { id: string; title: string };
// "game" identifies a provider in extension manifests. A display name cannot target one.
export type ExtensionServer = Contribution & Omit<GameServerEntry, 'name' | 'game'> & { gameTitle?: string };
export function extensionServerEntry({ id: _id, title, gameTitle, ...details }: ExtensionServer) {
  return normalizeServerEntry({ ...details, name: title, ...(gameTitle !== undefined && { game: gameTitle }) });
}

export type ExtensionGame = Contribution & {
  executable: string;
  collection?: boolean;
  evidence?: string[];
  saveDirectories?: string[];
};
export type ProviderSaveSelection = {
  instanceId: string;
  game: string;
  directory: string;
  evidenceRevision?: string;
};
export type ProviderSaveReview = ProviderSaveSelection & { current: string; proposed: string; revision: string };
export type LoaderRoot = { directory: string; extensions: string[] };
export type ExtensionResource = Contribution & {
  game: 'rezics.minecraft';
  modId: string;
  folder: string;
  format: 'zip';
};

export const gameSurfaceSlots = [
  'overview',
  'version',
  'mods',
  'models',
  'packs',
  'content',
  'journal',
  'catalog',
  'presets',
  'settings',
  'saves',
  'logs',
] as const;
export type GameSurfaceSlot = (typeof gameSurfaceSlots)[number];
export const globalSurfaceSlots = ['downloads', 'online'] as const;
export type GlobalSurfaceSlot = (typeof globalSurfaceSlots)[number];
export type SurfaceSlot = GameSurfaceSlot | GlobalSurfaceSlot;
/** Widgets are host-owned controls. Only a replacement for the indicated slot may mount one. */
export const surfaceWidgets = {
  'minecraft.installation': { slot: 'overview', game: 'rezics.minecraft' },
  'minecraft.accounts': { slot: 'overview', game: 'rezics.minecraft' },
  'minecraft.mod-files': { slot: 'mods', game: 'rezics.minecraft' },
  'visual-novel.progress': { slot: 'overview', game: 'rezics.visual-novel' },
  'visual-novel.installation': { slot: 'overview', game: 'rezics.visual-novel' },
  'saves.history': { slot: 'saves' },
} as const;
export type SurfaceWidget = keyof typeof surfaceWidgets;
export type SurfaceBlock =
  | { kind: 'text'; text: string }
  | { kind: 'open'; slot: GameSurfaceSlot }
  | { kind: 'command'; command: string }
  | { kind: 'default' }
  | { kind: 'widget'; id: SurfaceWidget };
export type ExtensionSurface = Contribution & {
  slot: SurfaceSlot;
  game?: string;
  mode: 'extend' | 'replace';
  blocks: SurfaceBlock[];
};
export type WorkbenchSurface = ExtensionSurface & { extension: string; builtin?: true };
export type ExtensionView = Contribution & { location: 'library' | 'game' | 'overlay'; game?: string; text: string };
export type ExtensionScript = string | { wasm: string };
export type ExtensionCommand = Contribution & { game?: string; script: ExtensionScript };
export type ExtensionSetting = Contribution & { default: boolean };
export type ExtensionLibrary = Contribution & {
  layout: 'list' | 'grid' | 'compact';
  sort: 'name' | 'kind';
  groupBy?: 'kind';
  descending?: boolean;
};
export type ExtensionLoader = Contribution &
  LoaderRoot & {
    game: string;
    additionalRoots?: LoaderRoot[];
  } & (
    | { strategy: 'rename' }
    | { strategy: 'list'; stateFile: string }
    | { strategy: 'script'; stateFile: string; script: ExtensionScript }
  );
export type ExtensionManifest = {
  schemaVersion: 1;
  id: string;
  name: string;
  version: string;
  description?: string;
  dependencies?: ExtensionDependency[];
  contributes: {
    games?: ExtensionGame[];
    servers?: ExtensionServer[];
    resources?: ExtensionResource[];
    surfaces?: ExtensionSurface[];
    libraries?: ExtensionLibrary[];
    views?: ExtensionView[];
    commands?: ExtensionCommand[];
    loaders?: ExtensionLoader[];
    settings?: ExtensionSetting[];
  };
};
export type ExtensionReview = {
  dependencyPlan?: ExtensionDependencyPlan;
  permissions?: ExtensionPermissionReview;
  manifest: ExtensionManifest;
  source: ExtensionOrigin;
  revision: string;
  /** Installed record observed by a preview or list, or committed by a successful install. */
  installationRevision?: string;
  /** Existing copy at review time. An identical package leaves its rollback point untouched. */
  replaces?: { version: string; enabled: boolean; identical: boolean };
};
export type WorkbenchExtension = Omit<ExtensionReview, 'replaces'> & {
  revocation?: { reason?: string };
  revokedBackup?: { version: string; source: ExtensionOrigin; reason?: string };
  rollback?: ExtensionRollback;
  activationRevision?: string;
  enabled: boolean;
  settings: Record<string, boolean>;
};
export type WorkbenchState = {
  safeMode: boolean;
  extensions: WorkbenchExtension[];
  favorites: string[];
  issues: string[];
  repairs?: { id: string; revision: string }[];
};
export type ExtensionEdit =
  | { action: 'enable' | 'disable' | 'remove' | 'quarantine' | 'rollback'; id: string; revision: string }
  | { action: 'configure'; id: string; revision: string; key: string; value: boolean }
  | { action: 'safe-mode'; enabled: boolean }
  | { action: 'favorites'; ids: string[] };
export type WorkbenchView = Pick<ExtensionView, 'id' | 'title' | 'text' | 'location'> & { extension: string };
export type WorkbenchContribution = Contribution & { extension: string };
export function extensionActivation(
  extension: WorkbenchExtension,
  safeMode: boolean,
): 'disabled' | 'paused' | 'blocked' | 'enabled' {
  if (!extension.enabled) return 'disabled';
  if (safeMode) return 'paused';
  return extension.revocation || extension.dependencyPlan?.blocked ? 'blocked' : 'enabled';
}

export function extensionServerSources({ extensions, safeMode }: WorkbenchState): GameServerSource[] {
  return extensions.flatMap((entry) => {
    const { id, name, contributes } = entry.manifest;
    if (!contributes.servers || extensionActivation(entry, safeMode) !== 'enabled') return [];
    return [{ id, title: name, servers: contributes.servers.map(extensionServerEntry) }];
  });
}

export function surfaceSource(owner: WorkbenchExtension, surface: ExtensionSurface, safeMode: boolean) {
  const { id: extension, name, version } = owner.manifest;
  return {
    extension,
    name,
    version,
    id: extension + '/' + surface.id,
    title: surface.title,
    slot: surface.slot,
    mode: surface.mode,
    activation: extensionActivation(owner, safeMode),
  };
}

export type SurfaceSource = ReturnType<typeof surfaceSource>;
export type WorkbenchContext = {
  surfaceSources?: SurfaceSource[];
  surfaceSlots?: SurfaceSlot[];
  surfaceWidgets?: SurfaceWidget[];
  surfaces?: WorkbenchSurface[];
  libraries: (ExtensionLibrary & { extension: string })[];
  servers?: (WorkbenchContribution & { address: string })[];
  games: (WorkbenchContribution &
    Pick<ExtensionGame, 'evidence' | 'saveDirectories'> & { executable?: string; selectedSave?: string })[];
  resources?: (ExtensionResource & { extension: string })[];
  views: WorkbenchView[];
  commands: WorkbenchContribution[];
  loaders: (WorkbenchContribution & {
    directory: string;
    additionalRoots?: LoaderRoot[];
    strategy: ExtensionLoader['strategy'];
    stateFile?: string;
  })[];
};
export type CommandInvocation = { command: string; instanceId?: string; argument?: string };
export type LoaderSelection = { instanceId: string; loader: string };
export type ModFile = { name: string; enabled: boolean };
export type LoaderState = LoaderSelection & {
  extensions?: string[];
  roots?: LoaderRoot[];
  restore?: 'available' | 'changed' | 'missing';
  recovery?:
    | { kind: 'toggle'; name: string; enabled: boolean; completed: boolean }
    | { kind: 'import'; count: number; completed: boolean };
  mods: ModFile[];
  revision: string;
  orderable: boolean;
};
export type ModAction =
  | { action: 'toggle'; name: string; enabled: boolean }
  | { action: 'move'; name: string; direction: 'up' | 'down' }
  | { action: 'order'; files: ModFile[] }
  | { action: 'restore' };
export type ModRequest = LoaderSelection & ModAction;
export type ModReview = LoaderState & {
  change: string;
  rename?: { directory: string; from: string; to: string; sha256: string };
  before?: string;
  after?: string;
  imports?: { name: string; directory?: string; bytes: number; sha256: string }[];
};

export const extensionActivityLimit = 100;
export const extensionActions = [
  'review',
  'install',
  'enable',
  'disable',
  'remove',
  'rollback',
  'configure',
  'quarantine',
  'pause',
  'resume',
  'command',
  'read-mods',
  'preview-mods',
  'apply-mods',
] as const;
export const extensionOutcomes = [
  'completed',
  'failed',
  'syntax',
  'wasm',
  'script',
  'json',
  'size',
  'timeout',
  'unavailable',
  'busy',
  'interrupted',
  'applied',
] as const;
export type ExtensionActivity = {
  at: number;
  action: (typeof extensionActions)[number];
  outcome: (typeof extensionOutcomes)[number];
  target: string | null;
};

export interface WorkbenchDesktopApi {
  listExtensionActivity(): Promise<ExtensionActivity[]>;
  clearExtensionActivity(): Promise<void>;
  copyExtensionDiagnostic(entry: ExtensionActivity): Promise<void>;
  listWorkbenchExtensions(): Promise<WorkbenchState>;
  chooseWorkbenchExtension(): Promise<ExtensionReview | null>;
  previewGitHubExtension(url: string, sha256?: string, updateId?: string): Promise<ExtensionReview>;
  installWorkbenchExtension(revision: string): Promise<ExtensionReview>;
  editWorkbenchExtension(edit: ExtensionEdit): Promise<WorkbenchState>;
  workbenchContext(instanceId?: string): Promise<WorkbenchContext>;
  runWorkbenchCommand(input: CommandInvocation): Promise<string>;
  previewProviderSave(selection: ProviderSaveSelection): Promise<ProviderSaveReview>;
  applyProviderSave(revision: string): Promise<ProviderSaveReview>;
  readWorkbenchMods(selection: LoaderSelection): Promise<LoaderState>;
  previewWorkbenchMods(request: ModRequest): Promise<ModReview>;
  chooseWorkbenchMod(selection: LoaderSelection): Promise<ModReview | null>;
  applyWorkbenchMods(revision: string): Promise<LoaderState>;
}

const localId = /^[a-z][a-z0-9-]{0,47}$/u;
const targetPattern = new RegExp('^' + extensionIdPattern.source.slice(1, -1) + '/' + localId.source.slice(1), 'u');
const releaseNumber = '(?:0|[1-9][0-9]{0,8})';
const versionPattern = new RegExp('^' + [releaseNumber, releaseNumber, releaseNumber].join('\\.') + '$', 'u');

function invalid(field: string): never {
  throw new Error('Invalid extension manifest field: ' + field + '.');
}

function fields(input: unknown, keys: string[], path: string) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid(path);
  for (const key of Object.keys(input)) {
    if (!keys.includes(key)) invalid(path + '.' + key.slice(0, 80));
  }
  return input as Record<string, unknown>;
}

function label(value: unknown, field: string, max = 100, multiline = false): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    (multiline
      ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u
      : /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u
    ).test(value)
  )
    invalid(field);
  if (!multiline && value.trim() !== value) invalid(field);
  return value;
}

function identifier(value: unknown, pattern: RegExp, field: string) {
  const text = label(value, field, 150);
  if (!pattern.test(text)) invalid(field);
  return text;
}

function target(value: unknown, gameOnly = false) {
  if (!gameOnly && builtInGameTargets.some((game) => value === game)) return String(value);
  return identifier(value, targetPattern, 'game');
}

export function isPortableFilename(value: string) {
  return (
    value.length > 0 &&
    value.length <= 200 &&
    !/[\u0000-\u001f<>:"/\\|?*\u007f\u202a-\u202e\u2066-\u2069]/u.test(value) &&
    !/^[. ]|[. ]$|^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/iu.test(value)
  );
}

export function isProviderPath(path: string) {
  const segments = path.split('/');
  return path.length <= 180 && path.trim() === path && segments.length <= 6 && segments.every(isPortableFilename);
}

function providerPath(input: unknown, field: string) {
  const path = label(input, field, 180);
  if (!isProviderPath(path)) invalid(field);
  return path.normalize('NFC').toLowerCase();
}

function validatePaths(item: Record<string, unknown>, field: string) {
  if (!(field in item)) return;
  const paths = item[field];
  if (!Array.isArray(paths) || !paths.length || paths.length > 8) invalid(field);
  if (new Set(paths.map((path) => providerPath(path, field))).size !== paths.length) invalid(field);
}

function validateRoot(item: Record<string, unknown>) {
  const directory = providerPath(item.directory, 'directory');
  const extensions = item.extensions;
  if (
    !Array.isArray(extensions) ||
    !extensions.length ||
    extensions.length > 16 ||
    extensions.some(
      (suffix) =>
        typeof suffix !== 'string' ||
        !/^\.[a-z0-9]{1,12}$/u.test(suffix) ||
        ['.disabled', '.exe', '.com', '.bat', '.cmd', '.ps1', '.lnk', '.msi'].includes(suffix),
    ) ||
    new Set(extensions).size !== extensions.length
  )
    invalid('extensions');
  return { directory, extensions: extensions as string[] };
}

export function loaderRoots(loader: ExtensionLoader): LoaderRoot[] {
  return [{ directory: loader.directory, extensions: loader.extensions }, ...(loader.additionalRoots ?? [])];
}

export function loaderDestination(loader: ExtensionLoader, name: string) {
  return loaderRoots(loader).find((root) => root.extensions.some((ext) => name.toLowerCase().endsWith(ext)));
}

function validateScript(value: unknown) {
  if (typeof value === 'string') return label(value, 'script', 32768, true);
  const { wasm } = fields(value, ['wasm'], 'script');
  if (
    typeof wasm !== 'string' ||
    !wasm.length ||
    wasm.length > 32768 ||
    wasm.length % 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/u.test(wasm)
  )
    invalid('script.wasm');
}

function validateLoader(item: Record<string, unknown>) {
  target(item.game, true);
  const { directory, extensions } = validateRoot(item);
  if ('additionalRoots' in item) {
    const roots = item.additionalRoots;
    if (!Array.isArray(roots) || !roots.length || roots.length > 7) invalid('additionalRoots');
    const directories = [directory];
    const suffixes = new Set(extensions);
    for (const value of roots) {
      const root = validateRoot(fields(value, ['directory', 'extensions'], 'additionalRoots'));
      if (
        directories.some(
          (peer) => (peer + '/').startsWith(root.directory + '/') || (root.directory + '/').startsWith(peer + '/'),
        )
      )
        invalid('additionalRoots.directory');
      directories.push(root.directory);
      for (const ext of root.extensions) {
        if (suffixes.has(ext)) invalid('additionalRoots.extensions');
        suffixes.add(ext);
      }
    }
  }
  if (item.strategy === 'list' || item.strategy === 'script') {
    const file = label(item.stateFile, 'stateFile');
    if (
      !isPortableFilename(file) ||
      !/\.(?:txt|cfg|ini|json)$/iu.test(file) ||
      extensions.some((ext) => file.toLowerCase().endsWith(ext))
    )
      invalid('stateFile');
    if (item.strategy === 'script') validateScript(item.script);
    else if ('script' in item) invalid('script');
  } else if (item.strategy !== 'rename' || 'stateFile' in item || 'script' in item) invalid('strategy');
}

function validateSurface(item: Record<string, unknown>) {
  if (globalSurfaceSlots.some((slot) => slot === item.slot)) {
    if ('game' in item) invalid('surfaces.game');
  } else {
    if (!gameSurfaceSlots.some((slot) => slot === item.slot)) invalid('surfaces.slot');
    target(item.game);
  }
  if (item.mode !== 'extend' && item.mode !== 'replace') invalid('surfaces.mode');
  if (!Array.isArray(item.blocks) || !item.blocks.length || item.blocks.length > 12) invalid('surfaces.blocks');
  const seen = new Set<string>();
  for (const value of item.blocks) {
    const path = 'surfaces.blocks';
    const block = fields(value, ['kind', 'text', 'slot', 'command', 'id'], path);
    let key: string;
    switch (block.kind) {
      case 'text':
        fields(block, ['kind', 'text'], path);
        label(block.text, path + '.text', 2048, true);
        continue;
      case 'open':
        fields(block, ['kind', 'slot'], path);
        if (!item.game || block.slot === item.slot || !gameSurfaceSlots.some((slot) => slot === block.slot))
          invalid(path + '.slot');
        key = 'open:' + block.slot;
        break;
      case 'command':
        fields(block, ['kind', 'command'], path);
        key = 'command:' + identifier(block.command, localId, path + '.command');
        break;
      case 'default':
        fields(block, ['kind'], path);
        if (item.mode !== 'replace' || seen.has('widgets')) invalid(path + '.default');
        key = 'default';
        break;
      case 'widget': {
        fields(block, ['kind', 'id'], path);
        if (
          item.mode !== 'replace' ||
          seen.has('default') ||
          typeof block.id !== 'string' ||
          !Object.hasOwn(surfaceWidgets, block.id)
        )
          invalid(path + '.id');
        const widget = surfaceWidgets[block.id as SurfaceWidget];
        if (item.slot !== widget.slot || ('game' in widget && item.game !== widget.game)) invalid(path + '.id');
        seen.add('widgets');
        key = 'widget:' + block.id;
        break;
      }
      default:
        invalid(path + '.kind');
    }
    if (seen.has(key)) invalid(path + ' duplicate ' + key);
    seen.add(key);
  }
  // Device authorization and the player's shelf always stay in the host's own controls.
  if (item.slot === 'online' && item.mode === 'replace' && !seen.has('default')) invalid('surfaces.blocks.default');
}

export function validateExtensionManifest(input: unknown): ExtensionManifest {
  const manifest = fields(
    input,
    ['schemaVersion', 'id', 'name', 'version', 'description', 'dependencies', 'contributes'],
    'manifest',
  );
  if (manifest.schemaVersion !== 1) invalid('schemaVersion');
  identifier(manifest.id, extensionIdPattern, 'id');
  label(manifest.name, 'name');
  identifier(manifest.version, versionPattern, 'version');
  if ('description' in manifest) label(manifest.description, 'description', 512, true);
  if ('dependencies' in manifest) {
    const dependencies = manifest.dependencies;
    if (!Array.isArray(dependencies) || !dependencies.length || dependencies.length > maxExtensionDependencies)
      invalid('dependencies');
    const declared = new Set<string>();
    for (const value of dependencies) {
      const entry = fields(value, ['id', 'version', 'optional', 'github'], 'dependencies');
      const id = identifier(entry.id, extensionIdPattern, 'dependencies.id');
      if (id === manifest.id || declared.has(id)) invalid('dependencies.id');
      declared.add(id);
      identifier(entry.version, dependencyVersionPattern, 'dependencies.version');
      if ('optional' in entry && typeof entry.optional !== 'boolean') invalid('dependencies.optional');
      if ('github' in entry) identifier(entry.github, dependencyGitHubPattern, 'dependencies.github');
    }
  }
  const keys = {
    libraries: ['layout', 'sort', 'groupBy', 'descending'],
    servers: ['address', 'gameTitle', 'gameId', 'region', 'version'],
    games: ['executable', 'collection', 'evidence', 'saveDirectories'],
    resources: ['game', 'modId', 'folder', 'format'],
    surfaces: ['slot', 'game', 'mode', 'blocks'],
    views: ['location', 'game', 'text'],
    commands: ['game', 'script'],
    loaders: ['game', 'directory', 'additionalRoots', 'strategy', 'extensions', 'stateFile', 'script'],
    settings: ['default'],
  };
  const contributions = fields(manifest.contributes, Object.keys(keys), 'contributes');
  const names = new Set<string>();
  for (const [kind, items] of Object.entries(contributions)) {
    if (!Array.isArray(items) || !items.length || items.length > 32) invalid(kind);
    for (const value of items) {
      const item = fields(value, ['id', 'title', ...keys[kind as keyof typeof keys]], kind);
      const id = identifier(item.id, localId, kind + '.id');
      if (names.has(id)) invalid('duplicate id ' + id);
      names.add(id);
      label(item.title, kind + '.title');
      switch (kind) {
        case 'servers':
          for (const field of ['gameTitle', 'version', 'region']) {
            if (field in item) label(item[field], kind + '.' + field);
          }
          extensionServerEntry(value as ExtensionServer);
          break;
        case 'libraries':
          if (item.layout !== 'list' && item.layout !== 'grid' && item.layout !== 'compact') invalid('layout');
          if (item.sort !== 'name' && item.sort !== 'kind') invalid('sort');
          if ('groupBy' in item && item.groupBy !== 'kind') invalid('groupBy');
          if ('descending' in item && typeof item.descending !== 'boolean') invalid('descending');
          break;
        case 'surfaces':
          validateSurface(item);
          break;
        case 'games':
          validatePaths(item, 'evidence');
          validatePaths(item, 'saveDirectories');
          if ('collection' in item && typeof item.collection !== 'boolean') invalid('collection');
          if (!isPortableFilename(label(item.executable, 'executable', 200))) invalid('executable');
          break;
        case 'views':
          if (!['library', 'game', 'overlay'].includes(String(item.location)) || typeof item.location !== 'string')
            invalid('location');
          if ('game' in item) {
            if (item.location === 'library') invalid('game');
            target(item.game);
          }
          label(item.text, 'text', item.location === 'overlay' ? 500 : 4096, true);
          break;
        case 'commands':
          if ('game' in item) target(item.game);
          validateScript(item.script);
          break;
        case 'loaders':
          validateLoader(item);
          break;
        case 'resources':
          if (
            item.game !== 'rezics.minecraft' ||
            item.format !== 'zip' ||
            typeof item.modId !== 'string' ||
            typeof item.folder !== 'string' ||
            !isMinecraftModelScope(item.modId, item.folder)
          )
            invalid('resources');
          break;
        case 'settings':
          if (typeof item.default !== 'boolean') invalid('default');
          break;
      }
    }
  }
  if (!names.size) invalid('contributes');
  if (new TextEncoder().encode(JSON.stringify(input)).length > maxExtensionBytes) invalid('size');
  const result = input as ExtensionManifest;
  const folders = result.contributes.resources?.map((item) => item.folder) ?? [];
  if (
    folders.some((folder, index) =>
      folders.some((peer, i) => i !== index && (folder === peer || folder.startsWith(peer + '/'))),
    )
  )
    invalid('resources.folder');
  for (const surface of result.contributes.surfaces ?? []) {
    for (const block of surface.blocks) {
      if (
        block.kind === 'command' &&
        !result.contributes.commands?.some((command) => command.id === block.command && command.game === surface.game)
      )
        invalid('surfaces.blocks.command');
    }
  }
  return result;
}

/** Both built-in overviews go through the same data-only contract as a downloaded replacement. */
export const bundledSurfaces: WorkbenchSurface[] = [
  {
    id: 'rezics.minecraft',
    name: 'Minecraft Java',
    blocks: [
      { kind: 'widget', id: 'minecraft.installation' },
      { kind: 'widget', id: 'minecraft.accounts' },
    ],
  },
  {
    id: 'rezics.visual-novel',
    name: 'Visual novels',
    blocks: [
      { kind: 'widget', id: 'visual-novel.progress' },
      { kind: 'widget', id: 'visual-novel.installation' },
      { kind: 'open', slot: 'settings' },
    ],
  },
].map(({ id, name, blocks }) => {
  const manifest = validateExtensionManifest({
    schemaVersion: 1,
    id,
    name,
    version: '1.0.0',
    contributes: { surfaces: [{ id: 'overview', title: name, slot: 'overview', game: id, mode: 'replace', blocks }] },
  });
  // A colon cannot occur in a publisher ID, so a package cannot shadow a preinstalled provider.
  const extension = 'builtin:' + manifest.id;
  const surface = manifest.contributes.surfaces![0]!;
  return { ...surface, id: extension + '/' + surface.id, extension, builtin: true };
});
