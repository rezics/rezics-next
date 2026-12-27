import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import type { ZonePageTarget } from '../../../zones/appearance';

// Observe the real loader request. A rejected URL can look identical to a denied source.
export function zoneReadVisit(id: string, read?: (target: ZonePageTarget, index: number) => Response | undefined) {
  const reads: { target: unknown; signedIn: boolean; status: number }[] = [];
  const globalReads: string[] = [];
  function prepare() {
    reads.length = globalReads.length = 0;
    const previous = globalThis.fetch;
    const installed = Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (url.origin !== storyKernelOrigin) return previous(input, init);
        if (url.pathname === '/v1/pages:read') globalReads.push(url.pathname);
        if (url.pathname !== `/v1/zones/${id}:readPage`) return previous(input, init);
        const request = new Request(input, init);
        const { target } = await request.clone().json();
        const response = read?.(target, reads.length) ?? (await previous(request));
        reads.push({ target, signedIn: request.headers.has('authorization'), status: response.status });
        return response;
      },
      { preconnect: previous.preconnect },
    ) as typeof fetch;
    globalThis.fetch = installed;
    return () => {
      if (globalThis.fetch === installed) globalThis.fetch = previous;
    };
  }
  return { reads, globalReads, prepare };
}
