import type { GameStorageAction, GameStorageReview, OpenSourceArtifact } from '@rezics/launcher-contract';
import { createHash, randomUUID } from 'node:crypto';
import { constants, copyFile, link, lstat, mkdir, open, opendir, realpath, rm, statfs } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { hashArtifactFile } from '../artifact.ts';
import type { LocalInstance } from '../instances.ts';
import { fileInfo } from '../storage.ts';
import { verifiedGameFile } from './downloads.ts';
import { gameFiles, gameIndex } from './game-files.ts';
import { managedSaveDirectory } from './receipt.ts';

type FileIdentity = { path: string; size: number; sha256: string };
const changed = 'Game files changed. Review storage again.';

export function managedHome(instance: LocalInstance, home: string) {
  const path = instance.managedDirectory;
  if (!path) return home;
  if (!isAbsolute(path) || basename(path) !== instance.id || basename(dirname(path)) !== 'REZICS Games')
    throw new Error('Check the managed game location.');
  return path;
}

function contains(base: string, file: string) {
  const path = relative(base, file);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

async function ordinaryDirectory(directory: string) {
  if (!(await lstat(directory)).isDirectory() || relative(directory, await realpath(directory)) !== '')
    throw new Error('Choose a regular folder without links.');
}

async function* owned(home: string, artifact: OpenSourceArtifact, recovering = false): AsyncGenerator<FileIdentity> {
  // Validate the index before enumerating its paths. Remove it last so an interrupted operation can start again.
  const index = artifact.payload && { path: gameIndex, ...artifact.payload };
  if (
    index &&
    recovering &&
    !(await fileInfo(join(home, gameIndex))) &&
    !(await fileInfo(join(home, verifiedGameFile)))
  )
    return;
  if (index && !(await unchanged(home, index))) throw new Error('Repair the game index before managing storage.');
  for await (const file of gameFiles(home, artifact)) {
    const path = join('game', file.path);
    if (!contains('game', path) || path === 'game' || contains(join('game', 'saves'), path))
      throw new Error('The release overlaps a protected save folder.');
    yield { ...file, path };
  }
  yield { path: verifiedGameFile, size: artifact.size, sha256: artifact.sha256 };
  if (index) yield index;
}

async function unchanged(home: string, file: FileIdentity) {
  const path = join(home, file.path);
  if (!contains(home, path)) throw new Error(changed);
  const info = await fileInfo(path);
  if (!info?.isFile() || info.size !== file.size || relative(path, await realpath(path)) !== '') return;
  if ((await hashArtifactFile(path, file.size, 'sha256')) !== file.sha256) return;
  const now = await lstat(path);
  if (now.isFile() && now.dev === info.dev && now.ino === info.ino && now.ctimeMs === info.ctimeMs) return info;
}

async function* personalTree(home: string, sub = 'game'): AsyncGenerator<FileIdentity> {
  const root = join(home, sub);
  await ordinaryDirectory(root);
  for await (const entry of await opendir(root)) {
    const path = join(sub, entry.name);
    if (entry.isDirectory()) yield* personalTree(home, path);
    else {
      if (!entry.isFile()) throw new Error('Move linked or special files out of the game folder first.');
      const file = join(home, path);
      const { size } = await lstat(file);
      const sha256 = await hashArtifactFile(file, size, 'sha256');
      if (!sha256) throw new Error(changed);
      yield { path, size, sha256 };
    }
  }
}

async function ensureFolder(root: string, folder: string) {
  if (!contains(root, folder)) throw new Error(changed);
  await ordinaryDirectory(root);
  let parent = root;
  for (const part of relative(root, folder).split(sep).filter(Boolean)) {
    parent = join(parent, part);
    if (!(await fileInfo(parent))) await mkdir(parent);
    await ordinaryDirectory(parent);
  }
}

async function copyVerified(source: string, target: string, file: FileIdentity) {
  const from = join(source, file.path);
  const to = join(target, file.path);
  await ensureFolder(target, dirname(to));
  if (await fileInfo(to)) {
    if (await unchanged(target, file)) return;
    throw new Error('A different file is already present. Move it to a safe folder first.');
  }
  const pending = join(dirname(to), '.rezics-copy-' + randomUUID());
  await copyFile(from, pending, constants.COPYFILE_EXCL);
  try {
    const handle = await open(pending, 'r');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
    if ((await hashArtifactFile(pending, file.size, 'sha256')) !== file.sha256) throw new Error(changed);
    try {
      await link(pending, to);
    } catch (error) {
      if (!['ENOTSUP', 'EOPNOTSUPP', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await copyFile(pending, to, constants.COPYFILE_EXCL);
      if (!(await unchanged(target, file))) throw new Error(changed);
    }
  } finally {
    await rm(pending, { force: true });
  }
}

export async function ensureManagedSaves(home: string, artifact: OpenSourceArtifact) {
  const directory = managedSaveDirectory(artifact);
  if (directory) await ensureFolder(home, join(home, 'game', directory));
}

export async function restoreGameFiles(staging: string, target: string, artifact: OpenSourceArtifact) {
  await ordinaryDirectory(target);
  await ensureManagedSaves(target, artifact);
  for await (const file of owned(staging, artifact)) {
    if (!(await unchanged(staging, file))) throw new Error(changed);
    await copyVerified(staging, target, file);
  }
}

async function destinationFor(chosen: string, source: string, profile: string, id: string, transfer: boolean) {
  if (!isAbsolute(chosen)) throw new Error('Choose a games folder.');
  const parent = await realpath(chosen);
  const destination = join(parent, transfer ? 'REZICS Transfers' : 'REZICS Games', id);
  if (
    contains(source, destination) ||
    contains(destination, source) ||
    contains(dirname(dirname(profile)), destination)
  )
    throw new Error('Choose a games folder outside Library data and the current game.');
  return destination;
}

// The transfer contains the public package bytes and their block index. It deliberately never
// walks the installed working directory, which can contain saves, user additions and settings.
function transferFiles(artifact: OpenSourceArtifact): FileIdentity[] {
  const files = [{ path: verifiedGameFile, size: artifact.size, sha256: artifact.sha256 }];
  if (artifact.payload) files.push({ path: gameIndex, size: artifact.payload.size, sha256: artifact.payload.sha256 });
  return files;
}

export async function selectedTransfer(folder: string, id: string, artifact: OpenSourceArtifact) {
  if (!isAbsolute(folder) || basename(folder) !== id)
    throw new Error('Choose the matching game folder inside REZICS Transfers.');
  await ordinaryDirectory(folder);
  if (!(await fileInfo(join(folder, verifiedGameFile)))?.isFile()) throw new Error('This game transfer is incomplete.');
  return { home: folder, artifact, transfer: true as const };
}

export async function storageReview(
  instance: LocalInstance,
  profile: string,
  action: GameStorageAction,
  folder?: string,
): Promise<GameStorageReview> {
  const source = action === 'cleanup' ? instance.cleanupDirectory : managedHome(instance, profile);
  const artifact = instance.openSource?.artifact;
  if (
    !source ||
    instance.kind !== 'local' ||
    !['unlink', 'move', 'export', 'uninstall', 'cleanup'].includes(action) ||
    (action === 'unlink') === !!artifact ||
    (action === 'cleanup') !== !!instance.cleanupDirectory
  )
    throw new Error('Choose an available storage action.');
  const transfer = action === 'export';
  const target =
    action === 'move' || transfer
      ? await destinationFor(folder ?? '', source, profile, instance.id, transfer)
      : undefined;
  let allocatedBytes = 0,
    copyBytes = 0;
  const digest = createHash('sha256').update(JSON.stringify([instance, action, source, target]));
  if (artifact) {
    if (
      action !== 'cleanup' &&
      (resolve(instance.workingDirectory) !== join(source, 'game') ||
        dirname(instance.executable) !== instance.workingDirectory)
    )
      throw new Error(changed);
    if (source !== profile) managedHome({ ...instance, managedDirectory: source }, profile);
    await ordinaryDirectory(source);
    for await (const file of transfer ? transferFiles(artifact) : owned(source, artifact, action === 'cleanup')) {
      const entry = await unchanged(source, file);
      if (!entry) {
        if (target) throw new Error('Repair the game before copying it.');
        continue;
      }
      digest.update(JSON.stringify([file.path, entry.dev, entry.ino, entry.ctimeMs]));
      if (!transfer && entry.nlink === 1)
        allocatedBytes += Number.isFinite(entry.blocks) ? entry.blocks * 512 : entry.size;
      if (!file.path.startsWith('game' + sep)) copyBytes += file.size;
    }
    if (target) {
      if (!transfer && (await fileInfo(target)) && instance.transferDirectory !== target)
        throw new Error('Another copy exists here. Choose another folder.');
      if (!transfer)
        for await (const file of personalTree(source)) {
          copyBytes += file.size;
          digest.update(JSON.stringify(file));
        }
      const { bavail, bsize } = await statfs(dirname(dirname(target)));
      if (copyBytes > bavail * bsize && (transfer || !instance.transferDirectory))
        throw new Error('Choose a folder with more free space.');
    }
  }
  return {
    instanceId: instance.id,
    title: instance.name,
    action,
    source: artifact ? source : instance.executable,
    ...(target && { destination: target, copyBytes }),
    allocatedBytes,
    revision: digest.digest('hex'),
  };
}

export async function applyStorage(
  instance: LocalInstance,
  profile: string,
  review: GameStorageReview,
  persist: (next: LocalInstance) => Promise<unknown>,
) {
  const { source, destination, action, revision } = review;
  const folder = destination && dirname(dirname(destination));
  const confirm = async () => {
    const current = await storageReview(instance, profile, action, folder);
    if (current.revision !== revision || current.source !== source || current.destination !== destination)
      throw new Error(changed);
  };
  await confirm();
  if (action === 'unlink') {
    await persist({ ...instance, removed: 'unlinked' });
    return;
  }
  if (!instance.openSource) throw new Error(changed);
  const { artifact } = instance.openSource;
  if (action === 'export') {
    if (!folder || !destination) throw new Error(changed);
    await ensureFolder(folder, destination);
    for (const file of transferFiles(artifact)) await copyVerified(source, destination, file);
    return;
  }
  let next: LocalInstance = { ...instance, cleanupDirectory: source };
  if (destination) {
    // Record the new location before copying. Re-selecting it after an interruption can only reuse identical files.
    await persist({ ...instance, transferDirectory: destination });
    await ensureFolder(folder!, destination);
    for await (const file of personalTree(source)) await copyVerified(source, destination, file);
    if ((await fileInfo(join(source, 'game', 'saves')))?.isDirectory())
      await ensureFolder(destination, join(destination, 'game', 'saves'));
    await restoreGameFiles(source, destination, artifact);
    await confirmAfterMove(instance, source, destination, artifact);
    const workingDirectory = join(destination, 'game');
    next = {
      ...next,
      managedDirectory: destination,
      workingDirectory,
      executable: join(workingDirectory, basename(instance.executable)),
    };
    delete next.transferDirectory;
  } else if (action === 'uninstall') next.removed = 'uninstalled';
  await persist(next);
  for await (const file of owned(source, artifact, action === 'cleanup')) {
    if (await unchanged(source, file)) await rm(join(source, file.path));
  }
  delete next.cleanupDirectory;
  await persist(next);
}

async function confirmAfterMove(
  instance: LocalInstance,
  source: string,
  destination: string,
  artifact: OpenSourceArtifact,
) {
  if (resolve(instance.workingDirectory) !== join(source, 'game')) throw new Error(changed);
  for await (const file of owned(source, artifact)) {
    if (!(await unchanged(destination, file))) throw new Error(changed);
  }
  for await (const file of personalTree(source)) {
    if (!(await unchanged(destination, file))) throw new Error(changed);
  }
}
