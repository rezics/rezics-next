/**
 * The pinned Website Worker needs manual redirects even when an SDK method
 * asks Fetch to throw. Reject before the client can retain a redirect's
 * session header for another read. Use only for clients that need direct replies.
 */
export function directKernelFetch(fetcher: typeof fetch): typeof fetch {
  return (async (input, init) => {
    const response = await fetcher(input, { ...init, cache: 'no-store', redirect: 'manual' });
    if (response.redirected || (response.status >= 300 && response.status < 400)) {
      await response.body?.cancel();
      throw new TypeError('Unexpected Kernel redirect');
    }
    return response;
  }) as typeof fetch;
}
