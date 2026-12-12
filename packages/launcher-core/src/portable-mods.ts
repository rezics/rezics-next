import type { InstalledStore } from './installed.ts';
import type { MinecraftLoader } from '@rezics/launcher-contract';
import { join } from 'node:path';
import { hashArtifactFile, maxArtifactSize } from './artifact.ts';
import { existingModFolder, inspectModFolder } from './minecraft-mod-folder.ts';
import { fileInfo } from './storage.ts';

export async function verifiedDigest(path: string, signal: AbortSignal) {
  const file = await fileInfo(path);
  const hash =
    file?.isFile() &&
    file.nlink === 1 &&
    file.size <= maxArtifactSize &&
    (await hashArtifactFile(path, file.size, 'sha256', signal));
  if (!hash) throw new Error('A mod is linked, unavailable or too large to fingerprint.');
  return hash;
}

export async function portableMinecraftMods(
  store: InstalledStore,
  game: string,
  instanceId: string,
  loader: Exclude<MinecraftLoader, 'vanilla'>,
  owners: () => Promise<{ launcher: string[]; pack: string[] }>,
  signal: AbortSignal,
) {
  const managed = await store.views();
  const folder = await existingModFolder(game);
  const other = [];
  if (folder) {
    const { files, duplicates } = await inspectModFolder(folder, { instanceId, loader }, await owners());
    if (duplicates.length) throw new Error('Resolve duplicate Minecraft mods before sharing.');
    for (const file of files) {
      signal.throwIfAborted();
      if (file.owner === 'launcher' || file.state === 'ignored') continue;
      if (file.status !== 'identified' || !file.ids[0]) throw new Error('Check unidentified Minecraft mods.');
      other.push({
        id: file.owner + '.' + file.ids[0],
        digest: await verifiedDigest(join(folder, file.name), signal),
        version: file.version,
        enabled: file.state === 'active',
      });
    }
  }
  return { managed, other };
}
