import { checkServerIdentity } from 'node:tls';

const origin = process.env.NATIVE_MEDIA_STORAGE_ORIGIN;
const token = process.env.NATIVE_MEDIA_STORAGE_TOKEN;
const endpoint = process.env.CONTENT_R2_ENDPOINT;
if (!origin || !token || !endpoint) throw new Error('Native media storage bridge configuration is missing');

// The durable worker has no browser CONNECT mapping. Dial the stack's listener
// directly, keeping its named authority for HTTP, SNI and certificate verification.
const { host, port, protocol } = new URL(origin);
const website = process.env.NATIVE_WEB_TEST_HOST;
const ca = process.env.NATIVE_WEB_TEST_TLS_CERT;
const transport: BunFetchRequestInit = { proxy: false, redirect: 'manual' };
if (!port || port === '0') throw new Error('Native media storage requires the fixture port');
if (website || ca) {
  if (website !== 'web.native.rezics.com' || !ca || origin !== `https://${website}:${port}`)
    throw new Error('Native media storage requires the HTTPS website fixture');
  transport.tls = {
    ca,
    serverName: website,
    rejectUnauthorized: true,
    checkServerIdentity: (_, peer) => checkServerIdentity(website, peer),
  };
} else if (origin !== `http://127.0.0.1:${port}`) {
  throw new Error('Native media storage requires a loopback HTTP fixture');
}
const loopback = `${protocol}//127.0.0.1:${port}`;

const workerFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const sourceUrl = input instanceof Request ? input.url : String(input);
  const source = new URL(sourceUrl);
  if (!source.hostname.endsWith('.r2.cloudflarestorage.com')) return workerFetch(input, init);
  if (source.origin !== endpoint) return Promise.reject(new Error('Unexpected native media storage endpoint'));
  const request = input instanceof Request ? input : new Request(input, init);
  const target = new URL(`/_native/media-storage${source.pathname}${source.search}`, loopback);
  const forwarded = new Request(target, request);
  forwarded.headers.set('host', host);
  forwarded.headers.set('x-native-media-storage-key', token);
  return workerFetch(forwarded, { ...transport, signal: request.signal });
}) as typeof fetch;
