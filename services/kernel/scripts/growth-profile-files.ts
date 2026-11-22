import { constants, type Stats } from 'node:fs';
import { open, stat, type FileHandle } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { GROWTH_PROFILE_INPUT_LIMITS } from '../test/support/growth-profile-input.ts';
import type { GrowthProfileRunSource } from '../test/support/growth-profile-read.ts';

function sourceName(path: string): string {
  return basename(path, extname(path));
}

function inputError(name: string, detail: string): TypeError {
  return new TypeError(`${name || '<unnamed profile>'}:1 ${detail}`);
}

function budgetError(name: string): TypeError {
  return inputError(name, `exceeds the ${GROWTH_PROFILE_INPUT_LIMITS.totalBytes} byte profile input limit`);
}

function changedError(name: string): TypeError {
  return inputError(name, 'changed while reading');
}

/** Read at most the observed size; a trailing extra byte means the file grew after stat. */
export async function readGrowthProfileHandle(
  handle: FileHandle,
  name: string,
  observedSize: number,
  retainedBytes: number,
): Promise<string> {
  if (observedSize > GROWTH_PROFILE_INPUT_LIMITS.totalBytes - retainedBytes) throw budgetError(name);

  const buffer = observedSize > 0 ? Buffer.alloc(observedSize) : Buffer.alloc(0);
  let got = 0;
  while (got < observedSize) {
    const { bytesRead } = await handle.read(buffer, got, observedSize - got, got);
    if (bytesRead === 0) throw changedError(name);
    got += bytesRead;
  }
  const peek = Buffer.alloc(1);
  const extra = await handle.read(peek, 0, 1, observedSize);
  if (extra.bytesRead > 0) throw changedError(name);
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer);
  } catch (cause) {
    throw new TypeError(`${name || '<unnamed profile>'}:1 contains malformed UTF-8`, { cause });
  }
}

export async function readGrowthProfileFiles(paths: readonly string[]): Promise<GrowthProfileRunSource[]> {
  const fileLimit = GROWTH_PROFILE_INPUT_LIMITS.files;
  if (paths.length > fileLimit)
    throw inputError(sourceName(paths[fileLimit]!), `exceeds the ${fileLimit} profile file input limit`);

  let remaining = GROWTH_PROFILE_INPUT_LIMITS.totalBytes;
  const admitted: { path: string; name: string; snapshot: Stats }[] = [];
  for (const path of paths) {
    const name = sourceName(path);
    const snapshot = await stat(path);
    if (!snapshot.isFile()) throw inputError(name, 'is not a regular profile file');
    if (snapshot.size > remaining) throw budgetError(name);
    remaining -= snapshot.size;
    admitted.push({ path, name, snapshot });
  }

  const sources: GrowthProfileRunSource[] = [];
  let retainedBytes = 0;
  for (const { path, name, snapshot } of admitted) {
    const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
    const sameFile = async () => {
      const current = await handle.stat();
      return (
        current.isFile() &&
        current.dev === snapshot.dev &&
        current.ino === snapshot.ino &&
        current.size === snapshot.size &&
        current.ctimeMs === snapshot.ctimeMs
      );
    };
    try {
      if (!(await sameFile())) throw changedError(name);
      const text = await readGrowthProfileHandle(handle, name, snapshot.size, retainedBytes);
      if (!(await sameFile())) throw changedError(name);
      retainedBytes += snapshot.size;
      sources.push({ name, text });
    } finally {
      await handle.close().catch(() => undefined);
    }
  }
  return sources;
}
