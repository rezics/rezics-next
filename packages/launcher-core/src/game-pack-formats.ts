import { isPortableFilename, isProviderPath } from '@rezics/launcher-contract';
import { crc32 } from 'node:zlib';
import { satisfies } from 'semver';
import * as v from 'valibot';
import { fromBufferPromise } from 'yauzl';
import { filenameKey } from './extensions/mod-files.ts';
import { readZipEntry } from './zip-read.ts';

export const gamePackFolders = { factorio: 'mods', mindustry: 'mods', terraria: 'ResourcePacks' } as const;
export type PackGame = keyof typeof gamePackFolders;
export const packLimit = 128 * 1024 ** 2;

const label = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(140), v.regex(/^[^\p{Cc}\p{Cf}]+$/u));
const id = v.pipe(v.string(), v.regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/u));
const component = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(65535));
const factorio = v.object({
  name: id,
  version: v.pipe(v.string(), v.regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/u)),
  title: label,
  author: label,
  factorio_version: v.string(),
  dependencies: v.optional(v.pipe(v.array(v.string()), v.maxLength(1))),
});
const mindustry = v.object({
  name: id,
  version: label,
  minGameVersion: v.union([v.string(), v.pipe(v.number(), v.integer())]),
  java: v.optional(v.literal(false)),
  main: v.optional(v.never()),
  dependencies: v.optional(v.pipe(v.array(v.string()), v.length(0))),
});
const terraria = v.object({
  Name: label,
  Author: label,
  Description: v.string(),
  Version: v.object({ major: component, minor: component }),
});

function build(version: string) {
  if (!/^\d{3,5}(?:\.\d{1,4})?$/u.test(version)) throw new Error('Enter the Mindustry build number.');
  const [major, minor = 0] = version.split('.').map(Number);
  return major * 10000 + minor;
}

function describe(game: PackGame, version: string, metadata: unknown, source: string) {
  if (game === 'factorio') {
    const info = v.parse(factorio, metadata);
    const dependency = info.dependencies?.[0] ?? 'base';
    const match = /^base(?:\s*(<=|>=|=|<|>)\s*(\d+\.\d+\.\d+))?$/u.exec(dependency);
    if (
      !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/u.test(version) ||
      version.split('.').slice(0, 2).join('.') !== info.factorio_version ||
      info.version.split('.').some((part) => Number(part) > 65535) ||
      !match ||
      (match[1] && !satisfies(version, match[1] + match[2]))
    )
      throw new Error('Choose a Factorio locale mod compatible with this base game version.');
    return { title: info.title, version: info.version, name: info.name + '_' + info.version + '.zip' };
  }
  if (game === 'mindustry') {
    const info = v.parse(mindustry, metadata);
    const minimum = build(String(info.minGameVersion));
    if (minimum < build('137') || minimum > build(version)) {
      throw new Error('Choose a Mindustry data mod with a supported minimum build.');
    }
    return { title: info.name, version: info.version, name: info.name.toLowerCase() + '.zip' };
  }
  const info = v.parse(terraria, metadata);
  if (!/^1\.4\.\d{1,4}(?:\.\d{1,4})?$/u.test(version) || Number(version.split('.')[2]) < 2) {
    throw new Error('Choose a desktop Terraria 1.4 installation from 1.4.2 onward.');
  }
  return { title: info.Name, version: info.Version.major + '.' + info.Version.minor, name: source };
}

const rules = {
  factorio: {
    manifest: /^[^/]+\/info\.json$/u,
    payload: /^locale\/[a-zA-Z-]+\/[^/]+\.cfg$/u,
    optional: /^(?:thumbnail\.png|changelog\.txt)$/u,
  },
  mindustry: {
    manifest: /^(?:[^/]+\/)?mod\.h?json$/u,
    payload:
      /^(?:content\/.+\.h?json|sprites(?:-override)?\/.+\.png|bundles\/bundle[^/]*\.properties|(?:sounds|music)\/.+\.(?:mp3|ogg))$/u,
    optional: /^icon\.png$/u,
  },
  terraria: {
    manifest: /^pack\.json$/u,
    payload: /^Content\/(?:Images\/.+\.png|Music\/Music_\d+\.(?:mp3|wav|ogg)|Localization\/[^/]+\.(?:json|csv))$/u,
    optional: /^icon\.png$/u,
  },
};

