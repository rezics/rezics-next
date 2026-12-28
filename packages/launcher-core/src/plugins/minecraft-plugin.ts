import { minecraftPlugin, parseMinecraftDownloadSource, type MinecraftDownloadSource } from '@rezics/launcher-contract';
import { join } from 'node:path';
import type { InstalledStore } from '../installed.ts';
import { MinecraftAuth, type SecretStorage } from '../minecraft-auth.ts';
import { MinecraftVersions } from '../minecraft-versions.ts';
import { Minecraft } from '../minecraft.ts';
import type { MinecraftModTarget } from '../modrinth.ts';
import type { ModrinthRequests } from '../modrinth-requests.ts';
import type { Packages } from '../packages.ts';
import { Locks, readJson, writeJson } from '../storage.ts';
import { ModrinthPackProvider } from './modrinth-pack-provider.ts';
import { ModrinthPacks } from './modrinth-pack.ts';

export type MinecraftPluginOptions = {
  dataDir: string;
  modrinth: ModrinthRequests;
  packages: Pick<Packages, 'previewModrinth' | 'installModrinth' | 'importLocal' | 'repairMod'> & {
    readonly modrinth: Pick<Packages['modrinth'], 'search' | 'list'>;
  };
  minecraftClientId?: string | undefined;
  secretStorage?: SecretStorage | undefined;
  fetch?: typeof fetch | undefined;
};

function minecraftDownloadSource(root: string) {
  const file = join(root, 'minecraft-download-source.json');
  const locks = new Locks();
  const listeners = new Set<() => void>();
  return {
    read: () =>
      locks.run(file, async () => {
        const saved = await readJson<unknown>(file).catch((cause: unknown) => {
          throw new Error('Cannot read the Minecraft download source. Try again or save a new choice.', { cause });
        });
        return parseMinecraftDownloadSource(
          saved === undefined ? process.env.REZICS_MINECRAFT_MIRROR || 'official' : saved,
        );
      }),
    set: (source: MinecraftDownloadSource) =>
      locks.run(file, async () => {
        const value = parseMinecraftDownloadSource(source);
        await writeJson(file, value).catch((cause: unknown) => {
          throw new Error(
            'Cannot save the Minecraft download source. Check write access to this Launcher profile and retry.',
            { cause },
          );
        });
        for (const notify of listeners) {
          try {
            notify();
          } catch {
            // The preference was saved even if the window closed.
          }
        }
        return value;
      }),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function createMinecraftPlugin(options: MinecraftPluginOptions) {
  const downloadSource = minecraftDownloadSource(options.dataDir);
  const auth = new MinecraftAuth(
    options.minecraftClientId,
    join(options.dataDir, 'minecraft-account.json'),
    options.secretStorage,
    options.fetch,
  );
  const versions = new MinecraftVersions(options.fetch ?? fetch);
  const game = new Minecraft(options.dataDir, auth, versions);
  const { packages } = options;
  const mods = {
    search: (query: string, target: MinecraftModTarget, cursor?: string) =>
      packages.modrinth.search(query, target, cursor),
    versions: (projectId: string, target: MinecraftModTarget) => packages.modrinth.list(projectId, target),
    preview: packages.previewModrinth.bind(packages),
    install: packages.installModrinth.bind(packages),
    importLocal: (store: InstalledStore, file: string, target: MinecraftModTarget) =>
      packages.importLocal(store, file, target),
    repair: (store: InstalledStore, packageId: string, target: MinecraftModTarget, file?: string) =>
      packages.repairMod(store, packageId, target, file),
  };
  const packs = new ModrinthPacks(options.modrinth.fetch);
  const packProvider = new ModrinthPackProvider(options.dataDir, options.modrinth, packs);
  void packProvider.recover().catch(() => {});
  return { manifest: minecraftPlugin, auth, downloadSource, versions, game, mods, packs, packProvider };
}
