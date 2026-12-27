import { isSubjectLocale, isTrustedNavigation } from './protocol';

export const workspaces = [
  { label: 'Knowledge', path: '/knowledge' },
  { label: 'Studio', path: '/studio' },
  { label: 'Conversations', path: '/studio/conversations' },
] as const;

export type WorkspacePath = (typeof workspaces)[number]['path'];

export function workspaceUrl(webOrigin: string, path: WorkspacePath, pageUrl?: string): string {
  if (pageUrl && isTrustedNavigation(pageUrl, { webOrigin, authOrigin: webOrigin })) {
    const locale = new URL(pageUrl).pathname.split('/', 2)[1];
    if (isSubjectLocale(locale)) return `${webOrigin}/${locale}${path}`;
  }
  return webOrigin + path;
}
