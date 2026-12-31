import { byteRange, matchesIfNoneMatch, matchesIfRange } from './conditions.ts';
import { manuscriptMediaFromUrl, type ManuscriptMediaSelection } from './manuscript.ts';
import { parseKnowledgeMediaQuery, type KnowledgeMediaSelection } from '@rezics/definitions/knowledge-media';
import { viewerCredential } from '../session/request.ts';
import { authorizeDownload, dependencyUnavailable, mediaClient, notFound, problem, problemResponse } from './kernel.ts';
import type { MediaEnv } from './index.ts';
import { validVariant } from './cover-src.ts';
import { localMediaStorage, verifiedMediaBody, type LocalMediaBindings } from './storage.ts';

export { validVariant };

function extension(type: string): string {
  const extensions: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/avif': 'avif',
    'image/svg+xml': 'svg',
    'image/bmp': 'bmp',
    'image/tiff': 'tif',
    'image/x-icon': 'ico',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'audio/mpeg': 'mp3',
    'audio/ogg': 'ogg',
    'application/pdf': 'pdf',
    'application/octet-stream': 'bin',
    'text/plain': 'txt',
  };
  return extensions[type] ?? 'bin';
}

function mediaHeaders(headers: Headers, mediaType: string, disposition: string) {
  headers.set('content-type', mediaType);
  headers.set('content-disposition', disposition);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('content-security-policy', "default-src 'none'; sandbox");
}

/** Review has already admitted an exact unpublished derivative. Never substitute the original or another width. */
export async function privateWebp(
  bindings: Partial<LocalMediaBindings & { MEDIA: Pick<R2Bucket, 'get'> }>,
  decision: { key: string; byteCount: number; sha256: string; mediaType: 'image/webp' },
) {
  const variant = /^m\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(webp-[0-9]{1,4})$/.exec(
    decision.key,
  )?.[1];
  if (!variant || !validVariant(variant)) throw dependencyUnavailable();
  let storage: Pick<MediaEnv['MEDIA'], 'get'> | undefined = bindings.MEDIA;
  if (bindings.LOCAL_MEDIA_ORIGIN && bindings.LOCAL_MEDIA_TOKEN) {
    const origin = new URL(bindings.LOCAL_MEDIA_ORIGIN);
    if (origin.origin !== bindings.LOCAL_MEDIA_ORIGIN || origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1')
      throw dependencyUnavailable(503);
    storage = localMediaStorage({
      LOCAL_MEDIA_ORIGIN: bindings.LOCAL_MEDIA_ORIGIN,
      LOCAL_MEDIA_TOKEN: bindings.LOCAL_MEDIA_TOKEN,
    });
  }
  if (!storage) throw dependencyUnavailable(503);
  const object = await storage.get(decision.key, {});
  if (!object) throw notFound();
  const body = await verifiedMediaBody(object, decision);
  if (!body) throw dependencyUnavailable();
  const headers = new Headers({
    'cache-control': 'private, no-store, no-transform',
    'content-length': String(decision.byteCount),
    'referrer-policy': 'no-referrer',
  });
  mediaHeaders(headers, decision.mediaType, 'inline; filename="cover.webp"');
  return new Response(body, { headers });
}

export async function download(request: Request, id: string, variant: string, env: MediaEnv): Promise<Response> {
  const source = new URL(request.url).searchParams;
  const query: Record<string, string> = {};
  for (const key of [
    'knowledgeRepresentation',
    'knowledgeDocumentId',
    'knowledgeRevisionId',
    'knowledgeSourceSha256',
    'knowledgePublicationId',
  ]) {
    const values = source.getAll(key);
    if (values.length > 1) throw notFound();
    if (values.length === 1) query[key] = values[0]!;
  }
  let knowledge: KnowledgeMediaSelection | undefined;
  let manuscript: ManuscriptMediaSelection | undefined;
  try {
    knowledge = parseKnowledgeMediaQuery(query);
    manuscript = manuscriptMediaFromUrl(source);
    if (knowledge && manuscript) throw notFound();
  } catch {
    throw notFound();
  }
  const decision = await authorizeDownload(
    mediaClient(env.KERNEL_ORIGIN),
    id,
    variant,
    viewerCredential(request),
    knowledge,
    manuscript,
  );
  if (decision.allowed !== true) throw notFound();
  const etag = `"${decision.sha256}"`;
  const headers = new Headers({ etag, 'cache-control': decision.cacheControl });
  if (matchesIfNoneMatch(request.headers.get('if-none-match'), etag))
    return new Response(null, { status: 304, headers });

  const metadata = await env.MEDIA.head(decision.key);
  if (!metadata) throw notFound();
  const rangeHeader = request.method === 'GET' ? request.headers.get('range') : null;
  const ifRange = request.headers.get('if-range');
  const range =
    rangeHeader !== null && (ifRange === null || matchesIfRange(ifRange, etag))
      ? byteRange(rangeHeader, metadata.size)
      : undefined;
  if (range === 'unsatisfiable') {
    const response = problemResponse(problem(416, 'invalid_request', 'Invalid Request'));
    response.headers.set('content-range', `bytes */${metadata.size}`);
    response.headers.set('etag', etag);
    response.headers.set('cache-control', decision.cacheControl);
    return new Response(request.method === 'HEAD' ? null : response.body, response);
  }
  headers.set('content-length', String(range?.length ?? metadata.size));
  headers.set('accept-ranges', 'bytes');
  mediaHeaders(
    headers,
    decision.mediaType,
    `${variant === 'original' ? 'attachment' : 'inline'}; filename="${id}-${variant}.${extension(decision.mediaType)}"`,
  );
  if (range) headers.set('content-range', `bytes ${range.offset}-${range.offset + range.length - 1}/${metadata.size}`);
  let body: ReadableStream | null = null;
  if (request.method !== 'HEAD') {
    const object = await env.MEDIA.get(decision.key, range ? { range } : {});
    if (!object) throw notFound();
    body = object.body;
    // Use the actual stored object's size, never the declared byte count.
    headers.set('content-length', String(object.range && 'length' in object.range ? object.range.length : object.size));
  }
  return new Response(body, { status: range ? 206 : 200, headers });
}
