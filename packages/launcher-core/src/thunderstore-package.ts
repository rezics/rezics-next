import { isPortableFilename, isThunderstoreNamespace } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { basename, relative, resolve } from 'node:path';
import { crc32 } from 'node:zlib';
import { parse } from 'semver';
import * as v from 'valibot';
import { fromBufferPromise } from 'yauzl';
import { importInfo } from './extensions/mod-files.ts';
import { readBounded } from './extensions/registry.ts';
import { readZipEntry } from './zip-read.ts';

const MiB = 1024 ** 2;
export const packageBudget = () => ({ bytes: 512 * MiB, expanded: 512 * MiB, entries: 20_000 });
const metadata = /^(?:manifest\.json|icon\.png|readme\.md|changelog\.md|license(?:\.md|\.txt)?)$/iu;
const manifest = v.object({
  name: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_]{1,128}$/u, 'Invalid Thunderstore package name.')),
  version_number: v.string(),
  website_url: v.string(),
  description: v.string(),
  dependencies: v.pipe(v.array(v.string()), v.maxLength(256)),
  installers: v.nullish(v.pipe(v.array(v.unknown()), v.length(0, 'Custom Thunderstore installers are unsupported.'))),
});

export const packageSource = v.strictObject({
  pin: v.string(),
  file: v.string(),
  sha256: v.optional(v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/u))),
  loaderRoot: v.optional(v.string()),
});

export function parsePin(pin: string) {
  // Historical namespaces can contain hyphens. Split off the version and package name from the right.
  const match = /^([A-Za-z0-9_][A-Za-z0-9_-]{0,127})-([A-Za-z0-9_]{1,128})-(\d+\.\d+\.\d+)$/u.exec(pin);
  const [, namespace, name, raw] = match ?? [];
  const version = raw && parse(raw);
  if (!namespace || !name || !isThunderstoreNamespace(namespace) || !version || version.version !== raw) {
    throw new Error('Expected an exact Thunderstore pin (Namespace-Name-major.minor.patch).');
  }
  const { major, minor, patch } = version;
  return { id: namespace + '-' + name, namespace, name, version: version.version, parts: { major, minor, patch } };
}

export function digest(data: Buffer) {
  return { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
}

function safeParts(path: string) {
  const parts = path.split('/');
  if (
    parts.length > 16 ||
    Buffer.byteLength(path) > 240 ||
    parts.some(
      (part) =>
        (part !== '.doorstop_version' && !isPortableFilename(part)) ||
        /^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])$/iu.test(part.split('.')[0]!.trimEnd()),
    )
  )
    throw new Error('A Thunderstore path is unsafe or too long.');
  return parts;
}

// Claim every prefix, including implicit directories. A file can never turn into a directory or alias.
export class ThunderstorePaths {
  private readonly entries = new Map<string, { path: string; owner: string; directory: boolean; explicit: boolean }>();

  add(path: string, owner: string, directory = false) {
    let prefix = '';
    for (const part of safeParts(path)) {
      prefix = prefix ? prefix + '/' + part : part;
      const explicit = prefix === path;
      const folder = !explicit || directory;
      const key = prefix.normalize('NFC').toUpperCase();
      const prior = this.entries.get(key);
      if (prior && (prior.path !== prefix || !prior.directory || !folder || (prior.explicit && explicit))) {
        throw new Error(`Conflicting paths ${prior.path} (${prior.owner}) and ${prefix} (${owner}).`);
      }
      if (!prior || explicit) this.entries.set(key, { path: prefix, owner, directory: folder, explicit });
    }
  }
}

