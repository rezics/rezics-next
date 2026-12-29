import { locales } from '../paraglide/runtime.js';
import {
  bookPosterSize,
  shareCardId,
  shareCardSize,
  type ShareCardFormat,
  type ShareCardPage,
  type ShareCardProjection,
  type ShareCardTarget,
} from './share-card-projection';

export const shareCardPngLimit = 4 * 1024 * 1024;

/** Only locale, identity and the fixed format select content. */
export function shareCardTarget(request: Request): (ShareCardTarget & { format: ShareCardFormat }) | undefined {
  const match = /^\/([^/]+)\/cards\/([^/.]+)(\.poster)?\.png$/.exec(new URL(request.url).pathname);
  const locale = locales.find((locale) => locale === match?.[1]);
  if (locale && match?.[2] && shareCardId.test(match[2]))
    return { locale, id: match[2], format: match[3] ? 'poster' : 'link' };
}

export function shareCardDimensions(format: ShareCardFormat) {
  return format === 'poster' ? bookPosterSize : shareCardSize;
}

export type ShareCardOutput = 'image/png' | 'image/svg+xml';
export type ShareCardRenderer = (
  page: ShareCardPage,
  format: ShareCardFormat,
  output: ShareCardOutput,
) => Promise<Uint8Array<ArrayBuffer>>;

function pngDimensions(bytes: Uint8Array, format: ShareCardFormat): boolean {
  if (bytes.byteLength < 24 || bytes.byteLength > shareCardPngLimit) return false;
  if (![137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82].every((byte, i) => bytes[i] === byte))
    return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { width, height } = shareCardDimensions(format);
  return view.getUint32(16) === width && view.getUint32(20) === height;
}

export async function shareCardResponse(
  request: Request,
  source: {
    read: (target: ShareCardTarget) => Promise<ShareCardProjection>;
    render: ShareCardRenderer;
  },
): Promise<Response> {
  const headers = new Headers({ 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
  const failure = (status: number) =>
    new Response(request.method === 'HEAD' ? null : status === 404 ? 'Not found' : 'Service unavailable', {
      status,
      headers,
    });
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    headers.set('allow', 'GET, HEAD');
    return new Response(null, { status: 405, headers });
  }
  const image = shareCardTarget(request);
  if (!image) return failure(404);
  const { id, locale, format } = image;
  if (format === 'poster') {
    headers.set('x-robots-tag', 'noindex');
    headers.set('vary', 'Accept');
  }
  // Only an explicit SVG request opts into browser rasterization. Normal image Accept lists still get PNG.
  const output =
    format === 'poster' && request.headers.get('accept') === 'image/svg+xml' ? 'image/svg+xml' : 'image/png';
  try {
    const result = await source.read({ id, locale });
    if (result.kind !== 'ready') return failure(result.kind === 'missing' ? 404 : 503);
    if (result.page.id !== id || result.page.locale !== locale) return failure(503);
    if (format === 'poster' && (!result.page.book || result.page.book.edition)) return failure(404);
    // HEAD still rechecks disclosure. No page, title, image, ETag or 304 cache survives a request.
    const bytes = request.method === 'HEAD' ? null : await source.render(result.page, format, output);
    if (output === 'image/svg+xml') {
      // Allow for the embedded cover's base64 expansion and text outlines. Never serve an active SVG document.
      if (bytes && (!bytes.byteLength || bytes.byteLength > 8 * 1024 * 1024)) return failure(503);
      headers.set('content-disposition', 'attachment; filename="poster.svg"');
      headers.set('content-security-policy', "sandbox; default-src 'none'; img-src data:");
    } else if (bytes && !pngDimensions(bytes, format)) return failure(503);
    headers.set('content-type', output);
    return new Response(bytes, { headers });
  } catch {
    return failure(503);
  }
}
