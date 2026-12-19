import type { KernelClient } from '@rezics/client';
import { isPublicationScopeId } from '../../threads/publication-scope';
import { COMMUNITY_CURSOR_LIMIT, COMMUNITY_PAGE_LIMIT, composedCommunityRegion } from './subject-community';

export const connectDiscussionsPath = '/api/connect/discussions';

// A public, one-page view of the existing Subject reader. Never take a source URL, clip or viewer credential.
export async function connectDiscussions(request: Request, anonymous: () => KernelClient) {
  const headers = { 'cache-control': 'private, no-store' };
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, allow: 'GET' } });
  const params = new URL(request.url).searchParams;
  const id = params.get('subject'),
    place = params.get('place'),
    cursor = params.get('cursor');
  if (
    !isPublicationScopeId(id) ||
    !isPublicationScopeId(place) ||
    (cursor !== null && (!cursor || cursor.length > COMMUNITY_CURSOR_LIMIT)) ||
    [...params.keys()].some((key) => !['subject', 'place', 'cursor'].includes(key) || params.getAll(key).length !== 1)
  )
    return new Response(null, { status: 400, headers });
  try {
    const limit = COMMUNITY_PAGE_LIMIT;
    const continuation = cursor ? { cursor } : {};
    const result = await anonymous()
      .subjects({ id })
      .threads.get({
        query: { place, kind: 'discussion', limit: String(limit), ...continuation },
        fetch: { signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]), cache: 'no-store' },
      });
    const region = composedCommunityRegion(
      { status: result.status, body: result.error ? result.error.value : result.data },
      { kind: 'subjectThreads', id, place, threadKind: 'discussion', limit, ...continuation },
    );
    if (region.state !== 'ready')
      return new Response(null, { status: region.state === 'expired' ? 409 : 404, headers });
    const entries = region.threads.map((thread) => ({
      id: thread.id,
      title: thread.title,
      summary: thread.nativeCard && !thread.nativeCard.presentation ? '' : thread.summary,
    }));
    return Response.json({ subject: id, place, entries, next: region.next }, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