function targetPath(source: string, id: string, loaderRoot?: string) {
  if (loaderRoot !== undefined) {
    if (loaderRoot !== '.' && !source.startsWith(loaderRoot + '/'))
      throw new Error(`${source} is outside the selected loader root.`);
    const target = loaderRoot === '.' ? source : source.slice(loaderRoot.length + 1);
    if (target.toLowerCase() === 'doorstop_config.ini') return 'doorstop_config.ini';
    return target.replace(/^BepInEx\/config\//iu, 'BepInEx/config/');
  }
  const parts = source.split('/');
  const name = parts.pop()!;
  for (const [index, part] of parts.entries()) {
    const folder = part.toLowerCase();
    if (!['plugins', 'patchers', 'core', 'monomod', 'config'].includes(folder)) continue;
    const suffix = [...parts.slice(index + 1), name].join('/');
    return folder === 'config' ? 'BepInEx/config/' + suffix : `BepInEx/${folder}/${id}/${suffix}`;
  }
  const folder = name.toLowerCase().endsWith('.mm.dll') ? 'monomod' : 'plugins';
  return `BepInEx/${folder}/${id}/${name}`;
}

type ArchiveBudget = { expanded: number; entries: number };

export async function readArchiveFile(file: string, limit: number) {
  if (file !== resolve(file) || relative(file, await realpath(file)) || (await importInfo(file))?.links !== 1) {
    throw new Error('Choose an absolute, unlinked Thunderstore archive file.');
  }
  return readBounded(file, limit);
}

export async function readArchive(bytes: Buffer, pin: string, budget: ArchiveBudget, signal?: AbortSignal) {
  const zip = await fromBufferPromise(bytes, { strictFileNames: true, validateEntrySizes: true });
  try {
    if (zip.entryCount > budget.entries) throw new Error('The Thunderstore profile has too many ZIP entries.');
    const paths = new ThunderstorePaths();
    const files = new Map<string, Buffer>();
    const central = Number(zip.readEntryCursor);
    let compressed = 0;
    for await (const entry of zip.eachEntry()) {
      signal?.throwIfAborted();
      const directory = entry.fileName.endsWith('/');
      const path = directory ? entry.fileName.slice(0, -1) : entry.fileName;
      paths.add(path, pin, directory);
      const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
      budget.expanded -= entry.uncompressedSize;
      compressed += entry.compressedSize;
      if (
        --budget.entries < 0 ||
        budget.expanded < 0 ||
        compressed > bytes.length ||
        (mode && mode !== (directory ? 0x4000 : 0x8000)) ||
        entry.externalFileAttributes & (directory ? 0x400 : 0x410) ||
        entry.generalPurposeBitFlag & 0x41 ||
        ![0, 8].includes(entry.compressionMethod) ||
        !entry.fileNameRaw.equals(Buffer.from(entry.fileName)) ||
        (directory && entry.uncompressedSize)
      )
        throw new Error('Choose a bounded ZIP without links, special files or encrypted entries.');
      const local = await zip.readLocalFileHeaderPromise(entry);
      if (
        !local.fileName.equals(entry.fileNameRaw) ||
        local.fileDataStart + entry.compressedSize > central ||
        local.compressionMethod !== entry.compressionMethod ||
        local.generalPurposeBitFlag !== entry.generalPurposeBitFlag
      )
        throw new Error('Inconsistent Thunderstore ZIP headers.');
      const data = await readZipEntry(zip, entry, path === 'manifest.json' ? 256 * 1024 : 128 * MiB, signal);
      if (crc32(data) !== entry.crc32) throw new Error(`Checksum failure in ${pin} (${path}).`);
      if (!directory) files.set(path, data);
    }
    return files;
  } finally {
    zip.close();
  }
}

function packageManifest(entries: Map<string, Buffer>, label: string) {
  const data = entries.get('manifest.json');
  if (!data || !entries.has('README.md') || !entries.has('icon.png')) {
    throw new Error(`${label} needs manifest.json, README.md and icon.png at the ZIP root.`);
  }
  const info = v.parse(manifest, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)));
  parsePin('Author-' + info.name + '-' + info.version_number);
  for (const dependency of info.dependencies) parsePin(dependency);
  return info;
}

// Namespace is not part of manifest.json. Never silently assign a publisher to a renamed download.
export async function inspectPackage(file: string, budget: ReturnType<typeof packageBudget>, signal?: AbortSignal) {
  const filename = basename(file);
  const bytes = await readArchiveFile(file, Math.min(256 * MiB, budget.bytes));
  budget.bytes -= bytes.length;
  const entries = await readArchive(bytes, filename, budget, signal);
  const { name, version_number: version, dependencies } = packageManifest(entries, filename);
  const stem = filename.replace(/\.zip$/iu, '');
  const suffix = '-' + name + '-' + version;
  const candidate = stem.endsWith(suffix) ? stem.slice(0, -suffix.length) : '';
  const namespace = isThunderstoreNamespace(candidate) ? candidate : '';
  const loaderRoots = new Set<string>();
  for (const path of entries.keys()) {
    const match = /^(?:(.+)\/)?BepInEx\/core\/[^/]+\.dll$/iu.exec(path);
    if (match) loaderRoots.add(match[1] ?? '.');
  }
  return { filename, name, version, dependencies, namespace, loaderRoots: [...loaderRoots], ...digest(bytes) };
}

export async function readThunderstorePackage(
  { pin, file, sha256, loaderRoot }: v.InferOutput<typeof packageSource>,
  budget: ArchiveBudget & { bytes: number },
  signal?: AbortSignal,
) {
  const { id, name, version } = parsePin(pin);
  if (loaderRoot !== undefined && loaderRoot !== '.') safeParts(loaderRoot);
  const bytes = await readArchiveFile(file, Math.min(256 * MiB, budget.bytes));
  budget.bytes -= bytes.length;
  const archive = digest(bytes);
  if (sha256 && sha256 !== archive.sha256) throw new Error(`SHA-256 mismatch for ${pin}.`);
  const entries = await readArchive(bytes, pin, budget, signal);
  const info = packageManifest(entries, pin);
  if (name !== info.name || version !== info.version_number) throw new Error(`Manifest identity differs from ${pin}.`);
  const files = [];
  for (const [source, data] of entries) {
    if (metadata.test(source)) continue;
    const path = targetPath(source, id, loaderRoot);
    const seed = path.startsWith('BepInEx/config/') || path === 'doorstop_config.ini';
    files.push({ source, path, seed, data });
  }
  if (!files.length && !info.dependencies.length) throw new Error(`${pin} has no payload or dependencies.`);
  if (loaderRoot && !files.some(({ path }) => /^BepInEx\/core\/.+\.dll$/iu.test(path))) {
    throw new Error(`Choose the loader root containing BepInEx/core for ${pin}.`);
  }
  return {
    record: { pin, file, ...archive, pinned: !!sha256, loaderRoot, dependencies: info.dependencies },
    files,
  };
}
