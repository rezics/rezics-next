import type { SessionEnv } from './client';
import { readSessionIdentity } from './state';

export const desktopBookDownloadViewerPath = '/_desktop/book-download-viewer';

/** The native host binds a local library to the same session as its hosted Website. */
export async function desktopBookDownloadViewer(request: Request, env: Partial<SessionEnv>): Promise<Response> {
  const headers = new Headers({ 'cache-control': 'private, no-store' });
  if (request.method !== 'GET') {
    headers.set('allow', 'GET');
    return new Response(null, { status: 405, headers });
  }
  if (new URL(request.url).search) return new Response(null, { status: 404, headers });
  const identity = await readSessionIdentity(request, env);
  if (identity.state === 'unavailable' || (identity.state === 'signed-in' && !identity.subject))
    return new Response(null, { status: 503, headers });
  headers.set('x-rezics-book-download-viewer', '1');
  return Response.json(
    identity.state === 'signed-in' ? { state: 'signed-in', subject: identity.subject } : { state: 'signed-out' },
    { headers },
  );
}
