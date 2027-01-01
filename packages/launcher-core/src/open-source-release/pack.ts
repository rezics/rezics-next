import { artifactSources } from '@rezics/distribution/artifacts';
import type { OpenSourceArtifact } from '@rezics/launcher-contract';
import { createHash, type Hash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir, realpath, rm, type FileHandle } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { ZipFile } from 'yazl';
import { withZipFile } from '../zip-read.ts';
import { assertGameEntry, blockBytes, gameEntryName, gamePathParts, orderedGamePath } from './game-files.ts';

async function* gameTree(root: string, directory = ''): AsyncGenerator<{ path: string; size: number; mode: number }> {
  const entries = await readdir(join(root, directory));
  entries.sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0));
  let previous: string | undefined;
  for (const name of entries) {
    if (previous === name.toLowerCase()) throw new Error('Game file names differ only in letter case.');
    previous = name.toLowerCase();
    const path = directory ? directory + '/' + name : name;
    gamePathParts(path);
    const stat = await lstat(join(root, path));
    if (stat.isDirectory()) yield* gameTree(root, path);
    else if (stat.isFile() && Number.isSafeInteger(stat.size)) yield { path, size: stat.size, mode: stat.mode };
    else throw new Error('Game packages accept only directories and regular files.');
  }
}

async function archiveGame(root: string, output: FileHandle, platform: OpenSourceArtifact['platform']) {
  const zip = new ZipFile();
  const stream = output.createWriteStream();
  zip.on('error', (error) => stream.destroy(error));
  const copying = pipeline(zip.outputStream, stream);
  // Enumeration can fail while the first member is already streaming.
  void copying.catch(() => {});
  try {
    let found = false;
    for await (const { path, size, mode } of gameTree(root)) {
      if (stream.destroyed) {
        await copying;
        throw new Error('The output was closed early.');
      }
      const entry = path === gameEntryName(platform);
      if (entry && size) found = true;
      zip.addReadStreamLazy(
        path,
        {
          size,
          compress: false,
          mtime: new Date(2000, 0, 1),
          forceDosTimestamp: true,
          mode: entry || mode & 0o111 ? 0o100755 : 0o100644,
        },
        (read) => {
          void open(join(root, path), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
            .then((handle) => {
              const input = handle.createReadStream();
              input.on('error', (error) => stream.destroy(error));
              read(null, input);
            })
            .catch((error) => stream.destroy(error));
        },
      );
    }
    if (!found) throw new Error('Place a nonempty ' + gameEntryName(platform) + ' at the root of the game.');
    zip.end({ forceZip64Format: true });
    await copying;
  } finally {
    stream.destroy();
    await copying.catch(() => {});
  }
}

// Hash once in physical order. A resized file changes later offsets, but the next member still starts
// a new run of blocks. The last run covers the central directory and ZIP64 trailer.
async function indexArchive(archive: string, index: FileHandle) {
  const file = await open(archive, 'r');
  const whole = createHash('sha256');
  const listing = createHash('sha256');
  const block = Buffer.allocUnsafe(blockBytes);
  let written = 0;
  let offset = 0;
  async function record(name: string | null, size: number, sha256: string) {
    const bytes = Buffer.from(JSON.stringify([name, size, sha256]) + '\n');
    await index.writeFile(bytes);
    listing.update(bytes);
    written += bytes.length;
  }
  async function append(end: number, member?: Hash) {
    if (end < offset || !Number.isSafeInteger(end)) throw new Error('The ZIP member offsets changed.');
    while (offset < end) {
      const size = Math.min(block.length, end - offset);
      let got = 0;
      while (got < size) {
        const { bytesRead } = await file.read(block, got, size - got, offset + got);
        if (!bytesRead) throw new Error('The ZIP file ended before its index.');
        got += bytesRead;
      }
      const data = block.subarray(0, size);
      whole.update(data);
      member?.update(data);
      await record(null, size, createHash('sha256').update(data).digest('hex'));
      offset += size;
    }
  }
  try {
    await withZipFile(archive, async (zip) => {
      let previous: string | undefined;
      for await (const entry of zip.eachEntry()) {
        const path = entry.fileName;
        orderedGamePath(previous, path);
        previous = path;
        const size = entry.uncompressedSize;
        assertGameEntry(entry, path, size);
        const { fileDataStart } = await zip.readLocalFileHeaderPromise(entry, { minimal: true });
        await append(fileDataStart);
        const member = createHash('sha256');
        await append(fileDataStart + size, member);
        await record(path, size, member.digest('hex'));
      }
      await append(zip.fileSize);
    });
    await index.sync();
    return { size: offset, sha256: whole.digest('hex'), payload: { size: written, sha256: listing.digest('hex') } };
  } finally {
    await file.close();
  }
}

export async function packGame(
  directory: string,
  destination: string,
  platform: OpenSourceArtifact['platform'],
  arch: OpenSourceArtifact['arch'],
  url: string,
  indexUrl: string,
): Promise<OpenSourceArtifact> {
  const root = await realpath(directory);
  const archive = join(await realpath(dirname(resolve(destination))), basename(destination));
  const first = relative(root, archive).split(sep)[0];
  if (first !== '..' && !first?.endsWith(':')) throw new Error('Choose a ZIP output outside the game directory.');
  const indexPath = archive + '.index';
  const zip = await open(archive, 'wx', 0o600);
  let index: FileHandle | undefined;
  let finished = false;
  try {
    index = await open(indexPath, 'wx', 0o600);
    await archiveGame(root, zip, platform);
    const { payload, ...bytes } = await indexArchive(archive, index);
    const artifact = { platform, arch, url, ...bytes, payload: { ...payload, url: indexUrl } };
    artifactSources(artifact);
    artifactSources(artifact.payload);
    if (url === indexUrl) throw new Error('Use independent URLs for the ZIP and its index.');
    finished = true;
    return artifact;
  } finally {
    await zip.close();
    await index?.close();
    if (!finished) {
      await rm(archive, { force: true });
      if (index) await rm(indexPath, { force: true });
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [root, file, platform, arch, url, index, ...rest] = process.argv.slice(2);
  if (
    !root ||
    !file ||
    (platform !== 'linux' && platform !== 'win32') ||
    (arch !== 'x64' && arch !== 'arm64') ||
    !url ||
    !index ||
    rest.length
  ) {
    console.error('bun run game:pack DIRECTORY OUTPUT.zip linux|win32 x64|arm64 ZIP_URL INDEX_URL');
    process.exitCode = 2;
  } else {
    console.log(JSON.stringify(await packGame(root, file, platform, arch, url, index), null, 2));
  }
}
