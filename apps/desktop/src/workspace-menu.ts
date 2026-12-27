import { isSubjectLocale, isTrustedNavigation } from './protocol';

export const productsPath = '/products';

// Match Web's productPaths in chooser order. Desktop keys and Windows access keys
// belong to the native menu and stay stable when a product gets a new name.
export const workspaces = [
  { key: 'knowledge', label: 'Notes (&Knowledge)', path: '/knowledge' },
  { key: 'studio', label: '&Studio', path: '/studio' },
  { key: 'conversations', label: 'Dialogue (&Conversations)', path: '/studio/conversations' },
  { key: 'research', label: 'R&esearch', path: '/knowledge/research' },
  { key: 'compare', label: 'Co&mpare', path: '/catalogue/compare' },
  { key: 'cite', label: 'C&ite', path: '/cite' },
  { key: 'lists', label: '&Lists', path: '/collections' },
  { key: 'rank', label: 'Rank (&Boards)', path: '/rank' },
  { key: 'worlds', label: '&Worlds', path: '/atlases' },
] as const;

export type WorkspaceKey = (typeof workspaces)[number]['key'];
export type WorkspacePath = (typeof workspaces)[number]['path'] | typeof productsPath;

export function workspaceForKey(key: unknown) {
  return workspaces.find((workspace) => workspace.key === key);
}

export function workspaceLocale(webOrigin: string, pageUrl?: string): string | undefined {
  if (pageUrl && isTrustedNavigation(pageUrl, { webOrigin, authOrigin: webOrigin })) {
    const locale = new URL(pageUrl).pathname.split('/', 2)[1];
    if (isSubjectLocale(locale)) return locale;
  }
}

export function workspaceUrl(webOrigin: string, path: WorkspacePath, locale?: string): string {
  return isSubjectLocale(locale) ? `${webOrigin}/${locale}${path}` : webOrigin + path;
}
