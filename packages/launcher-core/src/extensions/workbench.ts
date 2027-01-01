import {
  bundledPluginManifests,
  bundledSurfaces,
  gameSurfaceSlots,
  globalSurfaceSlots,
  loaderRoots,
  overlayPanelLimit,
  surfaceWidgets,
  extensionActivation,
  extensionServerEntry,
  extensionServerSources,
  surfaceSource,
  type SurfaceWidget,
  type SurfaceSlot,
  type CommandInvocation,
  type ExtensionCommand,
  type ExtensionEdit,
  type ExtensionLoader,
  type GameServerSource,
  type MinecraftModelProvider,
  type ExtensionReview,
  type ExtensionSource,
  type LoaderSelection,
  type ProviderSaveSelection,
  type ProviderSaveReview,
  type OverlayPanel,
  type WorkbenchContext,
  type WorkbenchExtension,
  type WorkbenchState,
} from '@rezics/launcher-contract';
import { dirname, join, relative } from 'node:path';
import { pathOverlaps, type LocalInstance, type StoredInstance } from '../instances.ts';
import { LaunchFailure, launchIssues } from '../launch-issues.ts';
import { storagePath } from '../storage.ts';
import { discoverLocalSave } from '../local-save-discovery.ts';
import { inspectGamePath, matchGame } from './game-evidence.ts';
import { planModChange, readLoader, recoverLoader, type LoaderAccess, type LoaderRequest } from './mods.ts';
import { ExtensionRegistry, revisionOf } from './registry.ts';
import { verifiedDigest } from '../portable-mods.ts';
import { AppliedModRefreshError, ExtensionActivityLog } from './activity.ts';
import { ExtensionCatalogue } from './catalogue.ts';
import { destination, pendingModChanges } from './mod-files.ts';
import { evaluateProvider } from './runtime.ts';

