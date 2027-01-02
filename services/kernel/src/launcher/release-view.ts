import type { ExtensionRelease } from '@rezics/launcher-contract/registry';
import type { LauncherRelease, NativeGameRelease } from './contract.ts';

type ReleaseRow = {
  package_id: string;
  id: string;
  version: string;
  compatibility: string;
  artifact_url: string | null;
  artifact_size: string | null;
  artifact_sha256: string | null;
  provenance: string | null;
  artifacts: string | null;
  requirements: string;
  extension: string | null;
};

export function releaseView(
  row: ReleaseRow & { artifact_mirrors: string | null; channel: string | null; changes: string | null },
): LauncherRelease {
  const identity = { id: row.id, packageId: row.package_id, version: row.version };
  const compatibility = JSON.parse(row.compatibility) as LauncherRelease['compatibility'];
  if (compatibility.kind === 'workbench-extension') return storedExtension(row);
  if (compatibility.kind === 'native-game') {
    if (row.provenance === null || row.artifacts === null) throw new Error('Incomplete stored native game release');
    return {
      ...identity,
      compatibility,
      requires: [],
      ...(row.channel === 'test' || row.channel === 'preview' || row.channel === 'stable'
        ? { channel: row.channel }
        : {}),
      ...(row.changes ? { changes: row.changes } : {}),
      provenance: JSON.parse(row.provenance) as NativeGameRelease['provenance'],
      artifacts: JSON.parse(row.artifacts) as NativeGameRelease['artifacts'],
    };
  }
  if (row.artifact_url === null || row.artifact_size === null || row.artifact_sha256 === null) {
    throw new Error('Incomplete stored Launcher artifact');
  }
  return {
    ...identity,
    compatibility,
    artifact: {
      url: row.artifact_url,
      size: Number(row.artifact_size),
      sha256: row.artifact_sha256,
      ...(row.artifact_mirrors === null ? {} : { mirrors: JSON.parse(row.artifact_mirrors) as string[] }),
    },
    requires: JSON.parse(row.requirements) as LauncherRelease['requires'],
  };
}

function storedExtension(row: ReleaseRow): ExtensionRelease {
  if (row.extension === null) throw new Error('Missing extension projection');
  return JSON.parse(row.extension) as ExtensionRelease;
}

export function statusView(
  row: ReleaseRow & { reason: string | null; withdrawn_at: string | null; revoked_at: string | null },
) {
  const release = storedExtension(row);
  if (row.revoked_at) return { state: 'revoked' as const, release, reason: row.reason! };
  if (row.withdrawn_at) return { state: 'withdrawn' as const, release };
  return { state: 'published' as const, release };
}
