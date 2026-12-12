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
export type ExtensionSource =
  | { kind: 'file'; file: string }
  | { kind: 'github'; url: string; sha256?: string; updateId?: string };
export type ExtensionOrigin = GitHubExtensionSource | { kind: 'file'; sha256: string };
type Contribution = { id: string; title: string };
export type ExtensionGame = Contribution & { executable: string };
export type ExtensionView = Contribution & { location: 'library' | 'game' | 'overlay'; game?: string; text: string };
export type ExtensionCommand = Contribution & { game?: string; script: string };
export type ExtensionSetting = Contribution & { default: boolean };
export type ExtensionLibrary = Contribution & {
  layout: 'list' | 'grid' | 'compact';
  sort: 'name' | 'kind';
  groupBy?: 'kind';
  descending?: boolean;
};
export type ExtensionLoader = Contribution & {
  game: string;
  directory: string;
  extensions: string[];
} & (
    | { strategy: 'rename' }
    | { strategy: 'list'; stateFile: string }
    | { strategy: 'script'; stateFile: string; script: string }
  );
export type ExtensionManifest = {
  schemaVersion: 1;
  id: string;
  name: string;
  version: string;
  description?: string;
  contributes: {
    games?: ExtensionGame[];
    libraries?: ExtensionLibrary[];
    views?: ExtensionView[];
    commands?: ExtensionCommand[];
    loaders?: ExtensionLoader[];
    settings?: ExtensionSetting[];
  };
};
export type ExtensionReview = {
  manifest: ExtensionManifest;
  source: ExtensionOrigin;
  revision: string;
  replaces?: string;
};
export type WorkbenchExtension = Omit<ExtensionReview, 'replaces'> & {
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
  | { action: 'enable' | 'disable' | 'remove' | 'quarantine'; id: string; revision: string }
  | { action: 'configure'; id: string; revision: string; key: string; value: boolean }
  | { action: 'safe-mode'; enabled: boolean }
  | { action: 'favorites'; ids: string[] };
export type WorkbenchView = Pick<ExtensionView, 'id' | 'title' | 'text' | 'location'> & { extension: string };
export type WorkbenchContribution = Contribution & { extension: string };
export type WorkbenchContext = {
  libraries: (ExtensionLibrary & { extension: string })[];
  games: WorkbenchContribution[];
  views: WorkbenchView[];
  commands: WorkbenchContribution[];
  loaders: (WorkbenchContribution & { directory: string; strategy: ExtensionLoader['strategy']; stateFile?: string })[];
};
export type CommandInvocation = { command: string; instanceId?: string; argument?: string };
export type LoaderSelection = { instanceId: string; loader: string };
export type ModFile = { name: string; enabled: boolean };
export type LoaderState = LoaderSelection & {
  mods: ModFile[];
  revision: string;
  orderable: boolean;
};
export type ModAction =
  | { action: 'toggle'; name: string; enabled: boolean }
  | { action: 'move'; name: string; direction: 'up' | 'down' }
  | { action: 'restore' };
export type ModRequest = LoaderSelection & ModAction;
export type ModReview = LoaderState & { change: string; before?: string; after?: string };

export interface WorkbenchDesktopApi {
  listWorkbenchExtensions(): Promise<WorkbenchState>;
  chooseWorkbenchExtension(): Promise<ExtensionReview | null>;
  previewGitHubExtension(url: string, sha256?: string, updateId?: string): Promise<ExtensionReview>;
  installWorkbenchExtension(revision: string): Promise<ExtensionReview>;
  editWorkbenchExtension(edit: ExtensionEdit): Promise<WorkbenchState>;
  workbenchContext(instanceId?: string): Promise<WorkbenchContext>;
  runWorkbenchCommand(input: CommandInvocation): Promise<string>;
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

function validateLoader(item: Record<string, unknown>) {
  target(item.game, true);
  const directory = label(item.directory, 'directory', 180);
  const segments = directory.split('/');
  if (segments.length > 6 || !segments.every(isPortableFilename)) invalid('directory');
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
  if (item.strategy === 'list' || item.strategy === 'script') {
    const file = label(item.stateFile, 'stateFile');
    if (
      !isPortableFilename(file) ||
      !/\.(?:txt|cfg|ini|json)$/iu.test(file) ||
      extensions.some((ext) => file.toLowerCase().endsWith(ext))
    )
      invalid('stateFile');
    if (item.strategy === 'script') label(item.script, 'script', 32768, true);
    else if ('script' in item) invalid('script');
  } else if (item.strategy !== 'rename' || 'stateFile' in item || 'script' in item) invalid('strategy');
}

export function validateExtensionManifest(input: unknown): ExtensionManifest {
  const manifest = fields(input, ['schemaVersion', 'id', 'name', 'version', 'description', 'contributes'], 'manifest');
  if (manifest.schemaVersion !== 1) invalid('schemaVersion');
  identifier(manifest.id, extensionIdPattern, 'id');
  label(manifest.name, 'name');
  identifier(manifest.version, versionPattern, 'version');
  if ('description' in manifest) label(manifest.description, 'description', 512, true);
  const keys = {
    libraries: ['layout', 'sort', 'groupBy', 'descending'],
    games: ['executable'],
    views: ['location', 'game', 'text'],
    commands: ['game', 'script'],
    loaders: ['game', 'directory', 'strategy', 'extensions', 'stateFile', 'script'],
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
        case 'libraries':
          if (item.layout !== 'list' && item.layout !== 'grid' && item.layout !== 'compact') invalid('layout');
          if (item.sort !== 'name' && item.sort !== 'kind') invalid('sort');
          if ('groupBy' in item && item.groupBy !== 'kind') invalid('groupBy');
          if ('descending' in item && typeof item.descending !== 'boolean') invalid('descending');
          break;
        case 'games':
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
          label(item.script, 'script', 32768, true);
          break;
        case 'loaders':
          validateLoader(item);
          break;
        case 'settings':
          if (typeof item.default !== 'boolean') invalid('default');
          break;
      }
    }
  }
  if (!names.size) invalid('contributes');
  if (new TextEncoder().encode(JSON.stringify(input)).length > maxExtensionBytes) invalid('size');
  return input as ExtensionManifest;
}
