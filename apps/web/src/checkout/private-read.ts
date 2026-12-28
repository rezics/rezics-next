import { assertPublicCacheReadAllowed } from '../security/page-cache';

/** Check the original render, then isolate this read from previously prepared session state. */
export function freshPrivateRequest(request: Request): Request {
  assertPublicCacheReadAllowed(request, 'session');
  return new Request(request);
}
