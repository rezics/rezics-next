import { minecraftLoaderVersion, type MinecraftJarPlan, type PackageInstallControl } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { constants, createWriteStream } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { hashArtifactFile, maxArtifactSize } from '../artifact.ts';
import { fabricIndex } from '../fabric-mods.ts';
import { jarFile, replaceInstalled, verifyInstalled, type Installed, type InstalledStore } from '../installed.ts';
import type { Instances } from '../instances.ts';
import { existingModFolder, inspectModFolder } from '../minecraft-mod-folder.ts';
import type { MinecraftModTarget } from '../modrinth.ts';
import { localModRecord, readLocalMod } from '../packages.ts';
import { fileInfo } from '../storage.ts';

type Host = {
  instances: Pick<Instances, 'find' | 'directory' | 'gamePath'>;
  modStore: (id: string) => InstalledStore;
  committedModNames: (id: string, store: InstalledStore) => Promise<{ launcher: string[]; pack: string[] }>;
  readClosed: <T>(id: string, work: () => Promise<T>, signal?: AbortSignal) => Promise<T>;
  withInstanceMods: <T>(
    id: string,
    work: (store: InstalledStore, target: MinecraftModTarget) => Promise<T>,
    signal?: AbortSignal,
  ) => Promise<T>;
};

type CheckedJar = { plan: MinecraftJarPlan; revision: string; sourceIdentity: string };
const stale = 'The JAR, game instance or installed mods changed. Choose the JAR and review it again.';

async function identity(path: string) {
  const info = await lstat(path, { bigint: true });
  if (!info.isFile()) throw new Error('Choose a regular file without links.');
  return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join('/');
}

async function sourceIdentity(file: string, home: string) {
  if (!isAbsolute(file) || file.startsWith('\\\\') || file.startsWith('//')) {
    throw new Error('Choose a local JAR file.');
  }
  const canonical = await realpath(file);
  if (relative(resolve(file), canonical)) throw new Error('Choose the original JAR instead of a link.');
  const inside = relative(join(home, 'installed-mods'), canonical);
  if (!isAbsolute(inside) && inside !== '..' && !inside.startsWith('..' + sep)) {
    throw new Error('Choose a JAR outside the installation ledger and staging folder.');
  }
  return identity(file);
}

async function copyReviewed(file: string, path: string, expected: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size !== expected) throw new Error(stale);
    await pipeline(
      handle.createReadStream({ end: expected - 1 }),
      createWriteStream(path, { flags: 'wx', mode: 0o600 }),
      { signal },
    );
  } finally {
    await handle.close();
  }
}

async function previousFile(folder: string | null, name: string, signal: AbortSignal) {
  if (!folder) return null;
  const path = join(folder, name);
  const info = await fileInfo(path);
  if (!info) return null;
  if (!info.isFile() || info.size > maxArtifactSize)
    throw new Error('The previous local JAR is unavailable or is a link.');
  const sha256 = await hashArtifactFile(path, info.size, 'sha256', signal);
  if (!sha256) throw new Error(stale);
  return { size: info.size, sha256 };
}

export class MinecraftJarReviews {
  constructor(private readonly host: Host) {}

  inspect(id: string, file: string, signal: AbortSignal): Promise<CheckedJar> {
    // Recovery can publish files. Only read committed data before the player confirms.
    return this.host.readClosed(
      id,
      async () => {
        signal.throwIfAborted();
        const store = this.host.modStore(id);
        const installed = await store.readCommitted();
        const source = await sourceIdentity(file, this.host.instances.directory(id));
        const { plan, revision } = await this.check(id, file, file, source, store, installed, signal);
        return { plan, revision, sourceIdentity: source };
      },
      signal,
    );
  }

  async install(
    id: string,
    file: string,
    review: CheckedJar,
    control: PackageInstallControl & { signal: AbortSignal },
  ) {
    const { signal } = control;
    signal.throwIfAborted();
    if (review.plan.instanceId !== id || review.plan.conflicts.length) throw new Error(stale);
    await this.host.withInstanceMods(
      id,
      async (store, target) => {
        if (target.version !== review.plan.gameVersion || target.loader !== review.plan.loader) throw new Error(stale);
        if (review.sourceIdentity !== (await sourceIdentity(file, this.host.instances.directory(id))))
          throw new Error(stale);
        await store.edit(async (installed, stage) => {
          const path = join(stage, 'local.jar');
          await copyReviewed(file, path, review.plan.size, signal);
          const record = localModRecord(await readLocalMod(path, target, signal));
          if (record.integrity.digest !== review.plan.sha256 || jarFile(record) !== review.plan.fileName)
            throw new Error(stale);
          return {
            next: replaceInstalled(installed, [record]),
            artifacts: new Map([[record.id, path]]),
            validateStaged: async (directory) => {
              // Recheck the publication copy and live destination after the transaction prepared its backups.
              const committed = await store.readCommitted();
              if (JSON.stringify(installed) !== JSON.stringify(committed)) throw new Error(stale);
              const candidate = join(directory, jarFile(record));
              const { plan, revision } = await this.check(
                id,
                file,
                candidate,
                review.sourceIdentity,
                store,
                committed,
                signal,
              );
              if (plan.conflicts.length || revision !== review.revision) throw new Error(stale);
            },
          };
        }, control);
      },
      signal,
    );
  }

