import { join } from 'node:path';
import { isPortableSaveName } from './saved-worlds.ts';
import { fileInfo } from './storage.ts';
import {
  engineLiteral,
  hasMetadataFile,
  metadataByteLimit,
  metadataDirectory,
  metadataText,
  withMetadataReader,
  type LocalVisualNovelInspection,
} from './visual-novel-metadata.ts';

async function readHeader(path: string) {
  // A complete story may be stored in 0.txt. Only inspect complete lines in the first 64 KiB.
  return withMetadataReader(
    path,
    async (reader) => {
      const length = Math.min(metadataByteLimit, reader.size);
      const bytes = await reader.read(0, length);
      if (bytes.length !== length) return;
      const prefix = length === reader.size ? bytes : bytes.subarray(0, bytes.lastIndexOf(10) + 1);
      if (prefix.includes(0)) return;
      return metadataText(prefix, 'utf-8') ?? metadataText(prefix, 'shift_jis');
    },
    'single-link',
  );
}

function readDefinition(text: string) {
  const fields = new Map<string, string | undefined>();
  let state: 'header' | 'define' | 'game' = 'header';
  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line || line.startsWith(';')) continue;
    if (state === 'header') {
      if (!/^\*define(?:\s*;.*)?$/iu.test(line)) return;
      state = 'define';
    } else if (state === 'game') {
      if (/^\*start(?:\s*;.*)?$/iu.test(line)) return fields;
      return;
    } else if (/^game(?:\s*;.*)?$/iu.test(line)) {
      state = 'game';
    } else {
      const command = /^(caption|savedir)\b/iu.exec(line)?.[1]?.toLowerCase();
      if (!command) continue;
      const value = /^(?:caption|savedir)\s+"([^"]+)"\s*(?:;.*)?$/iu.exec(line)?.[1];
      const literal = engineLiteral(value);
      fields.set(command, fields.has(command) || value !== literal ? undefined : literal);
    }
  }
}

async function saveFolder(directory: string, value?: string) {
  if (!value) return;
  const parts = value.split(/[/\\]/u);
  if (parts.length > 3 || !parts.every((part) => isPortableSaveName(part) && !/^[.]|[%$]|\p{Cf}/u.test(part))) return;
  return metadataDirectory(directory, ...parts);
}

async function hasArchive(directory: string) {
  for (const name of ['arc.nsa', 'arc.sar', '00.ns2']) {
    if (await hasMetadataFile(join(directory, name))) return true;
  }
  return false;
}

export async function inspectNscripter(
  directory: string,
  namedRuntime: boolean,
): Promise<LocalVisualNovelInspection | undefined> {
  let fields: Map<string, string | undefined> | undefined;
  for (const name of ['0.txt', '00.txt']) {
    const path = join(directory, name);
    const file = await fileInfo(path);
    if (!file) continue;
    if (!file.isFile()) return;
    const text = await readHeader(path);
    if (!text) return;
    fields = readDefinition(text);
    if (!fields) return;
    break;
  }
  // Opaque scripts need an independent archive marker. Do not open either binary.
  if (!fields && (!(await hasMetadataFile(join(directory, 'nscript.dat'))) || !(await hasArchive(directory)))) return;
  const title = fields?.get('caption');
  const detectedSaveDirectory = await saveFolder(directory, fields?.get('savedir'));
  return {
    metadata: {
      engine: 'nscripter',
      ...(title && { title }),
      ...(detectedSaveDirectory && { detectedSaveDirectory }),
      ...((!fields?.has('savedir') || detectedSaveDirectory) && { saveHint: 'nscripter-local' }),
    },
    packageDirectories: [join(directory, 'sav')],
    ...(namedRuntime && { launchEvidence: 'onscripter-runtime' }),
  };
}
