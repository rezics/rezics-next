import {
  isPortableFilename,
  loaderDestination,
  loaderRoots,
  type ExtensionLoader,
  type ModFile,
} from '@rezics/launcher-contract';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { link, open, unlink, type FileHandle } from 'node:fs/promises';
import { basename, isAbsolute, join } from 'node:path';
import type { Readable } from 'node:stream';
import { crc32 } from 'node:zlib';
import { fileInfo } from '../storage.ts';
import { withZipFile } from '../zip-read.ts';
import {
  beginImport,
  commitImport,
  filenameKey,
  finishImport,
  identityOf,
  importInfo,
  importLimit as limit,
  maxEntries,
  maxMods,
  modDirectory,
  readImport,
  recoveryError,
  stagePath,
  stale,
  destination,
  verifyImportReceipt,
  type ImportStage,
} from './mod-files.ts';
import type { LoaderAccess } from './mods.ts';

type ImportFile = { name: string; bytes: number; sha256: string };

async function sourceSize(path: string) {
  const info = await fileInfo(path);
  if (!info?.isFile() || info.size > limit) throw new Error('Choose a regular mod file or ZIP up to 1 GiB.');
  return info.size;
}

async function verify(stream: Readable, size: number, output?: FileHandle, expectedCRC?: number) {
  const hash = createHash('sha256');
  let bytes = 0;
  let checksum = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;
    if (bytes > size) throw new Error('A mod exceeds its declared size.');
    hash.update(chunk);
    if (expectedCRC !== undefined) checksum = crc32(chunk, checksum);
    if (output) await output.writeFile(chunk);
  }
  if (bytes !== size || (expectedCRC !== undefined && checksum !== expectedCRC)) {
    throw new Error('A mod failed the size or ZIP checksum check. Choose a fresh copy.');
  }
  return hash.digest('hex');
}

export async function digest(file: string) {
  const size = await sourceSize(file);
  return verify(createReadStream(file), size);
}

type StageFile = (name: string) => Promise<FileHandle>;

// Preview and publication use the same parser. No archive path is ever used for staging.
export async function inspectImport(file: string, loader: ExtensionLoader, files: ModFile[], stage?: StageFile) {
  if (typeof file !== 'string' || !isAbsolute(file)) throw new Error('Select an absolute mod file.');
  const name = basename(file);
  const archive = !loaderDestination(loader, name) && name.toLowerCase().endsWith('.zip');
  const names = new Set(files.map((mod) => filenameKey(mod.name)));
  const imports: ImportFile[] = [];
  const allowed = loaderRoots(loader)
    .flatMap((root) => root.extensions)
    .join(', ');
  function reserve(name: string) {
    if (!isPortableFilename(name) || !loaderDestination(loader, name)) {
      throw new Error('Choose a supported mod (' + allowed + ') or a flat ZIP containing only those files.');
    }
    const key = filenameKey(name);
    if (names.has(key)) throw new Error(name + ' already exists or is duplicated. Choose a new file name.');
    names.add(key);
    if (names.size > maxMods) throw new Error('This mod folder exceeds 1024 files.');
  }
  async function read(name: string, bytes: number, stream: () => Promise<Readable>, checksum?: number) {
    const output = await stage?.(name);
    try {
      const sha256 = await verify(await stream(), bytes, output, checksum);
      await output?.sync();
      imports.push({ name, bytes, sha256 });
    } finally {
      await output?.close();
    }
  }

  if (!archive) {
    reserve(name);
    await read(name, await sourceSize(file), async () => createReadStream(file));
  } else {
    if (!isPortableFilename(name)) throw new Error('Choose a ZIP with a portable file name.');
    await sourceSize(file);
    await withZipFile(file, async (zip) => {
      if (zip.entryCount < 1 || zip.entryCount > maxEntries || zip.fileSize > limit) {
        throw new Error('Choose a ZIP with 1 to 256 mod files up to 1 GiB.');
      }
      let bytes = 0;
      let compressed = 0;
      for await (const entry of zip.eachEntry()) {
        const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
        if ((mode && mode !== 0x8000) || entry.externalFileAttributes & 0x410 || entry.fileName.includes('/')) {
          throw new Error('Choose a flat ZIP of regular mods without folders, links or special files.');
        }
        if (entry.isEncrypted() || ![0, 8].includes(entry.compressionMethod)) {
          throw new Error('Choose an unencrypted ZIP using stored or deflated files.');
        }
        reserve(entry.fileName);
        bytes += entry.uncompressedSize;
        compressed += entry.compressedSize;
        if (bytes > limit || compressed > limit) throw new Error('The mod ZIP exceeds the 1 GiB limit.');
        await read(entry.fileName, entry.uncompressedSize, () => zip.openReadStreamPromise(entry), entry.crc32);
      }
      if (imports.length !== zip.entryCount) throw new Error('The mod ZIP is incomplete.');
    });
  }
  const folders = new Set(imports.map((entry) => loaderDestination(loader, entry.name)!.directory));
  const change = archive
    ? 'Extract ' +
      imports.length +
      (imports.length === 1 ? ' mod' : ' mods') +
      ' from ' +
      name +
      ' to ' +
      [...folders].join(', ')
    : 'Copy ' + name + ' to ' + loaderDestination(loader, name)!.directory;
  return { change, imports };
}

export async function sameFile(path: string, expected: { dev: number; ino: number }) {
  const info = await fileInfo(path);
  return info?.isFile() && info.ino === expected.ino && info.dev === expected.dev;
}

type ImportReceipt = NonNullable<Awaited<ReturnType<typeof readImport>>>;

