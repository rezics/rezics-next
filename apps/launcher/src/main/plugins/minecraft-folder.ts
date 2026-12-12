import type { MinecraftFolderDesktopApi, MinecraftFolderPreview } from '@rezics/launcher-contract';
import { parseMinecraftUpgradeSelection, type Launcher } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import type { PickOpenPath } from '../rpc-types';
import { record, text } from '../rpc-values';

type Review = { token: string; source: string; preview: MinecraftFolderPreview };
type Request = { id: string; controller: AbortController; review?: Review; importing?: boolean };

export function minecraftFolderDesktop(
  core: { minecraftFolders: Pick<Launcher['minecraftFolders'], 'inspect' | 'import'> },
  pick: PickOpenPath,
): { [Key in keyof MinecraftFolderDesktopApi]: (...args: unknown[]) => ReturnType<MinecraftFolderDesktopApi[Key]> } {
  let current: Request | undefined;

  return {
    async previewMinecraftFolder(request) {
      const id = text(request, 64);
      if (current?.importing) throw new Error('Wait for the current folder import to finish.');
      current?.controller.abort();
      const operation: Request = { id, controller: new AbortController() };
      current = operation;
      const { signal } = operation.controller;
      try {
        const source = await pick({ title: 'Choose a Minecraft instance folder', properties: ['openDirectory'] });
        if (!source || signal.aborted) return null;
        const preview = await core.minecraftFolders.inspect(source, signal);
        if (signal.aborted) return null;
        const token = randomUUID();
        operation.review = { token, source, preview };
        return { ...preview, token };
      } catch (error) {
        if (signal.aborted) return null;
        throw error;
      } finally {
        if (current === operation && !operation.review) current = undefined;
      }
    },
    async importMinecraftFolder(value, input) {
      const token = text(value, 64);
      const operation = current;
      if (
        !operation?.review ||
        operation.review.token !== token ||
        operation.importing ||
        operation.controller.signal.aborted
      ) {
        throw new Error('Choose and review the instance folder again.');
      }
      const { source, preview } = operation.review;
      const { name, selection, items, confirmNewerWorlds, allowCatalogue } = record(input);
      if (
        !Array.isArray(items) ||
        items.length > preview.items.length ||
        !items.every(Number.isInteger) ||
        typeof confirmNewerWorlds !== 'boolean' ||
        typeof allowCatalogue !== 'boolean'
      ) {
        throw new Error('Choose files and a version from this folder review.');
      }
      const choice = {
        name: text(name, 120),
        selection: parseMinecraftUpgradeSelection(selection),
        items,
        confirmNewerWorlds,
        allowCatalogue,
      };
      operation.importing = true;
      const { signal } = operation.controller;
      try {
        const instance = await core.minecraftFolders.import(source, preview, choice, signal);
        current = undefined;
        return instance;
      } catch (error) {
        if (signal.aborted && (error === signal.reason || (error instanceof Error && error.name === 'AbortError')))
          return null;
        throw error;
      } finally {
        operation.importing = false;
        if (signal.aborted) current = undefined;
      }
    },
    async cancelMinecraftFolder(request) {
      if (current?.id === text(request, 64)) {
        current.controller.abort();
        if (!current.importing) current = undefined;
      }
    },
  };
}
