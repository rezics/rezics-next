import type {
  ExtensionDependencyPlan,
  ExtensionGame,
  ExtensionLoader,
  ExtensionManifest,
  ExtensionOrigin,
  ExtensionSurface,
  ExtensionView,
} from './workbench.ts';
import { normalizeServerAddress } from './game-servers.ts';

export const extensionPermissionVersion = 1;

/** Host-derived effects. No manifest field or script can request a general host permission. */
export type ExtensionPermission = { id: string; title: string } & (
  | { kind: 'libraries' | 'settings' }
  | { kind: 'servers'; address: string }
  | ({ kind: 'games' | 'collection' } & Pick<ExtensionGame, 'executable' | 'evidence' | 'saveDirectories'>)
  | { kind: 'resources'; modId: string; folder: string; format: 'zip' }
  | ({ kind: 'surfaces'; control?: string } & Pick<ExtensionSurface, 'slot' | 'game' | 'mode'>)
  | { kind: 'views'; location: ExtensionView['location']; game?: string }
  | { kind: 'commands'; game?: string }
  | {
      kind: 'loaders';
      game: string;
      directory: string;
      strategy: ExtensionLoader['strategy'];
      stateFile?: string;
      extensions: string[];
    }
);

export type ExtensionPermissionReview = {
  version: typeof extensionPermissionVersion;
  added: ExtensionPermission[];
  retained: ExtensionPermission[];
  removed: ExtensionPermission[];
};

export type ExtensionRollback = {
  dependencyPlan?: ExtensionDependencyPlan;
  version: string;
  source: ExtensionOrigin;
  permissions: ExtensionPermissionReview;
};

function permissions({ contributes }: ExtensionManifest) {
  const result = new Map<string, ExtensionPermission>();
  function add(permission: ExtensionPermission) {
    // Titles, scripts and layout choices can change without changing authority. Compare suffixes separately.
    const { title, ...scope } = permission;
    result.set(JSON.stringify({ ...scope, extensions: undefined }), permission);
  }
  for (const kind of Object.keys(contributes)) {
    switch (kind) {
      case 'libraries':
      case 'settings':
        for (const { id, title } of contributes[kind] ?? []) add({ kind, id, title });
        break;
      case 'servers':
        for (const { id, title, address } of contributes.servers ?? [])
          add({ kind, id, title, address: normalizeServerAddress(address) });
        break;
      case 'games':
        for (const { id, title, executable, collection, evidence, saveDirectories } of contributes.games ?? []) {
          const match = { id, title, executable, ...(evidence && { evidence: [...evidence].sort() }) };
          add({ kind, ...match, ...(saveDirectories && { saveDirectories: [...saveDirectories].sort() }) });
          if (collection) add({ kind: 'collection', ...match });
        }
        break;
      case 'surfaces':
        for (const { id, title, slot, mode, game, blocks } of contributes.surfaces ?? []) {
          const panel = { id, title, slot, mode, ...(game && { game }) };
          add({ kind, ...panel });
          for (const block of blocks) {
            switch (block.kind) {
              case 'text':
                break;
              case 'open':
                add({ kind, ...panel, control: 'link to ' + block.slot });
                break;
              case 'command':
                add({ kind, ...panel, control: 'command ' + block.command });
                break;
              case 'widget':
                add({ kind, ...panel, control: 'host widget ' + block.id });
                break;
              case 'default':
                add({ kind, ...panel, control: 'default controls' });
                break;
              default:
                throw new Error('Review this panel control before granting access.');
            }
          }
        }
        break;
      case 'resources':
        for (const { id, title, modId, folder, format } of contributes.resources ?? [])
          add({ kind, id, title, modId, folder, format });
        break;
      case 'views':
        for (const { id, title, location, game } of contributes.views ?? []) {
          add({ kind, id, title, location, ...(game && { game }) });
        }
        break;
      case 'commands':
        for (const { id, title, game } of contributes.commands ?? []) add({ kind, id, title, ...(game && { game }) });
        break;
      case 'loaders':
        for (const loader of contributes.loaders ?? []) {
          const { id, title, game, directory, strategy, extensions } = loader;
          add({
            kind,
            id,
            title,
            game,
            directory,
            strategy,
            ...(loader.strategy !== 'rename' && { stateFile: loader.stateFile }),
            extensions: [...extensions].sort(),
          });
          for (const root of loader.additionalRoots ?? []) {
            add({
              kind,
              id,
              title,
              game,
              strategy,
              directory: root.directory,
              extensions: [...root.extensions].sort(),
            });
          }
        }
        break;
      default:
        throw new Error('Review this contribution type before granting access.');
    }
  }
  return result;
}

function select(scopes: Map<string, ExtensionPermission>, other: Map<string, ExtensionPermission>, shared: boolean) {
  const selected: ExtensionPermission[] = [];
  for (const [key, permission] of scopes) {
    const match = other.get(key);
    if (permission.kind === 'loaders' && match?.kind === 'loaders') {
      const extensions = permission.extensions.filter((suffix) => match.extensions.includes(suffix) === shared);
      if (extensions.length) selected.push({ ...permission, extensions });
    } else if (Boolean(match) === shared) selected.push(permission);
  }
  return selected;
}

export function reviewExtensionPermissions(
  next: ExtensionManifest,
  previous?: ExtensionManifest,
): ExtensionPermissionReview {
  if (previous && previous.id !== next.id) throw new Error('Choose the same extension to compare permissions.');
  const before = previous ? permissions(previous) : new Map<string, ExtensionPermission>();
  const after = permissions(next);
  return {
    version: extensionPermissionVersion,
    added: select(after, before, false),
    retained: select(after, before, true),
    removed: select(before, after, false),
  };
}
