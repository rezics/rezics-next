import { byteRange, matchesIfNoneMatch, matchesIfRange } from './conditions.ts';
import { manuscriptMediaFromUrl, type ManuscriptMediaSelection } from './manuscript.ts';
import { parseKnowledgeMediaQuery, type KnowledgeMediaSelection } from '@rezics/definitions/knowledge-media';
import { viewerCredential } from '../session/request.ts';
import { authorizeDownload, mediaClient, notFound, problem, problemResponse } from './kernel.ts';
import type { MediaEnv } from './index.ts';

export { validVariant } from './cover-src.ts';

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
  headers.set('content-type', decision.mediaType);
  headers.set('content-length', String(range?.length ?? metadata.size));
  headers.set('accept-ranges', 'bytes');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('content-security-policy', "default-src 'none'; sandbox");
  headers.set(
    'content-disposition',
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
