import type { ModrinthPackUpdatePreview } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { comparePaths, requiredResources, type PackManifest } from './modrinth-pack-format.ts';
import type { PackLedger } from './modrinth-pack-storage.ts';

export function packUpdateRevision(instanceDir: string, ledger: PackLedger | undefined) {
  return createHash('sha256')
    .update(JSON.stringify([resolve(instanceDir), ledger?.transaction ?? null, ledger?.manifest ?? null]))
    .digest('hex');
}

export function comparePackUpdate(
  instanceDir: string,
  current: PackLedger | undefined,
  manifest: PackManifest,
): ModrinthPackUpdatePreview {
  const installed = current ? { name: current.manifest.name, versionId: current.manifest.versionId } : null;
  const previous = new Map(current && requiredResources(current.manifest).map((file) => [file.path, file]));
  const added: ModrinthPackUpdatePreview['added'] = [];
  const changed: ModrinthPackUpdatePreview['changed'] = [];
  let downloadBytes = 0;
  for (const { path, fileSize: bytes, hashes } of requiredResources(manifest)) {
    const before = previous.get(path);
    previous.delete(path);
    if (!before) {
      added.push({ path, bytes });
    } else if (
      before.fileSize !== bytes ||
      before.hashes.sha1 !== hashes.sha1 ||
      before.hashes.sha512 !== hashes.sha512
    ) {
      changed.push({ path, beforeBytes: before.fileSize, bytes });
    } else {
      continue;
    }
    downloadBytes += bytes;
  }
  const removed = [...previous.values()].map(({ path, fileSize }) => ({ path, bytes: fileSize })).sort(comparePaths);
  return {
    revision: packUpdateRevision(instanceDir, current),
    installed,
    added: added.sort(comparePaths),
    changed: changed.sort(comparePaths),
    removed,
    downloadBytes,
  };
}
