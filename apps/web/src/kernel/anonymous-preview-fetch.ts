import { SESSION_HEADER } from '@rezics/client';

/** Strip credentials at the actual transport boundary, including any token remembered by Eden. */
export function anonymousPreviewFetch(fetcher: typeof fetch): typeof fetch {
  return (async (input, init) => {
    const request = new Request(input, init);
    request.headers.delete('authorization');
    request.headers.delete('cookie');
    request.headers.delete(SESSION_HEADER);
    const anonymous = { credentials: 'omit', cache: 'no-store', redirect: 'manual' } as const;
    // Bun's Request.credentials does not retain omit; carry it explicitly to the actual fetch call too.
    return fetcher(request, anonymous);
  }) as typeof fetch;
}
