import { isCollectionTarget } from '@rezics/operations/resource';
import { siteLink } from '../../paths/site-link';
import { postFromLink } from '../../threads/post-link';
import { threadLocation } from '../../threads/thread-href';
import type { ReadingTarget } from './reading-schedule';

/** Resolve a pasted destination locally. Never retain the title slug, private return state or cursor. */
export function readingDiscussion(input: string, origin: string): ReadingTarget['discussion'] {
  const link = siteLink(input, origin);
  if (!link || link.parts[0] !== 'threads' || link.parts.length > 3) return;
  const thread = link.parts[1]?.toLowerCase();
  if (!thread || !isCollectionTarget({ family: 'thread', id: thread })) return;
  if (!link.search.has('post') && !link.hash.startsWith('#post-')) return { thread };
  const post = postFromLink(input, origin);
  if (post) return { thread, post };
}

export function discussionHref(discussion: NonNullable<ReadingTarget['discussion']>, locale: string) {
  return threadLocation(locale, { id: discussion.thread }, undefined, discussion.post);
}
