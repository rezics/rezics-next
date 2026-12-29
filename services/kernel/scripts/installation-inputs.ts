// Account dispatches Platform and Auth migrations and loads the production workflow host.
export const accountInstallationEntry = 'services/auth/scripts/production.ts';

// The Auth host selects the workflow schema, launches DBOS, then installs its own triggers.
export const authWorkflowStartupInputs = [
  'services/auth/src/host.ts',
  'services/auth/src/maintenance.ts',
  'services/auth/src/workflows.ts',
  'services/auth/src/erasure-copy.ts',
  'services/auth/src/adapters/request-retention.ts',
] as const;

/** Select DBOS and dbmate independently for Kernel and Auth from their frozen workspace manifests. */
export function serviceInstallerSelection(
  repositoryManifest: string,
  serviceManifest: string,
): { dbos: string; dbmate: string; patch: string | undefined } {
  const service = JSON.parse(serviceManifest) as {
    dependencies?: Record<string, unknown>;
    devDependencies?: Record<string, unknown>;
  };
  const dbos = service.dependencies?.['@dbos-inc/dbos-sdk'];
  const dbmate = service.devDependencies?.dbmate;
  const pinned = /^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/;
  if (typeof dbos !== 'string' || !pinned.test(dbos) || typeof dbmate !== 'string' || !pinned.test(dbmate))
    throw new Error('Expected pinned DBOS and dbmate versions');

  const root = JSON.parse(repositoryManifest) as { patchedDependencies?: Record<string, unknown> };
  const patch = root.patchedDependencies?.[`@dbos-inc/dbos-sdk@${dbos}`];
  if (
    patch !== undefined &&
    (typeof patch !== 'string' ||
      !patch.startsWith('patches/') ||
      !patch.endsWith('.patch') ||
      patch.includes('\\') ||
      patch.includes('\0') ||
      patch.split('/').some((part) => !part || part === '.' || part === '..'))
  )
    throw new Error('Invalid DBOS patch path');
  return { dbos, dbmate, patch };
}
