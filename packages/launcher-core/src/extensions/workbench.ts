import {
  bundledPluginManifests,
  bundledSurfaces,
  gameSurfaceSlots,
  globalSurfaceSlots,
  overlayPanelLimit,
  surfaceWidgets,
  type SurfaceWidget,
  type SurfaceSlot,
  type CommandInvocation,
  type ExtensionCommand,
  type ExtensionEdit,
  type ExtensionLoader,
  type MinecraftModelProvider,
  type ExtensionReview,
  type ExtensionSource,
  type LoaderSelection,
  type OverlayPanel,
  type WorkbenchContext,
  type WorkbenchExtension,
  type WorkbenchState,
} from '@rezics/launcher-contract';
import { basename, join } from 'node:path';
import { verifiedDigest } from '../portable-mods.ts';
import type { StoredInstance } from '../instances.ts';
import { AppliedModRefreshError, ExtensionActivityLog } from './activity.ts';
import { planModChange, readLoader, type LoaderAccess, type LoaderRequest } from './mods.ts';
import { ExtensionCatalogue } from './catalogue.ts';
import { ExtensionRegistry } from './registry.ts';
import { evaluateProvider } from './runtime.ts';

type Ports = {
  catalogUrl?: string;
  profile: string;
  playSignal?: () => AbortSignal;
  fetcher: typeof fetch;
  find: (id: string) => Promise<StoredInstance>;
  withClosedGame: <T>(id: string, run: (game: StoredInstance) => Promise<T>) => Promise<T>;
  refreshPanels: () => Promise<void>;
};

type Provider<T> = { owner: WorkbenchExtension; contribution: T };

function surfaceSlotsFor(instance: StoredInstance | undefined, hasLoaders: boolean): SurfaceSlot[] {
  if (!instance) return [...globalSurfaceSlots];
  const plugins = Object.values(bundledPluginManifests).filter(
    (plugin) => plugin.instanceKind === 'all' || plugin.instanceKind === instance.kind,
  );
  return gameSurfaceSlots.filter((slot) => {
    if (slot === 'saves' || (slot === 'mods' && hasLoaders)) return true;
    if (slot === 'settings' && instance.kind === 'local' && instance.openSource) return false;
    return plugins.some((plugin) => Object.hasOwn(plugin.gamePanels, slot));
  });
}

function resolveContributions(state: WorkbenchState, instance?: StoredInstance) {
  const context: WorkbenchContext = { views: [], commands: [], games: [], loaders: [], libraries: [] };
  const commands = new Map<string, Provider<ExtensionCommand>>();
  const loaders = new Map<string, Provider<ExtensionLoader>>();
  const targets = new Map<string, string>();
  if (instance) targets.set('rezics.' + instance.kind, 'builtin');
  const active = state.safeMode
    ? []
    : state.extensions.filter((entry) => entry.enabled && !entry.dependencyPlan?.blocked);
  // Resolve game registrations first so load order never determines which providers are visible.
  if (instance && instance.kind !== 'minecraft') {
    for (const { manifest, revision, activationRevision } of active) {
      for (const game of manifest.contributes.games ?? []) {
        const executable = basename(instance.executable);
        if (
          process.platform === 'win32'
            ? executable.toLowerCase() !== game.executable.toLowerCase()
            : executable !== game.executable
        )
          continue;
        const id = manifest.id + '/' + game.id;
        targets.set(id, activationRevision ?? revision);
        context.games.push({ id, title: game.title, extension: manifest.id });
      }
    }
  }
  for (const owner of active) {
    const { id: extension, contributes } = owner.manifest;
    if (instance?.kind === 'minecraft') {
      for (const resource of contributes.resources ?? []) {
        (context.resources ??= []).push({ ...resource, id: extension + '/' + resource.id, extension });
      }
    }
    if (!instance) {
      for (const library of contributes.libraries ?? []) {
        context.libraries.push({ ...library, id: extension + '/' + library.id, extension });
      }
    }
    for (const view of contributes.views ?? []) {
      if ((view.location === 'library') !== !instance || (view.game && !targets.has(view.game))) continue;
      context.views.push({
        id: extension + '/' + view.id,
        extension,
        location: view.location,
        title: view.title,
        text: view.text,
      });
    }
    for (const command of contributes.commands ?? []) {
      if (command.game ? !targets.has(command.game) : !!instance) continue;
      const id = extension + '/' + command.id;
      commands.set(id, { owner, contribution: command });
      context.commands.push({ id, title: command.title, extension });
    }
    for (const loader of contributes.loaders ?? []) {
      if (!targets.has(loader.game) || instance?.kind !== 'local' || instance.openSource) continue;
      const id = extension + '/' + loader.id;
      loaders.set(id, { owner, contribution: loader });
      context.loaders.push({
        id,
        title: loader.title,
        extension,
        directory: loader.directory,
        strategy: loader.strategy,
        ...('stateFile' in loader && { stateFile: loader.stateFile }),
      });
    }
  }
  // The imported-game mod surface only exists once its loaders have resolved.
  const surfaceSlots = surfaceSlotsFor(instance, loaders.size > 0);
  context.surfaceSlots = surfaceSlots;
  context.surfaceWidgets = (Object.keys(surfaceWidgets) as SurfaceWidget[]).filter((id) => {
    const widget = surfaceWidgets[id];
    return surfaceSlots.includes(widget.slot) && (!('game' in widget) || targets.has(widget.game));
  });
  context.surfaces = bundledSurfaces.filter(
    ({ slot, game }) => surfaceSlots.includes(slot) && game && targets.has(game),
  );
  for (const { manifest } of active) {
    for (const surface of manifest.contributes.surfaces ?? []) {
      if (!surfaceSlots.includes(surface.slot) || (surface.game && !targets.has(surface.game))) continue;
      context.surfaces.push({ ...surface, id: manifest.id + '/' + surface.id, extension: manifest.id });
    }
  }
  return { context, targets, commands, loaders };
}

