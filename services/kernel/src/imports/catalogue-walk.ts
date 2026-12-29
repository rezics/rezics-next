/** Catalogue diagnostics are confined to an assigned development walk slot. */
export function isImportCatalogueWalk(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return (
    env.REZICS_WALK_IMPORT_CATALOGUE === '1' && Boolean(env.REZICS_WALK_STACK_SLOT) && env.NODE_ENV !== 'production'
  );
}
