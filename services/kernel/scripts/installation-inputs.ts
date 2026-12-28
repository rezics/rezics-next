/** Select the tools that install Main and Platform from the two frozen workspace manifests. */
export function kernelInstallerSelection(
  repositoryManifest: string,
  kernelManifest: string,
): { dbos: string; dbmate: string; patch: string | undefined } {
  const kernel = JSON.parse(kernelManifest) as {
    dependencies?: Record<string, unknown>;
    devDependencies?: Record<string, unknown>;
  };
  const dbos = kernel.dependencies?.['@dbos-inc/dbos-sdk'];
  const dbmate = kernel.devDependencies?.dbmate;
  const pinned = /^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/;
  if (typeof dbos !== 'string' || !pinned.test(dbos) || typeof dbmate !== 'string' || !pinned.test(dbmate))
    throw new Error('Expected pinned Kernel DBOS and dbmate versions');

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
    throw new Error('Invalid Kernel DBOS patch path');
  return { dbos, dbmate, patch };
}