export class Workbench {
  readonly catalogue: ExtensionCatalogue;
  private readonly registry: ExtensionRegistry;
  private readonly activity: ExtensionActivityLog;
  constructor(private readonly ports: Ports) {
    this.catalogue = new ExtensionCatalogue(ports.catalogUrl, ports.fetcher);
    this.registry = new ExtensionRegistry(ports.profile, ports.fetcher, this.catalogue);
    this.activity = new ExtensionActivityLog(ports.profile);
  }

  listActivity() {
    return this.activity.list();
  }

  clearActivity() {
    return this.activity.clear();
  }

  list() {
    return this.registry.list();
  }

  favorites() {
    return this.registry.favorites();
  }

  async syncFavorites(ids: string[], expected: string[]) {
    return (await this.registry.edit({ action: 'favorites', ids }, expected)).favorites;
  }

  preview(source: ExtensionSource, signal?: AbortSignal) {
    return this.activity.track<ExtensionReview>(
      'review',
      (result) => result.manifest.id,
      () => this.registry.review(source, signal),
    );
  }

  async install(source: ExtensionSource, revision: string, signal?: AbortSignal) {
    if (typeof revision !== 'string' || !revision) throw new Error('Review the extension before installation.');
    const receipt = await this.activity.track<ExtensionReview>(
      'install',
      (result) => result.manifest.id,
      () => this.registry.review(source, signal, revision),
    );
    await this.ports.refreshPanels();
    return receipt;
  }

  async edit(change: ExtensionEdit) {
    const apply = () => this.registry.edit(change);
    const state =
      change.action === 'favorites'
        ? await apply()
        : change.action === 'safe-mode'
          ? await this.activity.track(change.enabled ? 'pause' : 'resume', undefined, apply)
          : await this.activity.track(change.action, change.id, apply);
    await this.ports.refreshPanels();
    return state;
  }

  async context(instanceId?: string) {
    const instance = instanceId === undefined ? undefined : await this.ports.find(instanceId);
    return resolveContributions(await this.list(), instance).context;
  }

  async resourceProvider(instanceId: string, id: string): Promise<MinecraftModelProvider | undefined> {
    const instance = await this.ports.find(instanceId);
    if (instance.kind !== 'minecraft') return;
    return this.registry.withSnapshot(async (state) => {
      const resources = resolveContributions(state, instance).context.resources ?? [];
      const selected = resources.find((entry) => entry.id === id);
      if (!selected) return;
      const { modId, folder, title, format } = selected;
      const overlap = resources.find(
        (peer) =>
          peer.id !== id &&
          (peer.folder === folder || peer.folder.startsWith(folder + '/') || folder.startsWith(peer.folder + '/')),
      );
      if (overlap)
        throw new Error(
          'Conflicting resource folders. Disable ' +
            overlap.extension +
            ' or ' +
            selected.extension +
            ' before editing.',
        );
      const owner = state.extensions.find((entry) => entry.manifest.id === selected.extension)!;
      return { id, modId, folder, title, format, revision: owner.activationRevision ?? owner.revision };
    });
  }

