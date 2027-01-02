import { returnTarget } from '../reader/lifetime/contract';
import { safeRecoveryReturn } from './recovery-return';

// These fixed shortcuts carry no account, cursor or private handoff data.
const settingsShortcuts = [
  { hash: 'contribution-progress', section: 'account' },
  { hash: 'muted-discussions', section: 'watches' },
  { hash: 'trash', section: 'account' },
] as const;

export function settingsSectionForHash(hash: string) {
  return settingsShortcuts.find((shortcut) => shortcut.hash === hash)?.section ?? hash;
}

export const settingsReturnSections: readonly string[] = [
  '#account',
  '#display',
  '#feeds',
  '#notifications',
  '#privacy',
  '#profile',
  '#public-activity',
  '#publishing',
  '#reading',
  '#search',
  '#shelf',
  '#verification',
  '#watches',
  ...settingsShortcuts.map(({ hash }) => '#' + hash),
];

export const websiteRecoverySignInPath = '/auth/sign-in?resume_recovery=1';

/** Retry and sign-in may recover only the same bounded pathname, without private URL operands. */
export function sessionRecoveryLinks(pathname: string): { retryHref?: string; signInHref: string } {
  const path = safeRecoveryReturn(pathname, 'https://rezics.invalid');
  return path
    ? { retryHref: path, signInHref: `/auth/sign-in?return_to=${encodeURIComponent(path)}` }
    : { signInHref: '/auth/sign-in' };
}

// A sign-in or account switch can land in another Library. Keep the private lookup in this visit.
export function sessionDestination(target: string) {
  const url = new URL(target, 'https://rezics.invalid');
  return /(?:^|\/)library\/?$/.test(url.pathname) &&
    (url.searchParams.has('titleContains') || url.searchParams.has('titlePrefix'))
    ? url.pathname
    : target;
}

/** Header returns preserve known actions. Other fragments can include private handoff data. */
export function websiteEntryReturn(href: string): string {
  const start = href.indexOf('#');
  if (start < 0) return href;
  const address = href.slice(0, start);
  const fragment = href.slice(start);
  const path = address.split('?', 1)[0]!;
  if (fragment === '#follow' && /^\/[^/]+\/(?:blogs|pages)\/[^/]+(?:\/posts\/[^/]+)?\/?$/.test(path)) return href;
  if (
    /^#(?:comments?|reply-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(fragment) &&
    /^\/[^/]+\/(?:blogs|pages)\/[^/]+\/posts\/[^/]+\/?$/.test(path)
  )
    return href;
  if (fragment === '#reply' && /^\/[^/]+\/threads\/[^/]+(?:\/[^/]+)?\/?$/.test(path)) return href;
  if (/^\/[^/]+\/settings\/?$/.test(path) && settingsReturnSections.includes(fragment)) return href;
  return address;
}

export function websiteSignInHref(destination: string): string {
  const target = returnTarget(destination, 'https://rezics.invalid');
  return `/auth/sign-in?return_to=${encodeURIComponent(sessionDestination(target))}`;
}

export function websiteSignUpHref(destination: string): string {
  return `${websiteSignInHref(destination)}&screen=signup`;
}

export function accountSwitchReturnTarget(destination: string | null, origin: string): string {
  // A switch must not place a private handoff fragment in the login URL.
  const target = destination && websiteEntryReturn(destination);
  return safeRecoveryReturn(target, origin) ? returnTarget(target, origin) : '/';
}

export function websiteAccountSwitchHref(destination: string): string {
  const target = accountSwitchReturnTarget(destination, 'https://rezics.invalid');
  return `/auth/sign-in?switch_account=1&return_to=${encodeURIComponent(sessionDestination(target))}`;
}
