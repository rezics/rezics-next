import { createKernelClient, SESSION_HEADER } from '@rezics/client';

/** One reader and one native session token chain, including exact readback after a write. */
export function createOwnVoteClient(origin: string, authorization: string, fetcher: typeof fetch = globalThis.fetch) {
  let sessionToken: string | null = null;
  const transport: typeof fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const headers = new Headers(init?.headers);
      headers.set('authorization', authorization);
      if (sessionToken !== null) headers.set(SESSION_HEADER, sessionToken);
      const response = await fetcher(input, {
        ...init,
        headers,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'manual',
      });
      const next = response.headers.get(SESSION_HEADER);
      if (next !== null) sessionToken = next;
      return response;
    },
    { preconnect: fetcher.preconnect?.bind(fetcher) },
  );
  return createKernelClient(origin, { fetch: transport });
}
