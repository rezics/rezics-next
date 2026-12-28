import type { FeedPage as InstalledFeedPage, KernelClient } from '@rezics/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';

/** Home reads consume the installed, owner-composed Content response contract. */
export type FeedPage = InstalledFeedPage;
export type FeedItem = FeedPage['feedItems'][number];
export type FeedStream = 'home' | 'following';
export type FeedInput = {
  stream: FeedStream;
  /** Local identity only. Explicit phrases never enter history, query keys or saved places. */
  profile?: string;
  cursor?: string;
  kind?: string;
  realmId?: string;
  ratingQuestionId?: string;
};
export type FeedFailure = 'request' | 'auth' | 'denied' | 'closed' | 'cursor' | 'deadline' | 'unavailable';
export type HomeFeedResult = { state: 'ready'; page: FeedPage } | { state: FeedFailure | 'loading'; code: string };
export const HOME_FEED_LIMIT = 20;

function failure(status: number, value: unknown): HomeFeedResult {
  const code =
    value && typeof value === 'object' && 'code' in value && typeof value.code === 'string'
      ? value.code
      : 'dependency_unavailable';
  if (code === 'platform_closed') return { state: 'closed', code };
  if (status === 401) return { state: 'auth', code };
  if (status === 403) return { state: 'denied', code };
  if (status === 404 || status === 410) return { state: 'unavailable', code: 'not_found' };
  if (['invalid_cursor', 'stale_cursor', 'search_restart_required'].includes(code)) return { state: 'cursor', code };
  if (status === 400 || status === 422) return { state: 'request', code };
  return { state: code === 'deadline_exceeded' ? 'deadline' : 'unavailable', code };
}

/** One native read carries ordered rows, owner summaries and the original signed frontier. */
export async function readHomeFeedPage(
  client: KernelClient,
  input: FeedInput = { stream: 'home' },
  authorization?: string,
  signal?: AbortSignal,
  focus?: string,
): Promise<HomeFeedResult> {
  try {
    const { profile: _profile, ...selection } = input;
    const explore = authorization && input.stream === 'home';
    const result = await client.feedItems.get({
      query: {
        ...selection,
        limit: HOME_FEED_LIMIT,
        ...(explore && { mix: 'explore' as const }),
        ...(explore && focus && { focus }),
      },
      ...(authorization ? { headers: { authorization } } : {}),
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    if (result.status !== 200 || result.error || !result.data) return failure(result.status, result.error?.value);
    const page = result.data;
    // A malformed or incorrectly scoped response must not expose private rows in a public page.
    if (
      !Array.isArray(page.feedItems) ||
      page.feedItems.length > HOME_FEED_LIMIT ||
      (!authorization &&
        (page.viewerPersonalActions !== undefined ||
          Object.hasOwn(page, 'viewerFollows') ||
          page.sources.following !== 'not_requested' ||
          page.sources.continue !== 'not_requested' ||
          page.feedItems.some((item) => {
            if (item.source !== 'discovery') return true;
            const summary = item.summary;
            if ('viewerReaction' in summary && summary.viewerReaction != null) return true;
            // Reject private advice in public reads.
            if ('reactionAdvice' in summary) {
              const advice = summary.reactionAdvice;
              if (advice && typeof advice === 'object' && 'state' in advice && advice.state === 'current') return true;
            }
            if ('subjectReactions' in summary) {
              const projection = summary.subjectReactions;
              if (projection && typeof projection === 'object' && 'viewer' in projection) {
                const viewer = projection.viewer;
                if (viewer && typeof viewer === 'object' && 'state' in viewer && viewer.state === 'available')
                  return true;
              }
            }
            return false;
          })))
    )
      return { state: 'unavailable', code: 'invalid_feed_response' };
    return { state: 'ready', page };
  } catch (error) {
    return {
      state: isPlatformClosedError(error) ? 'closed' : 'unavailable',
      code: isPlatformClosedError(error) ? 'platform_closed' : 'dependency_unavailable',
    };
  }
}

/** Public loader and browser continuation deliberately never inspect a session. */
export function loadPublicHomeFeed(
  client: KernelClient,
  cursor?: string,
  kind?: string,
  signal?: AbortSignal,
  selection: Pick<FeedInput, 'realmId' | 'ratingQuestionId'> = {},
) {
  return readHomeFeedPage(
    client,
    {
      ...selection,
      stream: 'home',
      ...(cursor === undefined ? {} : { cursor }),
      ...(kind === undefined ? {} : { kind }),
    },
    undefined,
    signal,
  );
}

/** Session authority, including rotation, selects a fresh private window before rendering any prior rows. */
export function homeFeedViewer(session: { state: string; subject?: string | null; csrfToken: string | null }) {
  return session.state === 'signed-in' && session.subject && session.csrfToken
    ? { subject: session.subject, scope: `${session.subject}:${session.csrfToken}` }
    : null;
}
