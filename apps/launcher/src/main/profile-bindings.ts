import { isApplicationDataKey } from '@rezics/client';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type Binding = { instanceId: string; profileId: string };

function file(dataDir: string, catalogUrl: string, accountId: string) {
  const owner = createHash('sha256')
    .update(JSON.stringify([new URL(catalogUrl).origin, accountId]))
    .digest('hex');
  return join(dataDir, 'profile-bindings-' + owner + '.json');
}

function valid(bindings: Binding[]) {
  return (
    Array.isArray(bindings) &&
    bindings.length <= 4096 &&
    bindings.every(
      (row) =>
        row &&
        typeof row.instanceId === 'string' &&
        /^game-[a-zA-Z0-9_-]{1,115}$/u.test(row.instanceId) &&
        isApplicationDataKey({ kind: 'profile', id: row.profileId }),
    ) &&
    new Set(bindings.map((row) => row.instanceId)).size === bindings.length &&
    new Set(bindings.map((row) => row.profileId)).size === bindings.length
  );
}

export async function readBindings(dataDir: string, catalogUrl: string, accountId: string): Promise<Binding[]> {
  const path = file(dataDir, catalogUrl, accountId);
  try {
    const stat = await lstat(path);
    if (stat.isFile() && stat.nlink === 1 && stat.size <= 1024 * 1024) {
      const bindings = JSON.parse(await readFile(path, 'utf8'));
      if (valid(bindings)) return bindings;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
  }
  throw new Error('Local profile links could not be read. Recover the Launcher profile before changing links.');
}

export async function lookupProfile(dataDir: string, catalogUrl: string, accountId: string, instanceId: string) {
  const links = await readBindings(dataDir, catalogUrl, accountId);
  return links.find((row) => row.instanceId === instanceId)?.profileId;
}

// Main serializes confirmed decisions. A reader always sees one complete set of links.
export async function writeBindings(
  dataDir: string,
  catalogUrl: string,
  accountId: string,
  links: Binding[],
  signal: AbortSignal,
) {
  if (!valid(links)) throw new Error('Disconnect the previous installation before linking another.');
  const target = file(dataDir, catalogUrl, accountId);
  const temporary = join(dataDir, '.profiles-' + randomUUID() + '.tmp');
  try {
    signal.throwIfAborted();
    await writeFile(temporary, JSON.stringify(links), { mode: 0o600, flag: 'wx', flush: true });
    signal.throwIfAborted();
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}