  private async check(
    id: string,
    file: string,
    artifact: string,
    source: string,
    store: InstalledStore,
    installed: Installed[],
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    const { instances } = this.host;
    const home = instances.directory(id);
    const metadata = join(home, 'instance.json');
    const generation = await identity(metadata);
    const instance = await instances.find(id);
    if (instance.kind !== 'minecraft' || instance.minecraft.loader === 'vanilla') {
      throw new Error('Select an instance with Fabric, Forge or NeoForge.');
    }
    const { version: gameVersion, loader } = instance.minecraft;
    const loaderVersion = minecraftLoaderVersion(instance.minecraft);
    if (!loaderVersion) throw new Error('Choose a loader build before importing a mod.');
    const local = await readLocalMod(artifact, { version: gameVersion, loader }, signal);
    const record = localModRecord(local);
    const previous = installed.find((entry) => entry.id === record.id);
    const fileName = jarFile(record);
    const oldName = previous && jarFile(previous);
    const folder = await existingModFolder(instances.gamePath(id));
    const owned = await this.host.committedModNames(id, store);
    const files = folder ? (await inspectModFolder(folder, { instanceId: id, loader }, owned)).files : [];
    signal.throwIfAborted();
    const conflicts = new Set<string>();
    const uncheckedFiles: string[] = [];
    if (previous && previous.source !== 'local') conflicts.add('This package ID already belongs to another provider.');
    if (folder && oldName && !relative(file, join(folder, oldName)))
      conflicts.add('Choose a source JAR outside the managed destination.');
    if (folder && oldName !== fileName && (await fileInfo(join(folder, fileName)))) {
      conflicts.add('Another file already occupies the managed destination.');
    }
    const sameName = (left: string, right: string) =>
      process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
    if (owned.pack.some((name) => sameName(name.replace(/\.disabled$/iu, ''), fileName))) {
      conflicts.add('A modpack owns this installation path.');
    }
    try {
      verifyInstalled(replaceInstalled(installed, [record]));
    } catch (error) {
      conflicts.add(error instanceof Error ? error.message : 'The managed mod requirements conflict.');
    }
    for (const entry of files) {
      if (entry.state !== 'active' || (oldName && sameName(entry.name, oldName))) continue;
      if (entry.status !== 'identified') {
        uncheckedFiles.push(entry.name);
        continue;
      }
      const duplicate = record.jarIds.filter((modId) => entry.ids.includes(modId));
      if (duplicate.length) conflicts.add(entry.name + ' already provides ' + duplicate.join(', ') + '.');
    }
    const fabric =
      local.mod.fabric &&
      fabricIndex(files.filter((entry) => !oldName || !sameName(entry.name, oldName)))(local.mod.fabric, record.jarIds);
    const plan: MinecraftJarPlan = {
      ...(fabric && { fabric }),
      instanceId: id,
      instanceName: instance.name,
      gameVersion,
      loader,
      loaderVersion,
      sourceName: basename(file),
      fileName,
      title: record.title,
      version: record.version,
      jarIds: record.jarIds,
      enabled: true,
      size: record.integrity.size,
      sha256: record.integrity.digest,
      ...(previous &&
        oldName && {
          replaced: {
            fileName: oldName,
            title: previous.title,
            version: previous.version,
            enabled: previous.enabled,
            jarIds: previous.jarIds ?? (previous.jarId ? [previous.jarId] : []),
            file: await previousFile(folder, oldName, signal),
          },
        }),
      conflicts: [...conflicts],
      uncheckedFiles,
    };
    if (source !== (await sourceIdentity(file, home)) || generation !== (await identity(metadata)))
      throw new Error(stale);
    signal.throwIfAborted();
    const revision = createHash('sha256')
      .update(JSON.stringify({ plan, generation, instance, installed, owned, files }))
      .digest('hex');
    return { plan, revision };
  }
}
