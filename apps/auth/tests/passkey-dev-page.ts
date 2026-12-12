import { createHash, X509Certificate } from 'node:crypto';
import { chromium, type Browser, type BrowserContext } from 'playwright';
import {
  startNativeAuthIssuerProxy,
  type NativeAuthIssuerProxy,
} from '../../web/tests/native/native-auth-security-fixture';
import { authDevSite, type AuthIssuer } from './auth-dev-site';

/** Keep Chromium on the pinned HTTPS relying party while the issuer and Vite bind separate loopback ports. */
export function passkeyDevSite(issuer: AuthIssuer) {
  const dev = authDevSite(issuer, {
    readyPath: '/security',
    env: { REZICS_TEST_RUNTIME: '1', AUTH_SECURITY_SCOPE_CONFIGURATION: 'native-no-catalogue' },
  });
  let proxy: NativeAuthIssuerProxy | undefined;

  async function start() {
    proxy = await startNativeAuthIssuerProxy();
    const origin = proxy.origin;
    proxy.setUpstream(await dev.site({ REZICS_AUTH_TEST_PAGE_ORIGIN: origin }));
    const certificateKey = new X509Certificate(proxy.webTls.certificate).publicKey.export({
      type: 'spki',
      format: 'der',
    });
    const pin = createHash('sha256').update(certificateKey).digest('base64');
    const browser = await chromium.launch({
      args: [
        '--no-proxy-server',
        `--host-resolver-rules=MAP ${new URL(origin).hostname} 127.0.0.1`,
        `--ignore-certificate-errors-spki-list=${pin}`,
      ],
    });
    return { origin, browser };
  }

  return { start, close: (browser?: Browser) => dev.close(browser, proxy) };
}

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
