import { createHash } from 'node:crypto';
import { link, lstat, open, opendir, realpath, unlink } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { hashArtifactFile } from './artifact.ts';
import { filenameKey, identityOf, importInfo, maxMods } from './extensions/mod-files.ts';
import { readBounded, revisionOf } from './extensions/registry.ts';
import { GAME_PACK_FILE_LIMIT, gamePackFolders, type PackGame } from '@rezics/launcher-contract';
import { inspectGamePack, packFilename } from './game-pack-formats.ts';
import { fileInfo } from './storage.ts';

export type GamePackTarget = { root: string; game: PackGame };
export type GamePackRequest = GamePackTarget &
  (
    | { action: 'install'; gameVersion: string; file: string; size: number; sha256: string }
    | { action: 'remove'; name: string }
  );

const stale = 'The game folder or pack changed. Review it again.';
const unsafe = 'Choose an existing absolute path without links or aliases.';

async function original(path: string) {
  if (!isAbsolute(path) || path !== resolve(path) || relative(path, await realpath(path))) throw new Error(unsafe);
}

async function location({ root, game }: GamePackTarget) {
  if (!['win32', 'linux', 'darwin'].includes(process.platform) || !Object.hasOwn(gamePackFolders, game)) {
    throw new Error('Choose a supported desktop game.');
  }
  await original(root);
  const directory = join(root, gamePackFolders[game]);
  try {
    await original(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw new Error(`Choose a game data folder that already contains ${gamePackFolders[game]}.`);
    throw error;
  }
  const stat = await lstat(directory, { bigint: true });
  if (!stat.isDirectory()) throw new Error(unsafe);
  return { directory, identity: identityOf(stat), prefix: '.rezics-' + game + '-' };
}

type Location = Awaited<ReturnType<typeof location>>;
type Receipt = { name: string; sha256: string; marker: string };

function receipt({ prefix }: Location, name: string, sha256: string): Receipt {
  return { name, sha256, marker: prefix + sha256 + '-' + name + '.data' };
}

async function inventory(folder: Location) {
  const entries = new Map<string, string>();
  const receipts = new Map<string, Receipt>();
  let count = 0;
  let managedBytes = 0;
  for await (const { name } of await opendir(folder.directory)) {
    if (++count > 4096) throw new Error('This pack folder exceeds 4096 entries.');
    if (name.startsWith(folder.prefix)) {
      const match = /^([a-f0-9]{64})-(.+)\.data$/u.exec(name.slice(folder.prefix.length));
      if (!match || !packFilename(match[2]) || receipts.has(filenameKey(match[2]))) {
        throw new Error('Check conflicting game pack records in ' + folder.directory);
      }
      managedBytes += (await fileInfo(join(folder.directory, name)))?.size ?? 0;
      receipts.set(filenameKey(match[2]), receipt(folder, match[2], match[1]));
    } else {
      const key = filenameKey(name);
      if (entries.has(key)) throw new Error('Resolve duplicate names in the game pack folder.');
      entries.set(key, name);
    }
  }
  if (receipts.size > maxMods) throw new Error('Too many managed game packs.');
  return { entries, receipts, managedBytes };
}

// A hard link to the same file is both the publication stage and proof of ownership.
// A copied receipt, a same-byte replacement or an extra link cannot authorize deletion.
async function verify(folder: Location, record: Receipt, installed: boolean) {
  const path = join(folder.directory, record.marker);
  const info = await importInfo(path);
  if (
    !info ||
    info.links !== (installed ? 2 : 1) ||
    info.bytes > GAME_PACK_FILE_LIMIT ||
    (await hashArtifactFile(path, info.bytes, 'sha256')) !== record.sha256
  )
    throw new Error(stale);
  const target = await importInfo(join(folder.directory, record.name));
  if (installed ? target?.identity !== info.identity : !!target) throw new Error(stale);
  const current = await importInfo(path);
  if (current?.identity !== info.identity || current.links !== info.links || current.modified !== info.modified) {
    throw new Error(stale);
  }
  return info;
}

export async function listGamePacks(input: GamePackTarget) {
  const folder = await location(input);
  const { entries, receipts } = await inventory(folder);
  const managed = [];
  let remaining = 1024 ** 3;
  for (const [key, record] of receipts) {
    const path = join(folder.directory, record.marker);
    const size = (await fileInfo(path))?.size ?? 0;
    const installed = entries.has(key);
    const row = { name: record.name, sha256: record.sha256 };
    if (size > remaining) {
      managed.push({ ...row, status: 'unchecked' });
      continue;
    }
    remaining -= size;
    try {
      if (installed && entries.get(key) !== record.name) throw new Error(stale);
      const info = await verify(folder, record, installed);
      managed.push({ ...row, size: info.bytes, status: installed ? 'installed' : 'detached' });
    } catch {
      managed.push({ ...row, status: 'changed' });
    }
  }
  const unmanaged = [...entries].filter(([key]) => key.endsWith('.zip') && !receipts.has(key)).map(([, name]) => name);
  return { directory: folder.directory, managed, unmanaged };
}

async function plan(input: GamePackRequest) {
  const folder = await location(input);
  const { entries, receipts, managedBytes } = await inventory(folder);
  const context = { game: input.game, platform: process.platform, directory: folder.directory };
  if (input.action === 'remove') {
    const key = filenameKey(input.name);
    const record = receipts.get(key);
    if (!record || record.name !== input.name || (entries.has(key) && entries.get(key) !== record.name)) {
      throw new Error('Only an unchanged, managed game pack can be removed.');
    }
    const installed = entries.has(key);
    const info = await verify(folder, record, installed);
    const review = {
      ...context,
      action: input.action,
      name: record.name,
      size: info.bytes,
      sha256: record.sha256,
      installed,
    };
    return {
      action: 'remove' as const,
      review: { ...review, revision: revisionOf(folder, review, info.identity) },
      folder,
      record,
      info,
      installed,
    };
  }
  if (
    input.action !== 'install' ||
    typeof input.gameVersion !== 'string' ||
    !Number.isSafeInteger(input.size) ||
    input.size <= 0 ||
    input.size > GAME_PACK_FILE_LIMIT ||
    !/^[a-f0-9]{64}$/u.test(input.sha256)
  )
    throw new Error('Choose a pinned game pack up to 128 MiB.');
  await original(input.file);
  const info = await importInfo(input.file);
  if (info?.links !== 1 || info.bytes !== input.size) throw new Error('Check the source size and remove links.');
  const bytes = await readBounded(input.file, input.size);
  if (bytes.length !== input.size || createHash('sha256').update(bytes).digest('hex') !== input.sha256) {
    throw new Error('The game pack failed SHA-256 verification.');
  }
  const pack = await inspectGamePack(bytes, input.game, input.gameVersion, basename(input.file));
  const key = filenameKey(pack.name);
  if (entries.has(key) || entries.has(key + '.disabled') || entries.has(key.slice(0, -4)) || receipts.has(key)) {
    throw new Error('A matching game pack already exists. Review its removal first.');
  }
  if (managedBytes + input.size > 1024 ** 3) throw new Error('The managed game pack inventory would exceed 1 GiB.');
  if (receipts.size >= maxMods || entries.size + receipts.size > 4094) throw new Error('The game pack folder is full.');
  const record = receipt(folder, pack.name, input.sha256);
  const review = {
    ...context,
    ...pack,
    action: input.action,
    gameVersion: input.gameVersion,
    file: input.file,
    size: input.size,
    sha256: input.sha256,
  };
  return {
    action: 'install' as const,
    review: { ...review, revision: revisionOf(folder, review, info.identity) },
    folder,
    record,
    bytes,
  };
}

export async function reviewGamePack(input: GamePackRequest) {
  return (await plan(input)).review;
}

export async function applyGamePack(input: GamePackRequest, revision: string, signal?: AbortSignal) {
  const change = await plan(input);
  const { review, folder, record } = change;
  const checkFolder = async () => {
    if (revision !== review.revision || (await location(input)).identity !== folder.identity) throw new Error(stale);
  };
  await checkFolder();
  signal?.throwIfAborted();
  const marker = join(folder.directory, record.marker);
  const file = join(folder.directory, record.name);
  if (change.action === 'install') {
    const stage = await open(marker, 'wx', 0o600);
    try {
      await stage.writeFile(change.bytes);
      await stage.sync();
      const staged = await verify(folder, record, false);
      if (staged.identity !== identityOf(await stage.stat({ bigint: true }))) throw new Error(stale);
      await checkFolder();
      signal?.throwIfAborted();
      await link(marker, file);
    } catch (error) {
      // Only discard our own unlinked stage. Preserve changed or ambiguous records for inspection.
      await checkFolder();
      const info = await importInfo(marker);
      const handle = await stage.stat({ bigint: true });
      if (
        info?.identity === identityOf(handle) &&
        info.links === 1 &&
        info.bytes === change.bytes.length &&
        (await hashArtifactFile(marker, info.bytes, 'sha256')) === record.sha256
      )
        await unlink(marker);
      throw error;
    } finally {
      await stage.close();
    }
  } else {
    if (change.installed) {
      const current = await importInfo(file);
      if (
        current?.identity !== change.info.identity ||
        current.links !== 2 ||
        current.modified !== change.info.modified
      )
        throw new Error(stale);
      await unlink(file);
    }
    const detached = await verify(folder, record, false);
    if (detached.identity !== change.info.identity) throw new Error(stale);
    await checkFolder();
    await unlink(marker);
  }
  return review;
}