export function packFilename(name: string) {
  return isPortableFilename(name) && name.endsWith('.zip') && Buffer.byteLength(name) <= 140;
}

// Inspect the exact pinned buffer. No path from a ZIP is extracted or passed to the filesystem.
export async function inspectGamePack(bytes: Buffer, game: PackGame, version: string, source: string) {
  const rule = rules[game];
  const zip = await fromBufferPromise(bytes, { strictFileNames: true, validateEntrySizes: true });
  try {
    if (zip.entryCount < 2 || zip.entryCount > 2048) throw new Error('Choose a ZIP with 2 to 2048 entries.');
    const central = Number(zip.readEntryCursor);
    const seen = new Set<string>();
    const files: string[] = [];
    let expanded = 0;
    let compressed = 0;
    let manifest = '';
    let metadata: unknown;
    for await (const entry of zip.eachEntry()) {
      const directory = entry.fileName.endsWith('/');
      const path = directory ? entry.fileName.slice(0, -1) : entry.fileName;
      const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
      expanded += entry.uncompressedSize;
      compressed += entry.compressedSize;
      if (
        !isProviderPath(path) ||
        seen.has(filenameKey(path)) ||
        (mode && mode !== (directory ? 0x4000 : 0x8000)) ||
        entry.externalFileAttributes & (directory ? 0x400 : 0x410) ||
        entry.generalPurposeBitFlag & 0x41 ||
        ![0, 8].includes(entry.compressionMethod) ||
        !entry.fileNameRaw.equals(Buffer.from(entry.fileName)) ||
        (directory ? entry.uncompressedSize !== 0 : !entry.uncompressedSize) ||
        compressed > bytes.length ||
        expanded > 512 * 1024 ** 2
      )
        throw new Error('Choose a bounded data ZIP without duplicate paths, links or encrypted entries.');
      seen.add(filenameKey(path));
      const local = await zip.readLocalFileHeaderPromise(entry);
      if (
        !local.fileName.equals(entry.fileNameRaw) ||
        local.fileDataStart + entry.compressedSize > central ||
        local.compressionMethod !== entry.compressionMethod ||
        local.generalPurposeBitFlag !== entry.generalPurposeBitFlag
      )
        throw new Error('Inconsistent ZIP headers.');
      const descriptor = rule.manifest.test(path);
      const data = await readZipEntry(zip, entry, descriptor ? 128 * 1024 : 32 * 1024 ** 2);
      if (crc32(data) !== entry.crc32) throw new Error('A ZIP entry failed its checksum.');
      if (directory) continue;
      if (descriptor) {
        if (manifest) throw new Error('Choose one mod per ZIP.');
        manifest = path;
        metadata = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
      } else files.push(path);
    }
    if (!manifest || seen.size !== zip.entryCount) throw new Error('Missing game manifest or incomplete ZIP.');
    const prefix = manifest.slice(0, manifest.lastIndexOf('/') + 1);
    let payload = 0;
    for (const path of files) {
      const relative = path.slice(prefix.length);
      if (path.startsWith(prefix) && rule.payload.test(relative)) payload++;
      else if (
        !path.startsWith(prefix) ||
        !(rule.optional.test(relative) || /^(?:README|LICENSE)(?:\.md|\.txt)?$/iu.test(relative))
      ) {
        throw new Error('Unsupported game pack file: ' + path);
      }
    }
    if (!payload) throw new Error('The pack needs at least one supported game asset.');
    const pack = describe(game, version, metadata, source);
    if (!packFilename(pack.name)) throw new Error('Choose a portable .zip file name up to 140 bytes.');
    return { ...pack, manifest, payload, expanded };
  } finally {
    zip.close();
  }
}
