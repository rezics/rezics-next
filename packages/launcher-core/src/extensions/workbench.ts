import {
  overlayPanelLimit,
  type CommandInvocation,
  type ExtensionCommand,
  type ExtensionEdit,
  type ExtensionLoader,
  type ExtensionSource,
  type LoaderSelection,
  type OverlayPanel,
  type WorkbenchContext,
  type WorkbenchExtension,
  type WorkbenchState,
} from '@rezics/launcher-contract';
import { basename } from 'node:path';
import type { StoredInstance } from '../instances.ts';
import { planModChange, readLoader, type LoaderAccess, type LoaderRequest } from './mods.ts';
import { ExtensionRegistry } from './registry.ts';
import { evaluateProvider } from './runtime.ts';

type Ports = {
  profile: string;
  fetcher: typeof fetch;
  find: (id: string) => Promise<StoredInstance>;
  withClosedGame: <T>(id: string, run: (game: StoredInstance) => Promise<T>) => Promise<T>;
  refreshPanels: () => Promise<void>;
};

type Provider<T> = { owner: WorkbenchExtension; contribution: T };

function resolveContributions(state: WorkbenchState, instance?: StoredInstance) {
  const context: WorkbenchContext = { views: [], commands: [], games: [], loaders: [], libraries: [] };
  const commands = new Map<string, Provider<ExtensionCommand>>();
  const loaders = new Map<string, Provider<ExtensionLoader>>();
  const targets = new Map<string, string>();
  if (instance) targets.set('rezics.' + instance.kind, 'builtin');
  const active = state.safeMode ? [] : state.extensions.filter((entry) => entry.enabled);
  // Resolve game registrations first so load order never determines which providers are visible.
  if (instance && instance.kind !== 'minecraft') {
    for (const { manifest, revision } of active) {
      for (const game of manifest.contributes.games ?? []) {
        const executable = basename(instance.executable);
        if (
          process.platform === 'win32'
            ? executable.toLowerCase() !== game.executable.toLowerCase()
            : executable !== game.executable
        )
          continue;
        const id = manifest.id + '/' + game.id;
        targets.set(id, revision);
        context.games.push({ id, title: game.title, extension: manifest.id });
      }
    }
  }
  for (const owner of active) {
    const { id: extension, contributes } = owner.manifest;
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
  return { context, targets, commands, loaders };
}

export class Workbench {
  private readonly registry: ExtensionRegistry;
  constructor(private readonly ports: Ports) {
    this.registry = new ExtensionRegistry(ports.profile, ports.fetcher);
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
    return this.registry.review(source, signal);
  }

  async install(source: ExtensionSource, revision: string, signal?: AbortSignal) {
    if (typeof revision !== 'string' || !revision) throw new Error('Review the extension before installation.');
    const receipt = await this.registry.review(source, signal, revision);
    await this.ports.refreshPanels();
    return receipt;
  }

  async edit(change: ExtensionEdit) {
    const state = await this.registry.edit(change);
    await this.ports.refreshPanels();
    return state;
  }

  async context(instanceId?: string) {
    const instance = instanceId === undefined ? undefined : await this.ports.find(instanceId);
    return resolveContributions(await this.list(), instance).context;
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
    const instance = instanceId === undefined ? undefined : await this.ports.find(instanceId);
    return this.registry.withSnapshot(async (state) => {
      const match = resolveContributions(state, instance).commands.get(command);
      if (!match) throw new Error('This extension command is unavailable in the current context.');
      const result = await evaluateProvider(match.contribution.script, {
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
      if (typeof result !== 'string' || result.length > 16384)
        throw new Error('Extension commands must return up to 16384 characters of text.');
      return result;
    });
  }

  private withLoader<T>({ instanceId, loader }: LoaderSelection, use: (access: LoaderAccess) => Promise<T>) {
    return this.ports.withClosedGame(instanceId, (instance) =>
      this.registry.withSnapshot(async (state) => {
        const { loaders, targets } = resolveContributions(state, instance);
        const match = loaders.get(loader);
        if (!match || instance.kind !== 'local')
          throw new Error('This mod loader is unavailable for the selected game.');
        return use({
          profile: this.ports.profile,
          instance,
          owner: match.owner,
          loader: match.contribution,
          targetRevision: targets.get(match.contribution.game)!,
        });
      }),
    );
  }

  readMods(selection: LoaderSelection) {
    return this.withLoader(selection, async (access) => (await readLoader(access, selection)).view);
  }

  previewMods(request: LoaderRequest) {
    return this.withLoader(request, async (access) => (await planModChange(access, request)).review);
  }

  applyMods(request: LoaderRequest, revision: string) {
    return this.withLoader(request, async (access) => {
      const { review, publish } = await planModChange(access, request);
      if (revision !== review.revision) throw new Error('The mod plan has changed. Review it again.');
      await publish();
      return (await readLoader(access, request)).view;
    });
  }
}
