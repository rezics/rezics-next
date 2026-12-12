/** Keep the preload bridge on the app origin. A process reusing Vite's port cannot supply a page. */
export function liveRenderer(session: string) {
  const match = /^([0-9]{5}):([a-f0-9]{48}):([a-f0-9]{48})$/u.exec(session);
  if (!match || Number(match[1]) < 32000 || Number(match[1]) >= 49000)
    throw new Error('Invalid Launcher development session.');
  const base = 'http://127.0.0.1:' + match[1];
  return async (url: URL) => {
    try {
      const response = await fetch(base + url.pathname + url.search, {
        headers: { 'x-launcher-session': match[2]!, accept: url.pathname === '/' ? 'text/html' : '*/*' },
        redirect: 'error',
      });
      if (response.headers.get('x-launcher-proof') === match[3]) {
        const headers = new Headers({ 'cache-control': 'no-store' });
        const contentType = response.headers.get('content-type');
        if (contentType) headers.set('content-type', contentType);
        return new Response(response.body, { status: response.status, headers });
      }
      await response.body?.cancel();
    } catch {
      // The dev server may be restarting. Never navigate to an arbitrary loopback page.
    }
    return new Response('Restart the Launcher development server.', { status: 503 });
  };
}
