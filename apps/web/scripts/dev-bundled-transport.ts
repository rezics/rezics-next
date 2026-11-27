import { promisify } from 'node:util';
import { brotliCompress, constants, deflate, gzip } from 'node:zlib';
import compression from 'compression';
import Negotiator from 'negotiator';
import type { Connect } from 'vite';

const compressionLevel = 2;
const brotli = { params: { [constants.BROTLI_PARAM_QUALITY]: compressionLevel } };
const reusedBrotli = { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } };
const options = { level: compressionLevel };
const encodeBrotli = promisify(brotliCompress);
const encodeGzip = promisify(gzip);
const encodeDeflate = promisify(deflate);

type Asset = { source: string | Uint8Array; etag?: string };
type ContentCoding = 'br' | 'gzip' | 'deflate';
type EncodedAssets = WeakMap<Asset, Map<ContentCoding, Promise<Buffer>>>;

function encodedAsset(cache: EncodedAssets, asset: Asset, coding: ContentCoding) {
  let variants = cache.get(asset);
  if (!variants) {
    variants = new Map();
    cache.set(asset, variants);
  }
  const existing = variants.get(coding);
  if (existing) return existing;
  const encode = {
    br: () => encodeBrotli(asset.source, brotli),
    gzip: () => encodeGzip(asset.source, options),
    deflate: () => encodeDeflate(asset.source, options),
  };
  const pending = encode[coding]().catch((error: unknown) => {
    variants.delete(coding);
    throw error;
  });
  variants.set(coding, pending);
  return pending;
}

const runtimeAssets = new Set([
  '/@vite/lazy',
  '/bundledDevClient.mjs',
  '/@rolldown/experimental-runtime.mjs',
  '/@tanstack-start/styles.css',
]);

/** Negotiate at the browser-facing hop after the emulator decodes the Worker response. */
export function devResponseCompression(lookup?: (path: string) => Asset | undefined): Connect.NextHandleFunction {
  const cache: EncodedAssets = new WeakMap();
  const optimized = new WeakSet<Asset>();
  const stream = compression({
    ...options,
    brotli,
    filter(request, response) {
      if (request.headers.range || response.statusCode === 206) return false;
      if (/^text\/html(?:\s*;|$)/i.test(String(response.getHeader('Content-Type')))) {
        // The document owner advertises eligible HTML with Vary: Accept-Encoding.
        return (
          request.method === 'GET' &&
          request.headers.cookie === undefined &&
          request.headers.authorization === undefined &&
          response.statusCode === 200 &&
          !response.hasHeader('Set-Cookie') &&
          String(response.getHeader('Vary'))
            .split(',')
            .some((field) => field.trim().toLowerCase() === 'accept-encoding')
        );
      }
      const path = request.url?.split('?', 1)[0] ?? '';
      return (path.startsWith('/assets/') || runtimeAssets.has(path)) && compression.filter(request, response);
    },
  }) as Connect.NextHandleFunction;
  if (!lookup) return stream;
  return (request, response, next) =>
    stream(request, response, () => {
      const path = request.url?.split('?', 1)[0];
      if (
        request.method !== 'GET' ||
        !path?.startsWith('/assets/') ||
        !/\.(?:js|css)$/.test(path) ||
        !request.headers['accept-encoding'] ||
        request.headers.range
      )
        return next();

      // Vite owns routing, conditional requests and HMR. It ends a bundled response with
      // the exact source of its current MemoryFile. A replacement gets its own variants.
      const end = response.end.bind(response);
      response.end = function (body?: unknown) {
        const asset = lookup(path.slice(1));
        if (
          arguments.length !== 1 ||
          !asset?.etag?.startsWith('W/') ||
          body !== asset.source ||
          (asset.source.length < 1024 && Buffer.byteLength(asset.source) < 1024) ||
          response.statusCode !== 200 ||
          response.headersSent ||
          response.getHeader('ETag') !== asset.etag ||
          response.hasHeader('Content-Encoding') ||
          response.hasHeader('Set-Cookie') ||
          /(?:^|,)\s*(?:no-transform|no-store|private)\b/i.test(String(response.getHeader('Cache-Control'))) ||
          !/^(?:(?:application|text)\/javascript|text\/css)(?:\s*;|$)/i.test(String(response.getHeader('Content-Type')))
        )
          return Reflect.apply(end, response, arguments);

        // compression uses negotiator's preferred-order argument for equally weighted offers.
        const offer: { encoding(available: string[], preferred: string[]): string | undefined } = new Negotiator(
          request,
        );
        const coding = offer.encoding(['br', 'gzip', 'deflate', 'identity'], ['br', 'gzip']);
        if (coding !== 'br' && coding !== 'gzip' && coding !== 'deflate') return end(asset.source);

        const reused = coding === 'br' && cache.get(asset)?.has('br');
        void encodedAsset(cache, asset, coding).then(
          (bytes) => {
            if (response.destroyed || response.writableEnded) return;
            response.setHeader('Content-Encoding', coding);
            response.setHeader('Content-Length', bytes.length);
            if (reused && !optimized.has(asset)) {
              optimized.add(asset);
              response.once('finish', () => {
                // The fast representation stays available while repeated visits justify a denser variant.
                void encodeBrotli(asset.source, reusedBrotli).then(
                  (smaller) => {
                    if (smaller.length < bytes.length) cache.get(asset)?.set('br', Promise.resolve(smaller));
                  },
                  () => undefined, // Keep serving the fast representation on encoder failure.
                );
              });
            }
            end(bytes);
          },
          () => {
            if (!response.destroyed && !response.writableEnded) end(asset.source);
          },
        );
        return response;
      };
      next();
    });
}
