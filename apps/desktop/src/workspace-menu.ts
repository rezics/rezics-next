import { desktopPaths } from '../../../packages/operations/src/entries.ts';
import { isSubjectLocale, isTrustedNavigation, launchLinkFromArguments, type LaunchRoute } from './protocol';

function destination<Key extends keyof typeof desktopPaths>(key: Key, accessKey: string, shortcutName: string) {
  return { key, accessKey, shortcutName, path: desktopPaths[key] } as const;
}

const directory = destination('products', 'P', 'All Products');

// Keep file names and Windows access keys stable across UI languages.
export const workspaces = [
  destination('knowledge', 'K', 'Notes (Knowledge)'),
  destination('studio', 'S', 'Studio'),
  destination('conversations', 'C', 'Dialogue (Conversations)'),
  destination('research', 'E', 'Research'),
  destination('compare', 'M', 'Compare'),
  destination('cite', 'I', 'Cite'),
  destination('lists', 'L', 'Lists'),
  destination('rank', 'B', 'Rank (Boards)'),
  destination('worlds', 'W', 'Worlds'),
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

// Windows forwards Chromium switches even on an ordinary second launch.
export function ordinaryLaunch(args: readonly string[], appPath?: string) {
  return args.slice(1).every((arg) => (arg.startsWith('--') && arg !== '--') || arg === appPath);
}

// A workspace launch has one positional argument after -- and never carries a Web address.
export function desktopLaunch(args: readonly string[], webOrigin: string, appPath?: string): DesktopLaunch | undefined {
  if (!args.some((arg) => arg.startsWith('workspace='))) return launchLinkFromArguments(args, webOrigin);
  const separator = args.indexOf('--');
  if (separator < 1 || separator !== args.length - 2) return;
  if (!ordinaryLaunch(args.slice(0, separator), appPath)) return;
  const match = /^workspace=([a-z]+)(?:\.([a-zA-Z-]+))?$/u.exec(args[separator + 1]!);
  if (!match) return;
  const [, key, locale] = match;
  const workspace = destinations.find((item) => item.key === key);
  if (!workspace || (locale !== undefined && !isSubjectLocale(locale))) return;
  return { workspace, href: workspaceUrl(webOrigin, workspace.path, locale) };
}
