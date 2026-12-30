import { createKernelClient } from '@rezics/client';

export class UsageError extends Error {}

// The account token and origin come from one operator-controlled environment. Never follow redirects.
export function client(authenticated: boolean) {
  const origin = process.env.REZICS_ORIGIN;
  const url = origin && URL.canParse(origin) ? new URL(origin) : null;
  if (
    !url ||
    url.origin !== origin ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname)))
  )
    throw new UsageError('Set REZICS_ORIGIN to a bare HTTPS or loopback HTTP Kernel origin.');
  const token = authenticated && process.env.REZICS_ACCESS_TOKEN;
  if (authenticated && (!token || /\s/u.test(token)))
    throw new UsageError('Set REZICS_ACCESS_TOKEN for the selected editor or music account.');
  return createKernelClient(origin, {
    ...(token && { headers: { authorization: 'Bearer ' + token } }),
    fetch: ((input, init) => {
      const target = new URL(input instanceof Request ? input.url : String(input));
      if (target.origin !== origin) throw new UsageError('Unexpected destination.');
      return fetch(input, {
        ...init,
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),
      });
    }) as typeof fetch,
  });
}
