import { feedEventsBySource, type SidebarSettings } from '@rezics/client';
import { m } from '../paraglide/messages.js';

export type FeedDefinition = NonNullable<SidebarSettings['feeds']>[number];
export type SourceKind = FeedDefinition['sources'][number];
export type CollectionSource = NonNullable<FeedDefinition['collectionSources']>[number];
export type EventKind = FeedDefinition['events'][number];

export type FeedSource = {
  id: string;
  title: string;
  href: string;
  kind: 'subject' | 'realm' | 'collection';
  type?: string;
  types?: readonly string[];
  accountId?: string;
  followedAt?: string;
};

export type FeedEntry = {
  id: string;
  event: EventKind;
  title: string;
  href: string;
  at: string;
  detail?: string;
};

export type Activity = FeedEntry & { source: FeedSource };
export type Frontier = { follows?: string | null; organizations?: string | null; members?: string | null };
export type FeedPage = {
  sources: FeedSource[];
  entries: Activity[];
  next: Frontier | null;
  partial: boolean;
};

export const kinds = Object.keys(feedEventsBySource) as SourceKind[];
export const isPreset = (id: string): id is SourceKind => Object.hasOwn(feedEventsBySource, id);
export const canSelectMembers = (kind: SourceKind): kind is CollectionSource =>
  kind !== 'collections' && kind !== 'realms';
export const eventsFor = (sources: SourceKind[]): EventKind[] => [
  ...new Set(sources.flatMap((kind) => [...feedEventsBySource[kind]])),
];

export function sourceLabel(kind: SourceKind) {
  switch (kind) {
    case 'channels':
      return m.feeds_channels();
    case 'books':
      return m.rw_home_books();
    case 'authors':
      return m.feeds_authors();
    case 'studios':
      return m.feeds_studios();
    case 'games':
      return m.discover_games();
    case 'realms':
      return m.following_kind_realm();
    case 'subjects':
      return m.following_kind_subject();
    case 'collections':
      return m.following_kind_collection();
  }
}

export function eventLabel(kind: EventKind) {
  switch (kind) {
    case 'posts':
      return m.favorites_filter_posts();
    case 'replies':
      return m.search_realm_author_replies();
    case 'releases':
      return m.feeds_releases();
    case 'updates':
      return m.feeds_updates();
    case 'discussions':
      return m.favorites_filter_discussions();
    case 'collections':
      return m.feeds_collection_changes();
  }
}

export function preset(id: SourceKind): FeedDefinition {
  const title = id === 'books' ? m.feeds_book_updates() : id === 'games' ? m.feeds_game_updates() : sourceLabel(id);
  return {
    id,
    title,
    sources: [id],
    events: id === 'channels' ? ['posts'] : eventsFor([id]),
    pinned: id === 'channels',
  };
}

export function feedsFor(settings: SidebarSettings): FeedDefinition[] {
  const saved = settings.feeds ?? [];
  return [
    ...kinds.map((id) => saved.find((feed) => feed.id === id) ?? preset(id)),
    ...saved.filter((feed) => !isPreset(feed.id)),
  ];
}

export function saveDefinition(settings: SidebarSettings, id: string, next?: FeedDefinition): SidebarSettings {
  const feeds = [...(settings.feeds ?? [])];
  const index = feeds.findIndex((feed) => feed.id === id);
  if (index >= 0) feeds.splice(index, 1);
  if (next) feeds.splice(index < 0 ? feeds.length : index, 0, next);
  return { ...settings, feeds };
}

export function feedPath(id: string): `/${string}` {
  return `/feeds/${encodeURIComponent(id)}`;
}

/** Apply membership to the selected roles only. An author in a Collection need not be followed. */
export function scopedFeed(feed: FeedDefinition, members: boolean): FeedDefinition | null {
  const selected = new Set<SourceKind>(feed.collectionSources);
  const sources = feed.sources.filter((kind) => selected.has(kind) === members);
  if (!sources.length) return null;
  const allowed = eventsFor(sources);
  return { ...feed, sources, events: feed.events.filter((kind) => allowed.includes(kind)) };
}

/** Multiple follows and duplicate curated occurrences can supply the very same activity. */
export function mergePages(pages: FeedPage[]) {
  const sources = new Map<string, FeedSource>();
  const entries = new Map<string, Activity>();
  for (const page of pages) {
    for (const source of page.sources) sources.set(source.kind + ':' + source.id, source);
    for (const item of page.entries) {
      const prior = entries.get(item.id);
      if (!prior || Date.parse(item.at) > Date.parse(prior.at)) entries.set(item.id, item);
    }
  }
  return {
    sources: [...sources.values()].sort((a, b) => (b.followedAt ?? '').localeCompare(a.followedAt ?? '')),
    entries: [...entries.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id)),
    partial: pages.some((page) => page.partial),
  };
}
