import { createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server';
import { paraglideMiddleware } from './paraglide/server.js';
import { installAuthLocaleNegotiation } from './locale-choice';
import { classifyAuthRequest } from './route-failure';

installAuthLocaleNegotiation();

const fetchHandler = createStartHandler(defaultStreamHandler);

export default {
  async fetch(
    request: Request,
    bindings?: { BUILD_ID?: string; RELEASE_DIGEST?: string; RELEASE_BINDING_ID?: string },
  ): Promise<Response> {
    const url = new URL(request.url);
    // The mounted test bridge reaches Vite over loopback. Start and the issuer
    // must validate the browser's Origin against the fixture's public URL.
    if (typeof __AUTH_TEST_PAGE_ORIGIN__ !== 'undefined' && __AUTH_TEST_PAGE_ORIGIN__) {
      const publicOrigin = new URL(__AUTH_TEST_PAGE_ORIGIN__);
      url.protocol = publicOrigin.protocol;
      url.host = publicOrigin.host;
      request = new Request(url, request);
    }
    if (url.pathname === '/.well-known/rezics-build' && request.method === 'GET')
      return Response.json(
        {
          revision: bindings?.BUILD_ID,
          digest: bindings?.RELEASE_DIGEST,
          bindingId: bindings?.RELEASE_BINDING_ID,
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    const requestClass = classifyAuthRequest(request, url.pathname);

    // Start's existing page functions keep issuer cookies on this host. In
    // particular, private reads use POST so the browser supplies a real Origin.
    if (requestClass === 'server-function') {
      if (
        !['GET', 'POST'].includes(request.method) ||
        request.headers.get('sec-fetch-site') === 'cross-site' ||
        (request.method === 'POST' &&
          request.headers.get('origin') !== url.origin &&
          !(
            import.meta.env.DEV &&
            __AUTH_ORIGIN__ &&
            request.headers.get('origin') === new URL(__AUTH_ORIGIN__).origin
          ))
      )
        return new Response(null, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
      const response = await paraglideMiddleware(request, () => fetchHandler(request));
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'private, no-store');
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }

    if (requestClass === 'ui-page') {
      const response = await paraglideMiddleware(request, () => fetchHandler(request));
      return response.status >= 400 ? privateNoStore(response) : response;
    }

    if (requestClass === 'asset') return new Response('Not Found', { status: 404 });

    // Prefix routes also match native paths such as /device/status. Continue to the issuer origin.
    if (!import.meta.env.DEV) return fetch(request);

    if (requestClass === 'browser-document')
      return privateNoStore(await paraglideMiddleware(request, () => fetchHandler(request)));

    if (import.meta.env.DEV && __AUTH_ORIGIN__) {
      const target = new URL(__AUTH_ORIGIN__);
      target.pathname = url.pathname;
      target.search = url.search;
      return fetch(new Request(target, request), { redirect: 'manual' });
    }

    return new Response('Not Found', { status: 404 });
  },
};

export function privateNoStore(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
