// Each child also runs on its own. The static manager resolves these paths relative to the published Web build.
export const childCatalogues = [
  { id: 'ui', title: 'UI Library', workspace: 'packages/ui', origin: 'STORYBOOK_UI_URL', port: 6007 },
  { id: 'launcher', title: 'Launcher', workspace: 'apps/launcher', origin: 'STORYBOOK_LAUNCHER_URL', port: 6008 },
  { id: 'vault', title: 'Vault', workspace: 'apps/vault', origin: 'STORYBOOK_VAULT_URL', port: 6009 },
  { id: 'account', title: 'Account Web', workspace: 'apps/auth', origin: 'STORYBOOK_ACCOUNT_URL', port: 6010 },
] as const;

export const staticCatalogueUrls = Object.fromEntries(childCatalogues.map(({ id, origin }) => [origin, `./${id}/`]));
