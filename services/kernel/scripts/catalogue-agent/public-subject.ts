import { createKernelClient, type SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import { routeOf } from '../../src/route/contract.ts';
import { profile, requireReview } from './deployment.ts';

const maxBytes = 1024 * 1024;
const query = { context: PAGE_GLOBAL_CONTEXT, language: 'en', includeDocuments: false, includeViewerActions: false };

/** Rebuild the exact guest GET. No session, actor, cookies or optional SDK headers reach the catalogue. */
export async function publicSubject(
  id: string,
  send: (request: Request) => Promise<Response> = (request) => fetch(request),
): Promise<SubjectRead> {
  requireReview(routeOf(id) !== null);
  const client = createKernelClient(profile.audience, {
    fetch: (async (input, init) => {
      const source = new Request(input, init);
      const url = new URL(source.url);
      requireReview(
        source.method === 'GET' &&
        url.origin === profile.audience &&
        url.pathname === '/v1/subjects/' + id &&
        !url.hash &&
        url.searchParams.size === Object.keys(query).length &&
        Object.entries(query).every(([k, v]) => url.searchParams.get(k) === String(v)),
      );
      const response = await send(new Request(url, {
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
        headers: { accept: 'application/json', 'cache-control': 'no-cache' },
      }));
      const body = response.body?.getReader();
      requireReview(body);
      try {
        requireReview(
          response.status === 200 &&
          !response.redirected &&
          response.headers.get('content-type')?.split(';')[0]?.trim() === 'application/json',
        );
        const bytes = new Uint8Array(maxBytes);
        let size = 0;
        for (;;) {
          const { done, value } = await body.read();
          if (done) break;
          requireReview(size + value.byteLength <= maxBytes);
          bytes.set(value, size);
          size += value.byteLength;
        }
        return new Response(bytes.subarray(0, size), { headers: { 'content-type': 'application/json' } });
      } finally {
        await body.cancel();
      }
    }) as typeof fetch,
  });
  const response = await client.subjects({ id }).get({ query });
  requireReview(response.status === 200 && response.data);
  return response.data;
}
