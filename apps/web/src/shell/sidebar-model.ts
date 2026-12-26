import { arrangeSources, sidebarFeeds } from '../feeds/sidebar';
import { m } from '../paraglide/messages.js';
import type { ShellCommunity, ShellFollowType } from './community-navigation';
import type { SidebarSettings } from './sidebar-settings';

export type SidebarSection = SidebarSettings['sections'][number];
export const subscriptions = {
  zones: 'zone',
  realms: 'realm',
  collections: 'collection',
  subjects: 'subject',
} as const satisfies Record<string, ShellFollowType>;
type Subscription = (typeof subscriptions)[keyof typeof subscriptions];

export function subscription(id: string): Subscription | undefined {
  return Object.hasOwn(subscriptions, id) ? subscriptions[id as keyof typeof subscriptions] : undefined;
}

export function sectionTitle(section: SidebarSection) {
  switch (section.id) {
    case 'zones':
      return m.following_kind_zone();
    case 'realms':
      return m.following_kind_realm();
    case 'collections':
      return m.following_kind_collection();
    case 'subjects':
      return m.following_kind_subject();
    case 'favorites':
      return m.sidebar_starred();
    case 'owned':
      return m.zones_owner_title();
    case 'joined':
      return m.realms_heading();
    case 'updates':
      return m.bd_order_updated();
    case 'recent':
      return m.header_search_recent();
    default:
      return section.title ?? '';
  }
}

export function allTitle(kind: Subscription) {
  switch (kind) {
    case 'zone':
      return m.rw_zones_all();
    case 'realm':
      return m.realm_directory_all();
    case 'collection':
      return m.library_all_collections();
    case 'subject':
      return m.sidebar_all_subjects();
  }
}

export const defaultSidebar: SidebarSettings = {
  sections: ['feed:channels', ...Object.keys(subscriptions), 'favorites', 'recent', 'updates', 'owned', 'joined'].map(
    (id) => ({
      id,
      visible: id === 'zones' || id === 'realms' || id === 'feed:channels',
      collapsed: id === 'feed:channels',
      limit: 6,
      items: [],
    }),
  ),
  favorites: [],
  hidden: [],
  directories: {},
};

export function sidebarSettings(saved: SidebarSettings | null): SidebarSettings {
  if (!saved) return defaultSidebar;
  const sections = saved.sections.filter(
    (section) =>
      defaultSidebar.sections.some((s) => s.id === section.id) ||
      section.id.startsWith('feed:') ||
      (section.id.startsWith('custom:') && section.title?.trim()),
  );
  return {
    ...saved,
    sections: arrangeSources(
      [...sections, ...defaultSidebar.sections.filter((s) => !sections.some((t) => t.id === s.id))],
      sidebarFeeds(saved),
    ),
  };
}

export const toggleKey = (keys: string[], key: string) =>
  keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];

export function move<T>(values: T[], from: number, to: number) {
  if (from < 0 || to < 0 || from >= values.length || to >= values.length || from === to) return values;
  const next = [...values];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function itemKey(item: Pick<ShellCommunity, 'kind' | 'id'>) {
  return item.kind === 'link' ? item.id : `${item.kind}:${item.id}`;
}

// Personal links contain an explicit name and a site path. Never copy query strings or fragments.
export function localPath(path: string): path is `/${string}` {
  return (
    /^\/(?!\/)[^?#\\\s\u0000-\u001f\u007f]*$/u.test(path) &&
    !/%(?:2f|5c|2e|00|0a|0d)/i.test(path) &&
    !path.split('/').some((part) => part === '.' || part === '..')
  );
}

export function linkKey(title: string, path: string) {
  if (!title.trim() || !title.isWellFormed() || !path.isWellFormed() || !localPath(path)) return;
  const key = `link:${encodeURIComponent(title.trim())}:${path}`;
  return key.length <= 512 ? key : undefined;
}

export function personalLink(key: string): ShellCommunity | undefined {
  if (!key.startsWith('link:')) return;
  const end = key.indexOf(':', 5);
  const path = key.slice(end + 1);
  if (end < 6 || !localPath(path)) return;
  try {
    const title = decodeURIComponent(key.slice(5, end));
    if (title.trim()) return { kind: 'link', id: key, title, path };
  } catch {
    return;
  }
}

export function sectionItems(
  section: SidebarSection,
  settings: SidebarSettings,
  items: ShellCommunity[],
  recent: ShellCommunity[],
) {
  if (section.id === 'recent') return recent;
  const byKey = new Map(items.map((item) => [itemKey(item), item]));
  // A point read can supply account attribution for a pin originally made on the Subjects page.
  for (const item of items) {
    const key = 'subject:' + item.id;
    if (
      (item.kind === 'actor' || item.kind === 'organization') &&
      !byKey.has(key) &&
      (section.items.includes(key) || settings.favorites.includes(key))
    )
      byKey.set(key, { ...item, kind: 'subject' });
  }
  const kind = subscription(section.id);
  const ordered = section.id === 'favorites' ? settings.favorites : section.items;
  const keys = kind
    ? [...new Set([...settings.favorites, ...ordered, ...byKey.keys()])].filter((key) => !settings.hidden.includes(key))
    : ordered;
  return keys.flatMap((key) => {
    const item = byKey.get(key) ?? personalLink(key);
    return item && (!kind || item.kind === kind) ? [item] : [];
  });
}

export function publicDirectory(kind: 'zone' | 'realm', settings: SidebarSettings): `/${string}` {
  const id = settings.directories[kind];
  return id ? `/zones/${encodeURIComponent(id)}` : kind === 'zone' ? '/zones' : '/realms/directory';
}
