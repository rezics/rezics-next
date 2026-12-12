import { reviewExtensionPermissions, type ExtensionPermission } from './extension-trust.ts';
import type { ExtensionDependency, ExtensionManifest, GitHubExtensionSource } from './workbench.ts';

export type ExtensionPackage = {
  id: string;
  kind: 'workbench-extension';
  title: string;
  summary: string;
  publisher: string;
  subjectId?: string;
};
export type ExtensionRelease = {
  packageId: string;
  id: string;
  version: string;
  compatibility: { kind: 'workbench-extension'; schemaVersion: 1; targets: string[] };
  requires: [];
  dependencies: ExtensionDependency[];
  permissions: ExtensionPermission[];
  artifact: GitHubExtensionSource & { size: number };
  provenance: { accountId: string; publicKey: string; signature: string };
};
export type ExtensionSubmission = {
  package: ExtensionPackage;
  artifact: ExtensionRelease['artifact'];
  provenance: ExtensionRelease['provenance'];
  content: string;
};

export function extensionTargets(manifest: ExtensionManifest): string[] {
  const games = new Set((manifest.contributes.games ?? []).map(({ id }) => manifest.id + '/' + id));
  for (const contributions of Object.values(manifest.contributes)) {
    for (const entry of contributions) {
      if ('game' in entry && typeof entry.game === 'string') games.add(entry.game);
    }
  }
  return [...games].sort();
}

export function extensionRelease(
  manifest: ExtensionManifest,
  artifact: ExtensionRelease['artifact'],
  provenance: ExtensionRelease['provenance'],
): ExtensionRelease {
  return {
    packageId: manifest.id,
    id: artifact.tag,
    version: manifest.version,
    compatibility: {
      kind: 'workbench-extension',
      schemaVersion: manifest.schemaVersion,
      targets: extensionTargets(manifest),
    },
    requires: [],
    dependencies: manifest.dependencies ?? [],
    permissions: reviewExtensionPermissions(manifest).added,
    artifact,
    provenance,
  };
}

/** The wire value passes through JSONB. Never rely on the original order of object members. */
export function extensionSigningPayload(release: ExtensionRelease): string {
  const { accountId, publicKey } = release.provenance;
  return JSON.stringify(
    ['rezics.launcher.extension.v1', { ...release, provenance: { accountId, publicKey } }],
    (_key, value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
      const record = value as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(record)
          .sort()
          .map((key) => [key, record[key]]),
      );
    },
  );
}