async function inspectPair(directory: string, entry: ImportStage, committed: boolean, published?: Set<string>) {
  const temp = stagePath(directory, entry.token);
  const file = join(directory, entry.name);
  const stage = await importInfo(temp);
  // A live publisher knows which links it created. After a restart there is no such assumption.
  const target = !published || published.has(entry.name) ? await importInfo(file) : undefined;
  if ((committed && !target) || (!committed && target && !stage)) throw new Error(stale);
  const links = stage && target ? 2 : 1;
  for (const info of [stage, target]) {
    if (info && (info.identity !== entry.identity || info.bytes !== entry.bytes || info.links !== links)) {
      throw new Error(stale);
    }
  }
  if ((stage || target) && (await digest(stage ? temp : file)) !== entry.sha256) throw new Error(stale);
  return { temp, file, stage, target };
}

export async function removeVerified(
  path: string,
  expected: NonNullable<Awaited<ReturnType<typeof importInfo>>>,
  links: number,
) {
  const current = await importInfo(path);
  if (
    current?.identity !== expected.identity ||
    current.modified !== expected.modified ||
    current.links !== links ||
    current.bytes !== expected.bytes
  )
    throw new Error(stale);
  await unlink(path);
}

async function reconcile(access: LoaderAccess, directory: string, receipt: ImportReceipt, published?: Set<string>) {
  let name = '';
  try {
    // Preflight the entire interrupted batch before deleting anything. A missing pair means
    // rollback already removed it. A committed pair may already have lost its temporary link.
    if (!published) {
      for (const entry of receipt.entries) {
        name = entry.name;
        await inspectPair(await destination(access, name), entry, receipt.committed);
      }
      name = '';
      await access.verifyTarget?.();
      await verifyImportReceipt(access, directory, receipt);
    }
    for (const entry of receipt.entries) {
      name = entry.name;
      const folder = await destination(access, name);
      const { stage, target, temp, file } = await inspectPair(folder, entry, receipt.committed, published);
      await destination(access, name);
      if (!receipt.committed && target) await removeVerified(file, target, 2);
      if (stage) await removeVerified(temp, stage, receipt.committed ? 2 : 1);
    }
    name = '';
    await finishImport(access, directory, receipt);
  } catch {
    throw new Error(
      recoveryError +
        (name
          ? ' Check ' + name + ' for changes or unexpected links before rescanning.'
          : ' Check access to the receipt.'),
    );
  }
}

export async function recoverImport(access: LoaderAccess, directory: string) {
  const receipt = await readImport(access, directory);
  if (!receipt) return;
  await reconcile(access, directory, receipt);
  return { kind: 'import' as const, completed: receipt.committed, count: receipt.entries.length };
}

export async function prepareImport(
  access: LoaderAccess,
  file: string,
  files: ModFile[],
  expected: ImportFile[],
  checkSnapshot: () => Promise<void>,
) {
  const directory = await modDirectory(access);
  const staged: ImportStage[] = [];
  let written: ImportFile[] = [];
  try {
    const { imports } = await inspectImport(file, access.loader, files, async (name) => {
      const mod = expected[staged.length];
      if (!mod || name !== mod.name) throw new Error(stale);
      const folder = await destination(access, name, true);
      const token = randomUUID();
      const handle = await open(stagePath(folder, token), 'wx', 0o600);
      try {
        const identity = identityOf(await handle.stat({ bigint: true }));
        staged.push({ ...mod, token, identity });
        return handle;
      } catch (error) {
        await handle.close();
        throw error;
      }
    });
    written = imports;
    if (JSON.stringify(imports) !== JSON.stringify(expected)) throw new Error(stale);
    for (const entry of staged) {
      const path = stagePath(await destination(access, entry.name), entry.token);
      const info = await importInfo(path);
      if (info?.identity !== entry.identity || info.links !== 1 || (await digest(path)) !== entry.sha256) {
        throw new Error(stale);
      }
    }
    await checkSnapshot();
    const receipt = await beginImport(access, directory, staged);
    return { directory, receipt };
  } catch (error) {
    let ambiguous = '';
    for (const [index, entry] of staged.entries()) {
      const path = stagePath(await destination(access, entry.name), entry.token);
      const info = await importInfo(path);
      if (!info) continue;
      const content = written[index] ?? entry;
      if (
        info.identity === entry.identity &&
        info.links === 1 &&
        info.bytes === content.bytes &&
        (await digest(path)) === content.sha256
      ) {
        await removeVerified(path, info, 1);
      } else ambiguous = basename(path);
    }
    if (ambiguous) throw new Error('Import staging stopped. Preserve the changed file ' + ambiguous + ' and rescan.');
    throw error;
  }
}

export async function publishImport(
  access: LoaderAccess,
  file: string,
  files: ModFile[],
  expected: ImportFile[],
  checkSnapshot: () => Promise<void>,
) {
  const { directory, receipt } = await prepareImport(access, file, files, expected, checkSnapshot);
  const published = new Set<string>();
  try {
    for (const entry of receipt.entries) {
      const folder = await destination(access, entry.name);
      const source = stagePath(folder, entry.token);
      const target = join(folder, entry.name);
      if (
        (await importInfo(source))?.identity !== entry.identity ||
        (access.loader.strategy === 'rename' && (await fileInfo(target + '.disabled')))
      )
        throw new Error(stale);
      try {
        await link(source, target);
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
          throw new Error(entry.name + ' appeared during import. Rescan the folder and choose a new file name.');
        }
        throw error;
      }
      published.add(entry.name);
    }
    await commitImport(access, directory, receipt);
    receipt.committed = true;
  } finally {
    await reconcile(access, directory, receipt, published);
  }
}