type Ports = {
  catalogUrl?: string;
  profile: string;
  playSignal?: () => AbortSignal;
  fetcher: typeof fetch;
  find: (id: string) => Promise<StoredInstance>;
  withClosedGame: <T>(id: string, run: (game: StoredInstance) => Promise<T>) => Promise<T>;
  refreshPanels: () => Promise<void>;
  planSave?: (
    game: LocalInstance,
    folder: string,
  ) => Promise<{ current: string; commit(recheck: () => Promise<void>): Promise<void> }>;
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

async function resolveContributions(state: WorkbenchState, profile: string, instance?: StoredInstance) {
  const context: WorkbenchContext = { views: [], commands: [], games: [], loaders: [], libraries: [] };
  const commands = new Map<string, Provider<ExtensionCommand>>();
  const loaders = new Map<string, Provider<ExtensionLoader>>();
  const targets = new Map<string, string>();
  if (instance) targets.set('rezics.' + instance.kind, 'builtin');
  const active = state.extensions.filter((entry) => extensionActivation(entry, state.safeMode) === 'enabled');
  // Resolve game registrations first so load order never determines which providers are visible.
  if (instance && instance.kind !== 'minecraft') {
    for (const { manifest, revision, activationRevision } of active) {
      for (const game of manifest.contributes.games ?? []) {
        const evidence = await matchGame(instance, game, profile);
        if (!evidence) continue;
        const id = manifest.id + '/' + game.id;
        targets.set(id, revisionOf(activationRevision ?? revision, evidence));
        const saveDirectories = instance.kind === 'local' && !instance.openSource ? game.saveDirectories : undefined;
        const selectedSave = saveDirectories?.find(
          (path) =>
            instance.saveDirectory && !relative(join(dirname(instance.executable), path), instance.saveDirectory),
        );
        context.games.push({
          id,
          title: game.title,
          extension: manifest.id,
          executable: game.executable,
          ...(game.evidence && { evidence: game.evidence }),
          ...(saveDirectories && { saveDirectories }),
          ...(selectedSave && { selectedSave }),
        });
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
      for (const server of contributes.servers ?? []) {
        const { address, name: title } = extensionServerEntry(server);
        (context.servers ??= []).push({ id: extension + '/' + server.id, extension, title, address });
      }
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
        ...(loader.additionalRoots && { additionalRoots: loader.additionalRoots }),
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
  for (const owner of state.extensions) {
    for (const surface of owner.manifest.contributes.surfaces ?? []) {
      if (!surfaceSlots.includes(surface.slot) || (surface.game && !targets.has(surface.game))) continue;
      const source = surfaceSource(owner, surface, state.safeMode);
      (context.surfaceSources ??= []).push(source);
      if (source.activation === 'enabled')
        context.surfaces.push({ ...surface, id: source.id, extension: source.extension });
    }
  }
  return { context, targets, commands, loaders };
}

export class Workbench {
  readonly catalogue: ExtensionCatalogue;
  private readonly registry: ExtensionRegistry;
  private readonly activity: ExtensionActivityLog;
  private readonly revocationObservers = new Set<() => void>();
  constructor(private readonly ports: Ports) {
    this.catalogue = new ExtensionCatalogue(ports.catalogUrl, ports.fetcher, async (release) => {
      try {
        await this.registry.revoke(release);
      } finally {
        for (const notify of this.revocationObservers) notify();
        await this.ports.refreshPanels();
      }
    });
    this.registry = new ExtensionRegistry(ports.profile, ports.fetcher, this.catalogue);
    this.activity = new ExtensionActivityLog(ports.profile);
  }

  onRevocation(notify: () => void) {
    this.revocationObservers.add(notify);
    return () => this.revocationObservers.delete(notify);
  }

  onActivityChanged(notify: () => void) {
    return this.activity.onChange(notify);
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
    return (await resolveContributions(await this.list(), this.ports.profile, instance)).context;
  }

  async serverSources(): Promise<GameServerSource[]> {
    return extensionServerSources(await this.list());
  }

  async resourceProvider(instanceId: string, id: string): Promise<MinecraftModelProvider | undefined> {
    const instance = await this.ports.find(instanceId);
    if (instance.kind !== 'minecraft') return;
    return this.registry.withSnapshot(async (state) => {
      const resources = (await resolveContributions(state, this.ports.profile, instance)).context.resources ?? [];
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
      const { views } = (await resolveContributions(await this.list(), this.ports.profile, instance)).context;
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
        const match = (await resolveContributions(state, this.ports.profile, instance)).commands.get(command);
        if (!match) throw new Error('This extension command is unavailable in the current context.');
        const pending = this.registry.execute(state, match.owner, match.contribution.game, (signal) =>
          evaluateProvider(
            match.contribution.script,
            {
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
            },
            false,
            signal,
          ),
        );
        return { pending };
      });
      const result = await pending;
      if (typeof result !== 'string' || result.length > 16384)
        throw new Error('Extension commands must return up to 16384 characters of text.');
      return result;
    });
  }

  private providerSave({ instanceId, game, directory, evidenceRevision }: ProviderSaveSelection, expected?: string) {
    return this.ports.withClosedGame(instanceId, (instance) =>
      this.registry.withSnapshot(async (state) => {
        const { profile, planSave } = this.ports;
        if (instance.kind !== 'local' || instance.openSource || !planSave) {
          throw new Error('Choose a manually imported local game.');
        }
        const { context, targets, loaders } = await resolveContributions(state, profile, instance);
        const builtIn = game === 'rezics.local';
        const checkDiscovery = async () => {
          const suggestion = await discoverLocalSave(instance, profile);
          if (
            !suggestion ||
            suggestion.selection.directory !== directory ||
            suggestion.selection.evidenceRevision !== evidenceRevision
          )
            throw new Error('The detected save folder changed. Check Settings again.');
        };
        if (builtIn) await checkDiscovery();
        else if (!context.games.find((entry) => entry.id === game)?.saveDirectories?.includes(directory)) {
          throw new Error('This save suggestion is unavailable. Check the game edition and enabled extensions.');
        }
        const { target: proposed, identity } = await inspectGamePath(instance, profile, directory, 'save');
        const base = dirname(instance.executable);
        const overlaps = (path: string) => pathOverlaps(proposed, join(base, path));
        if (
          context.games.some((entry) => entry.evidence?.some(overlaps)) ||
          Array.from(loaders.values()).some(({ contribution }) =>
            loaderRoots(contribution).some((root) => overlaps(root.directory)),
          )
        ) {
          throw new Error('Choose a save folder separate from game markers and active mod folders.');
        }
        const { current, commit } = await planSave(instance, proposed);
        const source = builtIn ? evidenceRevision : targets.get(game);
        const revision = revisionOf(instance, game, directory, source, identity, current, proposed);
        const review: ProviderSaveReview = {
          instanceId,
          game,
          directory,
          current,
          proposed,
          revision,
          ...(builtIn && evidenceRevision && { evidenceRevision }),
        };
        if (expected !== undefined) {
          if (expected !== revision) throw new Error('The save suggestion changed. Review it again.');
          await commit(async () => {
            const fresh = await inspectGamePath(instance, profile, directory, 'save');
            const matched = await resolveContributions(state, profile, instance);
            if (revisionOf([...matched.targets]) !== revisionOf([...targets]))
              throw new Error('The game evidence changed. Review the suggestion again.');
            if (fresh.identity !== identity) throw new Error('The suggested folder changed. Review it again.');
            if (builtIn) await checkDiscovery();
          });
        }
        return review;
      }),
    );
  }

  previewSave(selection: ProviderSaveSelection) {
    return this.providerSave(selection);
  }

  applySave(selection: ProviderSaveSelection, revision: string) {
    if (!revision) throw new Error('Review the suggested save folder first.');
    return this.providerSave(selection, revision);
  }

  private async loaderAccess(state: WorkbenchState, instance: StoredInstance, loader: string): Promise<LoaderAccess> {
    const { context, loaders, targets } = await resolveContributions(state, this.ports.profile, instance);
    const match = loaders.get(loader);
    if (!match || instance.kind !== 'local') throw new Error('This mod loader is unavailable for the selected game.');
    const target = match.contribution.game;
    const targetRevision = targets.get(target)!;
    const evidence = context.games.flatMap((entry) => entry.evidence ?? []);
    return {
      profile: this.ports.profile,
      instance,
      owner: match.owner,
      loader: match.contribution,
      peers: Array.from(loaders, ([id, { contribution }]) => ({ id, loader: contribution })),
      targetRevision,
      evidence,
      verifyTarget: async () => {
        const fresh = await resolveContributions(state, this.ports.profile, instance);
        if (
          revisionOf([...fresh.targets]) !== revisionOf([...targets]) ||
          revisionOf([...fresh.loaders.keys()]) !== revisionOf([...loaders.keys()])
        ) {
          throw new Error('The game evidence or active loaders changed. Review the change again.');
        }
      },
    };
  }

  private withLoader<T>({ instanceId, loader }: LoaderSelection, use: (access: LoaderAccess) => Promise<T>) {
    const playSignal = this.ports.playSignal?.();
    return this.ports.withClosedGame(instanceId, (instance) =>
      this.registry.withSnapshot(async (state) => {
        const access = await this.loaderAccess(state, instance, loader);
        return this.registry.execute(state, access.owner, access.loader.game, (signal) =>
          use({
            ...access,
            playSignal: playSignal ? AbortSignal.any([signal, playSignal]) : signal,
            verifyTarget: async () => {
              await access.verifyTarget?.();
              signal.throwIfAborted();
            },
          }),
        );
      }),
    );
  }

  // The caller already owns the launch locks. Re-entering withClosedGame here would deadlock.
  async recoverModsForPlay(
    instance: StoredInstance,
    registrations: () => Promise<LocalInstance[]>,
    mode: 'review' | 'play' = 'play',
  ) {
    if (instance.kind === 'minecraft') return;
    const blocked = (summary: string) => new LaunchFailure({ ...launchIssues.mods, summary });
    const profile = this.ports.profile;
    try {
      const pending = await pendingModChanges(profile);
      const own = pending.get(instance.id);
      pending.delete(instance.id);
      if (pending.size) {
        const roots = [
          dirname(instance.executable),
          instance.workingDirectory,
          dirname(await storagePath(instance.executable)),
          await storagePath(instance.workingDirectory),
        ];
        for (const other of await registrations()) {
          if (!pending.delete(other.id)) continue;
          const installation = dirname(other.executable);
          const resolved = await storagePath(installation);
          if (roots.some((root) => pathOverlaps(root, installation) || pathOverlaps(root, resolved))) {
            throw blocked(
              'An interrupted mod change affects this shared folder. Restore installation ' +
                other.id +
                ' from the archive if needed and open Manage mods there before playing.',
            );
          }
        }
        if (pending.size)
          throw blocked(
            'A mod receipt has no matching installation. Preserve the game files and restore the missing installation record in this profile.',
          );
      }
      if (!own) return;
      if (mode === 'review')
        throw blocked(
          'An interrupted mod change needs attention. Restore and enable ' +
            [...own][0] +
            ' if necessary, then open Manage mods before reviewing protected play.',
        );
      await this.registry.withSnapshot(async (state) => {
        for (const loader of own) {
          const access = await this.loaderAccess(state, instance, loader).catch(() => {
            throw blocked(
              'Interrupted mod change. Restore and enable the game extension and loader ' +
                loader +
                ' in Extensions. Check safe mode and reopen Manage mods.',
            );
          });
          try {
            const { recovery } = await this.registry.execute(state, access.owner, access.loader.game, () =>
              recoverLoader(access, loader),
            );
            if (!recovery) throw new Error('The receipt disappeared during recovery.');
          } catch {
            throw blocked(
              'Interrupted mod change. Preserve the files and profile workbench receipt. Open Manage mods for ' +
                loader +
                ' to check for changes or links.',
            );
          }
        }
      });
    } catch (error) {
      if (error instanceof LaunchFailure) throw error;
      throw blocked(
        'Could not verify unfinished mod changes. Preserve the profile workbench folder and check its permissions and mod receipts.',
      );
    }
  }

  fingerprintMods(selection: LoaderSelection, signal: AbortSignal) {
    return this.withLoader(selection, async (access) => {
      const { view, checkSnapshot } = await readLoader(access, selection);
      const files = [];
      for (const { name, enabled } of view.mods) {
        const suffix = access.loader.strategy === 'rename' && !enabled ? '.disabled' : '';
        files.push({
          name,
          enabled,
          digest: await verifiedDigest(join(await destination(access, name), name + suffix), signal),
        });
      }
      await checkSnapshot();
      return {
        files,
        orderable: view.orderable,
        game: access.loader.game,
        owner: access.owner.manifest.id,
        revision: view.revision,
      };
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
