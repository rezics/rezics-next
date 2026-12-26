import { feedEventsBySource, type SidebarSettings } from './kernel/access/sidebar-settings.ts';

type Section = SidebarSettings['sections'][number];
type Source = NonNullable<SidebarSettings['feeds']>[number];
type Pin =
  | Source
  | NonNullable<SidebarSettings['feedMixes']>[number]
  | NonNullable<SidebarSettings['topicFeeds']>[number]
  | NonNullable<SidebarSettings['zoneFeeds']>[number]
  | NonNullable<SidebarSettings['searchFeeds']>[number];

export const sidebarPinLimit = 24;

export const defaultSidebar: SidebarSettings = {
  sections: [
    'feed:channels',
    'zones',
    'realms',
    'collections',
    'subjects',
    'favorites',
    'recent',
    'updates',
    'owned',
    'joined',
  ].map((id) => ({
    id,
    visible: id === 'zones' || id === 'realms' || id === 'feed:channels',
    collapsed: id === 'feed:channels',
    limit: 6,
    items: [],
  })),
  favorites: [],
  hidden: [],
  directories: {},
};

export function sourcePreset(id: keyof typeof feedEventsBySource, title: string): Source {
  return {
    id,
    title,
    sources: [id],
    events: id === 'channels' ? ['posts'] : [...feedEventsBySource[id]],
    pinned: id === 'channels' || id === 'realms',
  };
}

// Existing subscription directories represent only the complete, unqualified source of that kind.
export function placement(feed: Pin) {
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

/** Pin membership lives in the feed. The layout owns only order and presentation. */
export function arrangeSources(sections: readonly Section[], feeds: ReadonlyMap<string, Pin>) {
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

/** Personal links hold a site path. Query strings and fragments can carry private state. */
export function isSidebarPath(path: string): path is `/${string}` {
  return (
    /^\/(?!\/)[^?#\\\s\u0000-\u001f\u007f]*$/u.test(path) &&
    !/%(?:2f|5c|2e|00|0a|0d)/i.test(path) &&
    !path.split('/').some((part) => part === '.' || part === '..')
  );
}