  async panels(instance: StoredInstance): Promise<OverlayPanel[]> {
    try {
      const { views } = resolveContributions(await this.list(), instance).context;
      return views
        .filter((v) => v.location === 'overlay')
        .slice(0, overlayPanelLimit)
        .map(({ id, title, text }) => ({ id: 'workbench:' + id, title, text }));
    } catch {
      // Broken local registry storage must never prevent a game from starting.
      return [];
    }
  }

  async invoke({ command, instanceId, argument = '' }: CommandInvocation) {
    if (typeof argument !== 'string' || argument.length > 4096)
      throw new Error('Use up to 4096 characters for command input.');
    return this.activity.track('command', command, async () => {
      const instance = instanceId === undefined ? undefined : await this.ports.find(instanceId);
      // Commands only return text. Start from an authorized snapshot and release the registry before waiting.
      const { pending } = await this.registry.withSnapshot(async (state) => {
        const match = resolveContributions(state, instance).commands.get(command);
        if (!match) throw new Error('This extension command is unavailable in the current context.');
        const pending = evaluateProvider(match.contribution.script, {
          argument,
          settings: match.owner.settings,
          ...(instance && {
            instance: {
              name: instance.name,
              kind: instance.kind,
              ...(instance.minecraft && {
                minecraft: { version: instance.minecraft.version, loader: instance.minecraft.loader },
              }),
            },
          }),
        });
        return { pending };
      });
      const result = await pending;
      if (typeof result !== 'string' || result.length > 16384)
        throw new Error('Extension commands must return up to 16384 characters of text.');
      return result;
    });
  }

  private withLoader<T>({ instanceId, loader }: LoaderSelection, use: (access: LoaderAccess) => Promise<T>) {
    const playSignal = this.ports.playSignal?.();
    return this.ports.withClosedGame(instanceId, (instance) =>
      this.registry.withSnapshot(async (state) => {
        const { loaders, targets } = resolveContributions(state, instance);
        const match = loaders.get(loader);
        if (!match || instance.kind !== 'local')
          throw new Error('This mod loader is unavailable for the selected game.');
        return use({
          profile: this.ports.profile,
          ...(playSignal && { playSignal }),
          instance,
          owner: match.owner,
          loader: match.contribution,
          peers: Array.from(loaders, ([id, { contribution }]) => ({ id, loader: contribution })),
          targetRevision: targets.get(match.contribution.game)!,
        });
      }),
    );
  }

  fingerprintMods(selection: LoaderSelection, signal: AbortSignal) {
    return this.withLoader(selection, async (access) => {
      const { view, directory, checkSnapshot } = await readLoader(access, selection);
      const files = [];
      for (const { name, enabled } of view.mods) {
        const suffix = access.loader.strategy === 'rename' && !enabled ? '.disabled' : '';
        files.push({ name, enabled, digest: await verifiedDigest(join(directory, name + suffix), signal) });
      }
      await checkSnapshot();
      return { files, game: access.loader.game, owner: access.owner.manifest.id, revision: view.revision };
    });
  }

  readMods(selection: LoaderSelection) {
    return this.activity.track('read-mods', selection.loader, () =>
      this.withLoader(selection, async (access) => (await readLoader(access, selection)).view),
    );
  }

  previewMods(request: LoaderRequest) {
    return this.activity.track('preview-mods', request.loader, () =>
      this.withLoader(request, async (access) => (await planModChange(access, request)).review),
    );
  }

  applyMods(request: LoaderRequest, revision: string) {
    return this.activity.track('apply-mods', request.loader, () =>
      this.withLoader(request, async (access) => {
        const { review, publish } = await planModChange(access, request);
        if (revision !== review.revision) throw new Error('The mod plan has changed. Review it again.');
        await publish();
        try {
          return (await readLoader(access, request)).view;
        } catch {
          // Play can preempt the final read after the approved change is already on disk.
          throw new AppliedModRefreshError();
        }
      }),
    );
  }
}
