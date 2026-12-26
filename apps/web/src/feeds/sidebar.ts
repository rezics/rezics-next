import type { SidebarSettings } from '@rezics/client';
import { feedsFor, type PinnableFeed } from './model';

type Section = SidebarSettings['sections'][number];

// One source selection can drive a full activity timeline and a compact Sources list.
// The native follow directory is equivalent only for the entire, unqualified kind.
function placement(feed: PinnableFeed) {
  if (
    'sources' in feed &&
    !feed.collectionId &&
    feed.sources.length === 1 &&
    feed.sources[0] === feed.id &&
    ['realms', 'subjects', 'collections'].includes(feed.id)
  )
    return feed.id;
  return 'feed:' + feed.id;
}

export function sidebarFeeds(settings: SidebarSettings) {
  const feeds: PinnableFeed[] = [
    ...feedsFor(settings),
    ...(settings.feedMixes ?? []),
    ...(settings.topicFeeds ?? []),
    ...(settings.searchFeeds ?? []),
  ];
  return new Map(feeds.map((feed) => [placement(feed), feed]));
}

/** Pin membership lives in the feed. The layout owns only order and presentation. */
export function arrangeSources(sections: Section[], feeds: Map<string, PinnableFeed>) {
  const result: Section[] = [];
  const remaining = new Map(feeds);
  for (const section of sections) {
    const feed = remaining.get(section.id);
    if (feed) {
      result.push({ ...section, visible: !!feed.pinned });
      remaining.delete(section.id);
    } else if (!section.id.startsWith('feed:')) result.push(section);
  }
  for (const [id, feed] of remaining) {
    if (feed.pinned) result.push({ id, visible: true, collapsed: true, limit: 6, items: [] });
  }
  return result;
}
