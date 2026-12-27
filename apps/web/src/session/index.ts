/** Web browser adapter entry. Server authentication remains in request.ts. */
export {
  browserObservation,
  type BrowserObservationSnapshot,
  type BrowserReader,
  type BrowserCacheEvent,
} from '../reader/lifetime/index';
export { cachedBrowserSession, browserSessionOwner, type BrowserSessionOwnerSnapshot } from './browser-state';
export { normalizeSessionObservation, sessionQueryKey, type BrowserSession } from '../reader/lifetime/contract';
export {
  addressLease,
  readLease,
  operationLease,
  type AddressLease,
  type ReadLease,
  type OperationLease,
} from '../reader/lease';
export { SessionRecoveryPage } from './recovery';
export { sessionQuery, useSession, sessionCsrfToken, AnonymousSessionContext } from './query';
export { ReaderNavigationContext, useReaderNavigationHost, useReaderVisit } from '../reader/lifetime/index';
export type { ReaderNavigation } from '../reader/lifetime/contract';

export { checkoutCurrentVisit } from './checkout-visit';
