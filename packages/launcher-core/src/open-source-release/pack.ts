import { artifactSources } from '@rezics/distribution/artifacts';
import type { OpenSourceArtifact } from '@rezics/launcher-contract';
import { createHash, type Hash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir, realpath, rm, type FileHandle } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { ZipFile } from 'yazl';
import { withZipFile } from '../zip-read.ts';
import { assertGameEntry, blockBytes, gameEntryName, gamePathParts, orderedGamePath } from './game-files.ts';

type Member = { root: string; path: string; size: number; mode: number };

// Merge one directory level before descending. No input wins a conflict by appearing first.
async function* gameTree(roots: readonly string[], directory = ''): AsyncGenerator<Member> {
  const children = new Map<string, { name: string; folder: boolean; roots: string[] }>();
  for (const root of roots) {
    for (const entry of await readdir(join(root, directory), { withFileTypes: true })) {
      if (!entry.isFile() && !entry.isDirectory())
        throw new Error('Game packages accept only directories and regular files.');
      const { name } = entry;
      const key = name.toLowerCase();
      const child = children.get(key);
      if (!child) children.set(key, { name, folder: entry.isDirectory(), roots: [root] });
      else if (child.folder && entry.isDirectory() && child.name === name) child.roots.push(root);
      else {
        const path = directory ? directory + '/' + name : name;
        throw new Error('Conflicting game paths at ' + path + '. Only identically named folders can be shared.');
      }
    }
  }
  for (const key of [...children.keys()].sort()) {
    const child = children.get(key)!;
    const path = directory ? directory + '/' + child.name : child.name;
    gamePathParts(path);
    if (child.folder) {
      yield* gameTree(child.roots, path);
      continue;
    }
    const root = child.roots[0]!;
    const stat = await lstat(join(root, path));
    if (!stat.isFile() || !Number.isSafeInteger(stat.size)) throw new Error('Choose a regular game file.');
    yield { root, path, size: stat.size, mode: stat.mode };
  }
}

async function archiveGame(roots: readonly string[], output: FileHandle, platform: OpenSourceArtifact['platform']) {
  const zip = new ZipFile();
  const stream = output.createWriteStream();
  zip.on('error', (error) => stream.destroy(error));
  const copying = pipeline(zip.outputStream, stream);
  // Enumeration can fail while the first member is already streaming.
  void copying.catch(() => {});
  try {
    let found = false;
    const unused = new Set(roots.slice(1));
    for await (const { root, path, size, mode } of gameTree(roots)) {
      if (stream.destroyed) {
        await copying;
        throw new Error('The output was closed early.');
      }
      const entry = path === gameEntryName(platform);
      if (entry && root !== roots[0]) throw new Error('The play entry must come from the base game.');
      if (entry && size) found = true;
      unused.delete(root);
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
    if (unused.size) throw new Error('No game files in ' + unused.values().next().value + '.');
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

function contains(root: string, path: string) {
  const child = relative(root, path);
  return !isAbsolute(child) && child !== '..' && !child.startsWith('..' + sep);
}

export async function packGame(
  directory: string,
  destination: string,
  platform: OpenSourceArtifact['platform'],
  arch: OpenSourceArtifact['arch'],
  url: string,
  indexUrl: string,
  additions: readonly string[] = [],
): Promise<OpenSourceArtifact> {
  const archive = join(await realpath(dirname(resolve(destination))), basename(destination));
  const roots: string[] = [];
  for (const input of [directory, ...additions]) {
    const root = await realpath(input);
    if (!(await lstat(root)).isDirectory()) throw new Error('Choose a game directory.');
    if (contains(root, archive)) throw new Error('Choose a ZIP output outside the game directories.');
    if (roots.some((other) => contains(other, root) || contains(root, other)))
      throw new Error('Choose separate game directories without duplicate or nested roots.');
    roots.push(root);
  }
  const indexPath = archive + '.index';
  const zip = await open(archive, 'wx', 0o600);
  let index: FileHandle | undefined;
  let finished = false;
  try {
    index = await open(indexPath, 'wx', 0o600);
    await archiveGame(roots, zip, platform);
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
    rest.length % 2 ||
    rest.some((value, i) =>
      i % 2 === 0 ? value !== '--language' && value !== '--content' : !value || value.startsWith('--'),
    )
  ) {
    console.error(
      'bun run game:pack DIRECTORY OUTPUT.zip linux|win32 x64|arm64 ZIP_URL INDEX_URL [--language DIR] [--content DIR]',
    );
    process.exitCode = 2;
  } else {
    const additions = rest.filter((_, i) => i % 2 === 1);
    console.log(JSON.stringify(await packGame(root, file, platform, arch, url, index, additions), null, 2));
  }
}
