import type { ExtensionSource, ProviderSaveReview, WorkbenchDesktopApi } from '@rezics/launcher-contract';
import type { Launcher, LoaderRequest } from '@rezics/launcher-core';
import type { MarketplaceApi } from '../shared/marketplace';
import { marketplaceRpc } from './marketplace';
import type { DesktopRpcHandlers, PickOpenPath } from './rpc-types';
import { optionalText, text } from './rpc-values';
import { extensionEdit, invocation, loaderSelection, modRequest, providerSave } from './workbench-values';

export function workbenchRpc(
  workbench: Launcher['workbench'],
  pick: PickOpenPath,
  changed: () => void,
  modsChanged: (instanceId: string) => void,
) {
  let extension: { source: ExtensionSource; revision: string } | undefined;
  let mods: { request: LoaderRequest; revision: string } | undefined;
  let save: ProviderSaveReview | undefined;
  let generation = 0;

  async function preview(source: ExtensionSource, epoch: number) {
    const review = await workbench.preview(source);
    if (generation !== epoch) throw new Error('Review the extension in the current window.');
    extension = { source, revision: review.revision };
    return review;
  }

  async function previewMods(request: LoaderRequest, epoch: number) {
    const review = await workbench.previewMods(request);
    if (generation !== epoch) throw new Error('Review the mods in the current window.');
    mods = { request, revision: review.revision };
    return review;
  }

  const market = marketplaceRpc(preview, () => generation);
  const handlers: Pick<DesktopRpcHandlers, keyof WorkbenchDesktopApi | keyof MarketplaceApi> = {
    ...market.handlers,
    listWorkbenchExtensions: () => workbench.list(),
    async chooseWorkbenchExtension() {
      const epoch = generation;
      const file = await pick({
        title: 'Choose a Launcher extension',
        properties: ['openFile'],
        filters: [{ name: 'Launcher extension or manifest', extensions: ['rezext', 'json'] }],
      });
      return file ? preview({ kind: 'file', file }, epoch) : null;
    },
    previewGitHubExtension(url, sha256, updateId) {
      return preview(
        {
          kind: 'github',
          url: text(url, 2048),
          ...(sha256 !== undefined && { sha256: text(sha256, 64) }),
          ...(updateId !== undefined && { updateId: text(updateId, 97) }),
        },
        generation,
      );
    },
    async installWorkbenchExtension(revision) {
      if (!extension || extension.revision !== revision) throw new Error('Review this extension again.');
      const review = await workbench.install(extension.source, extension.revision);
      if (extension?.revision === revision) extension = undefined;
      changed();
      return review;
    },
    async editWorkbenchExtension(edit) {
      const value = await workbench.edit(extensionEdit(edit));
      changed();
      return value;
    },
    workbenchContext: (id) => workbench.context(optionalText(id, 120)),
    runWorkbenchCommand: (input) => workbench.invoke(invocation(input)),
    async previewProviderSave(input) {
      const epoch = generation;
      const review = await workbench.previewSave(providerSave(input));
      if (generation !== epoch) throw new Error('Review the save suggestion in the current window.');
      save = review;
      return review;
    },
    async applyProviderSave(revision) {
      if (!save || save.revision !== revision) throw new Error('Review this save suggestion again.');
      const review = save;
      save = undefined;
      const result = await workbench.applySave(review, review.revision);
      changed();
      return result;
    },
    readWorkbenchMods: (input) => workbench.readMods(loaderSelection(input)),
    previewWorkbenchMods: (input) => previewMods(modRequest(input), generation),
    async chooseWorkbenchMod(input) {
      const selection = loaderSelection(input);
      const epoch = generation;
      const file = await pick({ title: 'Choose a local mod or ZIP', properties: ['openFile'] });
      return file ? previewMods({ ...selection, action: 'import', file }, epoch) : null;
    },
    async applyWorkbenchMods(revision) {
      if (!mods || mods.revision !== revision) throw new Error('Review this mod change again.');
      const value = await workbench.applyMods(mods.request, mods.revision);
      if (mods?.revision === revision) mods = undefined;
      modsChanged(value.instanceId);
      return value;
    },
  };
  return {
    handlers,
    abandon() {
      market.abandon();
      generation++;
      save = undefined;
      extension = undefined;
      mods = undefined;
    },
  };
}
