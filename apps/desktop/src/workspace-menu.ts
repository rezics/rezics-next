import { isSubjectLocale, isTrustedNavigation, launchLinkFromArguments, type LaunchRoute } from './protocol';

const directory = { key: 'products', label: 'All &Products', path: '/products' } as const;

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
export const destinations = [directory, ...workspaces];
export type Destination = (typeof destinations)[number];
export type WorkspaceLaunch = { workspace: Destination; href: string };
export type DesktopLaunch = LaunchRoute | WorkspaceLaunch;

export function workspaceForKey(key: unknown) {
  return workspaces.find((workspace) => workspace.key === key);
}

export function workspaceLocale(webOrigin: string, pageUrl?: string): string | undefined {
  if (pageUrl && isTrustedNavigation(pageUrl, { webOrigin, authOrigin: webOrigin })) {
    const locale = new URL(pageUrl).pathname.split('/', 2)[1];
    if (isSubjectLocale(locale)) return locale;
  }
}

export function workspaceUrl(webOrigin: string, path: Destination['path'], locale?: string): string {
  return isSubjectLocale(locale) ? `${webOrigin}/${locale}${path}` : webOrigin + path;
}

export function workspaceAt(webOrigin: string, url: string) {
  const locale = workspaceLocale(webOrigin, url);
  return destinations.find(({ path }) => workspaceUrl(webOrigin, path, locale) === url);
}

export function workspaceName(workspace: Destination) {
  return workspace.label.replace('&', '');
}

// Windows forwards Chromium switches even on an ordinary second launch.
export function ordinaryWindowsLaunch(args: readonly string[], appPath?: string) {
  return args.slice(1).every((arg) => (arg.startsWith('--') && arg !== '--') || arg === appPath);
}

// A shortcut has one positional argument after -- and never carries a Web address.
export function windowsLaunch(args: readonly string[], webOrigin: string, appPath?: string): DesktopLaunch | undefined {
  if (!args.some((arg) => arg.startsWith('workspace='))) return launchLinkFromArguments(args, webOrigin);
  const separator = args.indexOf('--');
  if (separator < 1 || separator !== args.length - 2) return;
  if (!ordinaryWindowsLaunch(args.slice(0, separator), appPath)) return;
  const match = /^workspace=([a-z]+)(?:\.([a-zA-Z-]+))?$/u.exec(args[separator + 1]!);
  if (!match) return;
  const [, key, locale] = match;
  const workspace = destinations.find((item) => item.key === key);
  if (!workspace || (locale !== undefined && !isSubjectLocale(locale))) return;
  return { workspace, href: workspaceUrl(webOrigin, workspace.path, locale) };
}
