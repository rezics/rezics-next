import { fstat, type Stats } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { crc32 } from 'node:zlib';
import { readZipEntry, withZipFile } from './zip-read.ts';
import { fileInfo } from './storage.ts';
import {
  engineLiteral,
  hasMetadataFile,
  metadataByteLimit,
  metadataDirectory,
  metadataText,
  readMetadataBytes,
  type LocalVisualNovelInspection,
} from './visual-novel-metadata.ts';

function hasLocalEntry(text: string | undefined) {
  if (!text) return false;
  try {
    const manifest: unknown = JSON.parse(text);
    if (!manifest || typeof manifest !== 'object' || !('main' in manifest) || !('name' in manifest)) return false;
    return (
      typeof manifest.name === 'string' &&
      /^[a-z0-9._-]{1,120}$/iu.test(manifest.name) &&
      typeof manifest.main === 'string' &&
      ['index.html', './index.html', 'app://./index.html'].includes(manifest.main)
    );
  } catch {
    return false;
  }
}

function readConfig(text: string) {
  const fields = new Map<string, string | undefined>();
  for (const line of text.split(/\r?\n/u)) {
    const match = /^;\s*(global\.config_version|projectID|System\.title|game_version|configSave)\s*=(.*)$/u.exec(
      line.split('//', 1)[0]!.trim(),
    );
    if (!match) continue;
    const key = match[1]!;
    const raw = match[2]!.trim().replace(/;$/u, '').trim();
    // Tyrano reads semicolon-prefixed declarations. Keep only literal fields, never evaluate TJS.
    const quoted = /^"([^"\\;=]*)"$/u.exec(raw)?.[1];
    const value = quoted ?? (key !== 'System.title' && /^[\w.-]+$/u.test(raw) ? raw : undefined);
    fields.set(key, fields.has(key) ? undefined : engineLiteral(value));
  }
  const project = fields.get('projectID');
  const config = fields.get('global.config_version');
  if (!project || !config || !/^\d+(?:\.\d+)*$/u.test(config)) return;
  const title = fields.get('System.title');
  const version = fields.get('game_version');
  const storage = fields.get('configSave');
  return {
    engine: 'tyrano' as const,
    ...(title && title !== 'ティラノスクリプト' && title !== 'TyranoScript' && { title }),
    ...(version && version !== '0.0' && /^\d+(?:\.\d+){0,3}$/u.test(version) && { version }),
    ...(storage === 'file' && { saveHint: 'tyrano-file' as const }),
    ...((storage === 'webstorage' || storage === 'webstorage_compress') && { saveHint: 'tyrano-browser' as const }),
  };
}

const descriptorInfo = promisify(fstat);
const index = 'index.html';
const kag = 'tyrano/plugins/kag/kag.js';
const manifest = 'package.json';
const configFile = 'data/system/Config.tjs';
const required = new Set([index, kag, manifest, configFile]);

async function packedConfig(path: string, source: Stats) {
  if (source.nlink !== 1 || source.size > 4 * 1024 ** 3) return;
  try {
    return await withZipFile(path, async (zip, descriptor) => {
      const opened = await descriptorInfo(descriptor);
      const central = Number(zip.readEntryCursor);
      if (
        !opened.isFile() ||
        opened.nlink !== 1 ||
        opened.dev !== source.dev ||
        opened.ino !== source.ino ||
        zip.fileSize !== source.size ||
        !Number.isSafeInteger(central) ||
        central <= 0 ||
        zip.fileSize - central > 8 * 1024 ** 2 ||
        zip.entryCount > 16_384
      )
        return;
      const seen = new Set<string>();
      let config: string | undefined;
      for await (const entry of zip.eachEntry()) {
        const name = entry.fileName;
        if (!required.has(name)) continue;
        const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
        if (
          seen.has(name) ||
          (mode && mode !== 0x8000) ||
          entry.externalFileAttributes & 0x410 ||
          entry.generalPurposeBitFlag & 0x41 ||
          ![0, 8].includes(entry.compressionMethod) ||
          !entry.fileNameRaw.equals(Buffer.from(name)) ||
          !entry.uncompressedSize
        )
          return;
        seen.add(name);
        const local = await zip.readLocalFileHeaderPromise(entry);
        if (
          !local.fileName.equals(entry.fileNameRaw) ||
          local.fileDataStart + entry.compressedSize > central ||
          local.compressionMethod !== entry.compressionMethod ||
          local.generalPurposeBitFlag !== entry.generalPurposeBitFlag
        )
          return;
        // The HTML and engine script are presence markers only. Never decode or load them.
        if (name !== configFile && name !== manifest) continue;
        if (entry.compressedSize > 2 * metadataByteLimit || entry.uncompressedSize > metadataByteLimit) return;
        const bytes = await readZipEntry(zip, entry, metadataByteLimit);
        if (crc32(bytes) !== entry.crc32) return;
        const text = metadataText(bytes, 'utf-8');
        if (name === configFile) config = text;
        else if (!hasLocalEntry(text)) return;
      }
      if (seen.size === required.size) return config;
    });
  } catch {
    // Corrupt and protected archives stay available for manual import.
    return;
  }
}

async function looseConfig(base: string) {
  const entry = await readMetadataBytes(join(base, manifest), 'single-link');
  if (!entry || !hasLocalEntry(metadataText(entry.bytes, 'utf-8')) || !(await hasMetadataFile(join(base, index))))
    return;
  const runtime = await metadataDirectory(base, 'tyrano', 'plugins', 'kag');
  if (!runtime || !(await hasMetadataFile(join(runtime, 'kag.js')))) return;
  const system = await metadataDirectory(base, 'data', 'system');
  if (!system) return;
  const file = await readMetadataBytes(join(system, 'Config.tjs'), 'single-link');
  return file && metadataText(file.bytes, 'utf-8');
}

export async function inspectTyrano(
  directory: string,
  namedRuntime: boolean,
): Promise<LocalVisualNovelInspection | undefined> {
  const nested = join(directory, 'package.nw');
  const item = await fileInfo(nested);
  if (item && !item.isDirectory() && !item.isFile()) return;
  const base = item ? nested : directory;
  const text = item?.isFile() ? await packedConfig(nested, item) : await looseConfig(base);
  const metadata = text && readConfig(text);
  if (!metadata) return;
  const packageDirectories = ['locales', 'swiftshader', 'node_modules'].map((part) => join(directory, part));
  if (item) packageDirectories.push(nested);
  else packageDirectories.push(join(base, 'data'), join(base, 'tyrano'));
  return {
    metadata,
    packageDirectories,
    ...(namedRuntime && { launchEvidence: 'tyrano-nw' }),
  };
}
