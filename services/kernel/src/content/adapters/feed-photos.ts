import type { Actor } from '../../request/access.ts';
import type { FeedPhotoRead } from '../feed-post-photos.ts';
import { readDocumentMediaPresentations } from '../media-presentation.ts';
import { contentNow } from './bind.ts';
import type { FeedDependencies } from './feed-capabilities.ts';

/** All optional chunks share half the time left at first use. Keep the rest for final disclosure. */
export function createFeedPhotoRead(
  deps: Pick<FeedDependencies, 'pool' | 'contentAccess' | 'routeKey' | 'clock'> &
    Partial<Pick<FeedDependencies, 'deadlineNow'>>,
  actor: Actor,
  deadline: number,
): FeedPhotoRead {
  const content = { ...deps, access: deps.contentAccess };
  let mediaDeadline: number | undefined;
  return (ids) => {
    const now = (deps.deadlineNow ?? contentNow)();
    mediaDeadline ??= now + Math.max(0, Math.floor((deadline - now) / 2));
    if (now >= mediaDeadline) return Promise.resolve({ images: [] });
    return readDocumentMediaPresentations(content, actor, ids, { deadline: mediaDeadline, routeKey: deps.routeKey });
  };
}
