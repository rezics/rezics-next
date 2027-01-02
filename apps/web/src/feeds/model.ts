import { sourcePreset, feedEventsBySource, type SidebarSettings } from '@rezics/client';
import { m } from '../paraglide/messages.js';

export type FeedDefinition = NonNullable<SidebarSettings['feeds']>[number];
export type FeedMix = NonNullable<SidebarSettings['feedMixes']>[number];
export type PinnableFeed =
  | FeedDefinition
  | FeedMix
  | NonNullable<SidebarSettings['topicFeeds']>[number]
  | NonNullable<SidebarSettings['zoneFeeds']>[number]
  | NonNullable<SidebarSettings['searchFeeds']>[number];
export type SourceKind = FeedDefinition['sources'][number];
export type CollectionSource = NonNullable<FeedDefinition['collectionSources']>[number];
export type EventKind = FeedDefinition['events'][number];

type Credit = 'author' | 'publisher' | 'developer';

export type DiscussionPublication = {
  place: string;
  realmId?: string;
  author?: string;
  delegated?: true;
  approved?: { field: string; choice: string };
};

export type FeedSource = {
  publication?: DiscussionPublication;
  roles?: SourceKind[];
  credits?: Credit[];
  id: string;
  title: string;
  href: string;
  kind: 'subject' | 'realm' | 'collection';
  type?: string;
  types?: readonly string[];
  accountId?: string;
  followedAt?: string;
  via?: ('following' | 'collection')[];
};

export type FeedEntry = {
  publication?: DiscussionPublication;
  id: string;
  event: EventKind;
  title: string;
  href: string;
  at: string;
  detail?: string;
  chapter?: { language: string | null; publication: string; book: string };
  bookRelease?: { kind: 'book' | 'series' } | { kind: 'edition'; format?: string };
  credits?: Credit[];
};

export type Activity = Omit<FeedEntry, 'credits' | 'publication'> & { source: FeedSource; also?: FeedSource[] };
// Reopen the same source and link page before using a publication cursor. No titles or links survive a visit.
export type BookPosition = {
  source: string;
  links: string | null;
  catalogues: { subject: string; cursor: string }[];
};
export type GamePosition = {
  source: string;
  versions: string | null;
  addons: string | null;
};
export type Frontier = {
  follows?: string | null;
  organizations?: string | null;
  members?: string | null;
  books?: BookPosition[];
  games?: GamePosition[];
};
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
      return m.feeds_books();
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
  return sourcePreset(id, title);
}

export function feedLimitReached(settings: SidebarSettings) {
  return (
    (settings.feeds?.length ?? 0) +
      (settings.feedMixes?.length ?? 0) +
      (settings.topicFeeds?.length ?? 0) +
      (settings.zoneFeeds?.length ?? 0) +
      (settings.searchFeeds?.length ?? 0) >=
    32
  );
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
  const updated = { ...settings, feeds };
  return next ? updated : removeFeedPreferences(updated, id, !isPreset(id));
}

export function toggleFeedPin(settings: SidebarSettings, feed: PinnableFeed): SidebarSettings {
  const toggle = <T extends PinnableFeed>(item: T) => (item.id === feed.id ? { ...item, pinned: !item.pinned } : item);
  if ('query' in feed) return { ...settings, searchFeeds: (settings.searchFeeds ?? []).map(toggle) };
  if ('terms' in feed) return { ...settings, topicFeeds: (settings.topicFeeds ?? []).map(toggle) };
  if ('zone' in feed) return { ...settings, zoneFeeds: (settings.zoneFeeds ?? []).map(toggle) };
  if ('stream' in feed) return { ...settings, feedMixes: (settings.feedMixes ?? []).map(toggle) };
  return saveDefinition(settings, feed.id, toggle(feed));
}

export function removeBookShelfPin(settings: SidebarSettings, id: string): SidebarSettings {
  if (!settings.bookShelfPins?.includes(id)) return settings;
  const next: SidebarSettings = { ...settings, bookShelfPins: settings.bookShelfPins.filter((key) => key !== id) };
  if (!next.bookShelfPins?.length) delete next.bookShelfPins;
  return next;
}

export function removeFeedPreferences(settings: SidebarSettings, id: string, removeTab = true): SidebarSettings {
  const next = { ...settings };
  if (next.feedTuning) next.feedTuning = next.feedTuning.filter((rule) => rule.id !== id);
  if (removeTab && next.feedTabs) {
    next.feedTabs = next.feedTabs.filter((tab) => tab !== id);
    if (!next.feedTabs.length) delete next.feedTabs;
  }
  return next;
}

// Only the tab ID crosses routes. Home resolves it against the current account and consumes the fragment.
export function homeFeedTabLink(locale: string, id: string) {
  const hash = 'feed=' + encodeURIComponent(id);
  return { path: '/' as const, hash, href: `/${locale}#${hash}` };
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

function addSource(sources: Map<string, FeedSource>, source: FeedSource) {
  const key = source.kind + ':' + source.id;
  const prior = sources.get(key);
  if (!prior) {
    sources.set(key, source);
    return;
  }
  const roles = new Set([...(prior.roles ?? []), ...(source.roles ?? [])]);
  const via = new Set([...(prior.via ?? []), ...(source.via ?? [])]);
  const credits = new Set([...(prior.credits ?? []), ...(source.credits ?? [])]);
  sources.set(key, {
    ...prior,
    ...(roles.size ? { roles: [...roles] } : {}),
    ...(via.size ? { via: [...via] } : {}),
    ...(credits.size ? { credits: [...credits] } : {}),
  });
}

/** Deduplicate the event, retaining its actual paths independently of the wider source directory. */
export function mergePages(pages: FeedPage[]) {
  const sources = new Map<string, FeedSource>();
  const entries = new Map<string, { latest: Activity; paths: Map<string, FeedSource> }>();
  for (const page of pages) {
    for (const source of page.sources) addSource(sources, source);
    for (const item of page.entries) {
      const match = entries.get(item.id) ?? { latest: item, paths: new Map<string, FeedSource>() };
      if (Date.parse(item.at) > Date.parse(match.latest.at)) match.latest = item;
      addSource(match.paths, item.source);
      for (const source of item.also ?? []) addSource(match.paths, source);
      entries.set(item.id, match);
    }
  }
  const activities = Array.from(entries.values(), ({ latest, paths }) => {
    const key = latest.source.kind + ':' + latest.source.id;
    const source = paths.get(key)!;
    paths.delete(key);
    const { also: _also, ...entry } = latest;
    return { ...entry, source, ...(paths.size ? { also: [...paths.values()] } : {}) };
  });
  return {
    sources: [...sources.values()].sort((a, b) => (b.followedAt ?? '').localeCompare(a.followedAt ?? '')),
    entries: activities.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id)),
    partial: pages.some((page) => page.partial),
  };
}
