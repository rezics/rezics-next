import { sessionCsrfToken } from '../reader/lifetime/index';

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

/** Resolve the mounted session at dispatch, including an empty credential after retirement. */
export function csrfHeaders(): HeadersInit {
  const token = sessionCsrfToken() ?? '';
  return { 'X-CSRF-Token': token };
}
