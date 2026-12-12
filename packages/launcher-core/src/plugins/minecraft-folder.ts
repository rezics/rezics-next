import {
  defaultFabricVersion,
  defaultMinecraftVersion,
  isEarlierMinecraftRelease,
  sameMinecraftSelection,
  type MinecraftFolderChoice,
  type MinecraftFolderPreview,
} from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import type { Instances } from '../instances.ts';
import { parseMinecraftUpgradeSelection } from '../minecraft-upgrade.ts';
import type { MinecraftVersions } from '../minecraft-versions.ts';
import { humanText } from '../storage.ts';
import { reviewFolder } from './minecraft-folder-review.ts';
import { staleFolder, withMinecraftFolder } from './minecraft-folder-source.ts';

export class MinecraftFolders {
  constructor(
    private readonly root: string,
    private readonly instances: Instances,
    private readonly versions: Pick<MinecraftVersions, 'select'>,
  ) {}

  inspect(source: string, signal: AbortSignal) {
    return withMinecraftFolder(source, this.root, signal, reviewFolder);
  }

  async import(source: string, preview: MinecraftFolderPreview, choice: MinecraftFolderChoice, signal: AbortSignal) {
    const name = humanText(choice.name, 120, 'instance name');
    const requested = parseMinecraftUpgradeSelection(choice.selection);
    if (preview.selection && !sameMinecraftSelection(preview.selection, requested)) {
      throw new Error('Use the exact release and loader detected in this folder.');
    }
    const ids = choice.items;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > preview.items.length ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !Number.isInteger(id) || !preview.items[id])
    ) {
      throw new Error('Select files from the folder review.');
    }
    const files = new Map<string, string>();
    for (const index of [...ids].sort((a, b) => a - b)) {
      const item = preview.items[index]!;
      if (item.kind === 'mod' && requested.loader === 'vanilla') {
        throw new Error('Vanilla cannot load mods. Clear the selected mods or choose a mod loader.');
      }
      if (
        item.worldVersion &&
        isEarlierMinecraftRelease(requested.version, item.worldVersion) &&
        choice.confirmNewerWorlds !== true
      ) {
        throw new Error('Review and confirm the newer worlds before copying.');
      }
      for (const file of item.files) files.set(file.path, file.sha256);
    }
    const local =
      requested.version === defaultMinecraftVersion &&
      (requested.loader === 'vanilla' ||
        (requested.loader === 'fabric' && requested.fabricVersion === defaultFabricVersion));
    if (!local && choice.allowCatalogue !== true)
      throw new Error('Connect to verify the exact Minecraft release and loader.');
    const selection = await this.versions.select({ name, ...requested }, signal);
    if (!sameMinecraftSelection(selection, requested))
      throw new Error('This exact Minecraft selection is unavailable.');
    return withMinecraftFolder(source, this.root, signal, async (reader, root) => {
      const key = process.platform === 'win32' ? root.toUpperCase() : root;
      const revision = createHash('sha256')
        .update(JSON.stringify([key, selection, [...files]]))
        .digest('hex');
      return this.instances.publishMinecraftFolder(
        revision,
        name,
        selection,
        async (game) => {
          const current = await reviewFolder(reader, root, { game, files });
          if (current.revision !== preview.revision) throw new Error(staleFolder);
        },
        signal,
      );
    });
  }
}
