import { normalizeSessionObservation, type BrowserSession } from '../reader/lifetime/contract';
import { accountSafetyLinks } from '../settings/account-safety-links';

/** Session hook composition over the shared reader capability; no second cache observer. */
export {
  subscribeBrowserSession,
  sessionStateSnapshot,
  cachedBrowserSession,
  ownedSessionCsrfToken,
  sessionCsrfToken,
  browserSessionOwner,
  type BrowserSessionOwnerSnapshot,
} from '../reader/lifetime/index';
export {
  sessionQueryKey,
  normalizeSessionObservation,
  unknownSession,
  signedOutSession,
  type BrowserSession,
} from '../reader/lifetime/contract';

/** The private session response also carries the deployment's fixed account security destination. */
export function documentSession(value: unknown): BrowserSession & { securityHref?: string } {
  const identity = normalizeSessionObservation(value);
  if (identity.state !== 'signed-in' || !value || typeof value !== 'object' || !('securityHref' in value))
    return identity;
  const href = typeof value.securityHref === 'string' ? accountSafetyLinks(value.securityHref)?.security : undefined;
  return href ? { ...identity, securityHref: href } : identity;
}
