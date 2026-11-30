import { isPageCacheRequest } from '../security/page-cache';

function acceptedDocumentEncoding(offer: string): string | undefined {
  const weights = new Map<string, number>();
  for (const entry of offer.toLowerCase().split(',')) {
    const match = /^\s*(br|gzip|identity|\*)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/.exec(entry);
    if (match) weights.set(match[1]!, Number(match[2] ?? 1));
  }
  const quality = (encoding: string) => weights.get(encoding) ?? weights.get('*') ?? 0;
  const best = quality('br') >= quality('gzip') ? 'br' : 'gzip';
  return quality(best) > 0 && quality(best) >= (weights.get('identity') ?? 0) ? best : undefined;
}

/** Vary eligible documents at either transport. Workerd applies its own outgoing content coding. */
export function encodePublicDocument(
  request: Request,
  response: Response,
  transport: 'worker' | 'proxy' = 'worker',
): Response {
  if (
    !isPageCacheRequest(request) ||
    response.headers.has('content-encoding') ||
    response.headers.has('set-cookie') ||
    /(?:^|,)\s*no-transform\s*(?:,|$)/i.test(response.headers.get('cache-control') ?? '') ||
    (response.status !== 304 &&
      (response.status !== 200 ||
        !response.body ||
        !/^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')))
  )
    return response;

  const headers = new Headers(response.headers);
  const vary = (headers.get('vary') ?? '')
    .toLowerCase()
    .split(',')
    .map((field) => field.trim());
  if (!vary.includes('*') && !vary.includes('accept-encoding')) headers.append('vary', 'Accept-Encoding');
  if (transport === 'worker' && response.status !== 304) {
    const originalOffer = (request as Request & { cf?: { clientAcceptEncoding?: string } }).cf?.clientAcceptEncoding;
    const encoding = acceptedDocumentEncoding(originalOffer ?? request.headers.get('accept-encoding') ?? '');
    if (encoding) {
      headers.set('content-encoding', encoding);
      headers.delete('content-length');
    }
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
