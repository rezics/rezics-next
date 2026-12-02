/** Compatibility entry for sign-in navigation. The local-address policy has one implementation. */
import { returnTarget } from '../reader/lifetime/contract';
import { safeRecoveryReturn } from './unavailable';

export { returnTarget };

export const websiteRecoverySignInPath = '/auth/sign-in?resume_recovery=1';

export function websiteSignInHref(destination: string): string {
  const target = returnTarget(destination, 'https://rezics.invalid');
  return `/auth/sign-in?return_to=${encodeURIComponent(target)}`;
}

export function accountSwitchReturnTarget(destination: string | null, origin: string): string {
  // The recovery check screens the route. The switch also preserves its query and fragment.
  return safeRecoveryReturn(destination, origin) ? returnTarget(destination, origin) : '/';
}

export function websiteAccountSwitchHref(destination: string): string {
  const target = accountSwitchReturnTarget(destination, 'https://rezics.invalid');
  return `/auth/sign-in?switch_account=1&return_to=${encodeURIComponent(target)}`;
}
