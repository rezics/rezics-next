/** Compatibility entry for sign-in navigation. The local-address policy has one implementation. */
import { returnTarget } from '../reader/lifetime/contract';
import { safeRecoveryReturn } from './unavailable';

export { returnTarget };

export const settingsReturnSections: readonly string[] = [
  '#account',
  '#display',
  '#notifications',
  '#privacy',
  '#profile',
  '#public-activity',
  '#reading',
  '#search',
  '#verification',
  '#watches',
];

export const websiteRecoverySignInPath = '/auth/sign-in?resume_recovery=1';

export function websiteSignInHref(destination: string): string {
  const target = returnTarget(destination, 'https://rezics.invalid');
  return `/auth/sign-in?return_to=${encodeURIComponent(target)}`;
}

export function websiteSignUpHref(destination: string): string {
  return `${websiteSignInHref(destination)}&screen=signup`;
}

export function accountSwitchReturnTarget(destination: string | null, origin: string): string {
  // The code stays out of the URL. Only the empty pairing form can reopen after switching.
  if (destination === '/auth/vault') return destination;
  // The recovery check screens the route. The switch also preserves its query and fragment.
  return safeRecoveryReturn(destination, origin) ? returnTarget(destination, origin) : '/';
}

export function websiteAccountSwitchHref(destination: string): string {
  const target = accountSwitchReturnTarget(destination, 'https://rezics.invalid');
  return `/auth/sign-in?switch_account=1&return_to=${encodeURIComponent(target)}`;
}
