import type { BrowserContext } from 'playwright';

/** The test issuer forwards HTTP only. Keep the Vite live-reload client from replacing a mounted page. */
export async function openPasskeyPage(context: BrowserContext, issuer: string) {
  const page = await context.newPage();
  const socketOrigin = new URL(issuer);
  socketOrigin.protocol = 'wss:';
  await page.routeWebSocket(
    (url) => url.origin === socketOrigin.origin && url.pathname === '/' && url.searchParams.has('token'),
    (socket) => socket.send(JSON.stringify({ type: 'connected' })),
  );
  return page;
}
