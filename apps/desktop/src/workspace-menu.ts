import { isSubjectLocale, isTrustedNavigation } from './protocol';

export const workspaces = [
  { key: 'knowledge', label: 'Knowledge', path: '/knowledge' },
  { key: 'studio', label: 'Studio', path: '/studio' },
  { key: 'conversations', label: 'Conversations', path: '/studio/conversations' },
] as const;

export type WorkspaceKey = (typeof workspaces)[number]['key'];
export type WorkspacePath = (typeof workspaces)[number]['path'];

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
