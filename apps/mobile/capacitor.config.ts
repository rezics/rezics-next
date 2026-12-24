import type { CapacitorConfig } from '@capacitor/cli';

function debugWebOrigin(input: string | undefined): string {
  if (!input) throw new Error('Set REZICS_MOBILE_WEB_ORIGIN to the exact hosted apps/web origin.');
  const url = new URL(input);
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('The Web host must be an HTTPS origin or a local Android test origin.');
  }
  return url.origin;
}

export default {
  appId: 'com.rezics.mobile',
  appName: 'REZICS',
  webDir: '.temp/native-assets',
  server: {
    // Capacitor's hosted mode is for this private debug app.
    url: debugWebOrigin(process.env.REZICS_MOBILE_WEB_ORIGIN),
    errorPath: 'index.html',
  },
} satisfies CapacitorConfig;
