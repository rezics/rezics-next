import { link, lstat, mkdir, mkdtemp, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import * as v from 'valibot';
import { moveDirectoryIfVacant, type LinuxDirectoryRename } from './directory-move.ts';
import { identityOf, importInfo } from './extensions/mod-files.ts';
import { readBounded, revisionOf } from './extensions/registry.ts';
import type { LocalInstance } from './instances.ts';
import { fileInfo, reclaimLocalTree, writeJson } from './storage.ts';
import { digest, readArchiveFile } from './thunderstore-package.ts';
import { type FileDigest, sha256, treeDigest } from './thunderstore-share.ts';
import { directoryId, treeFiles } from './thunderstore-storage.ts';
import type { ProfileOperation } from './thunderstore.ts';

// Keep all executable destinations host-defined. A package cannot nominate files at the game root.
// Publish the bootstrap last and remove it first. The parked tree stays on the game's volume.
export const bootstrap = ['doorstop_config.ini', 'winhttp.dll'] as const;
export const deploymentNames = ['BepInEx', ...bootstrap] as const;
const interrupted =
  'The BepInEx session changed. Close the game, preserve both folders and retry recovery in Mod profiles.';

export function sessionFile(home: string) {
  return join(home, 'thunderstore-session.json');
}

// Protected play maps the entire game folder into the sandbox. Keep inactive code and private
// settings outside it, on the same device for no-replace moves and bootstrap hard links.
export async function runtimePath(home: string, game: string, key: string) {
  const device = async (path: string) => (await lstat(path, { bigint: true })).dev;
  const volume = await device(game);
  const parent = (await device(home)) === volume ? home : dirname(game);
  if (parent !== home && (await device(parent)) !== volume)
    throw new Error('Use a game folder on the same volume as its parent or Library storage.');
  await directoryId(parent);
  return join(parent, '.rezics-bepinex-' + key);
}

export async function requireVacant(game: string) {
  for (const name of deploymentNames) {
    if (await fileInfo(join(game, name)))
      throw new Error(`${name} already exists beside the game. Back up and move the existing loader first.`);
  }
}

// Generated settings, logs and caches stay with this exact loadout. Never silently adopt new
// plugin or loader bytes. A profile can always be deselected without deleting those changes.
function immutable(file: FileDigest) {
  return !/^BepInEx\/(?:config\/.*\.(?:cfg|ini|txt|json|toml|ya?ml|xml)|cache\/.*\.(?:cache|dat)|LogOutput\.log(?:\.\d+)?)$/iu.test(
    file.path,
  );
}

export async function verifyRuntime(folder: string, files: FileDigest[], signal?: AbortSignal) {
  const runtime = await treeFiles(folder, signal);
  if (treeDigest(runtime.filter(immutable)) !== treeDigest(files.filter(immutable)))
    throw new Error('The prepared loader or mods changed. Preserve the modified files and review a clean profile.');
  return runtime.sort((a, b) => (a.path < b.path ? -1 : 1));
}

export async function stageRuntime(
  directory: string,
  runtime: string,
  files: FileDigest[],
  rename?: LinuxDirectoryRename,
  operation?: ProfileOperation,
) {
  const stage = await mkdtemp(join(dirname(runtime), '.rezics-stage-'));
  const identity = await directoryId(stage);
  const signal = operation?.signal;
  try {
    let count = 0;
    for (const { path, bytes, sha256 } of files) {
      signal?.throwIfAborted();
      const data = await readArchiveFile(join(directory, 'overlay', path), bytes);
      if (digest(data).sha256 !== sha256) throw new Error('The profile changed. Review the files again.');
      const dest = join(stage, path);
      await mkdir(dirname(dest), { recursive: true, mode: 0o700 });
      await writeFile(dest, data, { flag: 'wx', flush: true, mode: 0o600, signal });
      operation?.progress?.(++count, files.length);
    }
    if (
      (await directoryId(stage)) !== identity ||
      treeDigest(await verifyRuntime(stage, files, signal)) !== treeDigest(files)
    )
      throw new Error('The prepared files changed during installation.');
    // Detect filesystems without hard links before making this the active setup.
    const probe = join(stage, '.rezics-link-check');
    await link(join(stage, 'winhttp.dll'), probe).catch(() => {
      throw new Error('The game volume must allow hard links for BepInEx.');
    });
    await unlink(probe);
    signal?.throwIfAborted();
    operation?.commit?.();
    await moveDirectoryIfVacant(stage, runtime, rename);
  } catch (error) {
    if ((await directoryId(stage).catch(() => undefined)) === identity) await reclaimLocalTree(stage);
    throw error;
  }
}

const journal = v.strictObject({
  scope: sha256,
  runtime: sha256,
  folder: sha256,
  bepinex: sha256,
  config: sha256,
  loader: sha256,
  checksum: sha256,
});

async function scope(game: LocalInstance) {
  const folder = dirname(game.executable);
  return revisionOf(game.id, folder, await directoryId(folder));
}

// The journal contains identities only. Reconstruct every path from the current registration.
// After any interruption either name of the directory may be present and each link is independent.
export async function recoverDeployment(home: string, game: LocalInstance, rename?: LinuxDirectoryRename) {
  const file = sessionFile(home);
  if (!(await fileInfo(file))) return false;
  if ((await importInfo(file))?.links !== 1) throw new Error(interrupted);
  const { checksum, ...receipt } = v.parse(journal, JSON.parse((await readBounded(file, 4096)).toString()));
  if (checksum !== revisionOf(receipt) || receipt.scope !== (await scope(game))) throw new Error(interrupted);
  const root = dirname(game.executable);
  const runtime = await runtimePath(home, root, receipt.runtime);
  if (receipt.folder !== (await directoryId(runtime))) throw new Error(interrupted);
  for (const name of [...bootstrap].reverse()) {
    const source = await importInfo(join(runtime, name));
    const target = join(root, name);
    const destination = await importInfo(target);
    const expected = name === 'winhttp.dll' ? receipt.loader : receipt.config;
    if (source?.identity !== expected || source.links !== (destination ? 2 : 1)) throw new Error(interrupted);
    if (destination) {
      if (destination.identity !== expected || destination.links !== 2) throw new Error(interrupted);
      await unlink(target);
    }
  }
  const active = join(root, 'BepInEx');
  const parked = join(runtime, 'BepInEx');
  if (await fileInfo(active)) {
    if ((await fileInfo(parked)) || (await directoryId(active)) !== receipt.bepinex) throw new Error(interrupted);
    await moveDirectoryIfVacant(active, parked, rename);
  }
  if ((await directoryId(parked)) !== receipt.bepinex) throw new Error(interrupted);
  await unlink(file);
  return true;
}

export async function deploy(home: string, game: LocalInstance, key: string, rename?: LinuxDirectoryRename) {
  const root = dirname(game.executable);
  const runtime = await runtimePath(home, root, key);
  const identity = async (name: string) => {
    const info = await lstat(join(runtime, name), { bigint: true });
    if (!info.isFile() || info.nlink !== 1n) throw new Error(interrupted);
    return identityOf(info);
  };
  const receipt = {
    scope: await scope(game),
    runtime: key,
    folder: await directoryId(runtime),
    bepinex: await directoryId(join(runtime, 'BepInEx')),
    config: await identity('doorstop_config.ini'),
    loader: await identity('winhttp.dll'),
  };
  if (await fileInfo(sessionFile(home))) throw new Error(interrupted);
  await requireVacant(root);
  await writeJson(sessionFile(home), { ...receipt, checksum: revisionOf(receipt) });
  await moveDirectoryIfVacant(join(runtime, 'BepInEx'), join(root, 'BepInEx'), rename);
  for (const name of bootstrap) await link(join(runtime, name), join(root, name));
}
