import type { SidebarSettings } from '@rezics/client';
import type { FeedStream } from '../features/pages/home-feed-read';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { feedsFor, type SourceKind } from './model';

export const defaultHomeTabs = ['home', 'following'];
export type Tab = { id: string; title: string; stream?: FeedStream; sources?: SourceKind[]; suffix?: string };

export function homeTabNames(settings: SidebarSettings, locale: string, draft?: Pick<Tab, 'id' | 'title'>) {
  const options = { locale: locale as Locale };
  const mixes: Tab[] = [...(settings.feedMixes ?? [])];
  if (draft?.title && draft.id !== 'home') {
    const index = mixes.findIndex((mix) => mix.id === draft.id);
    mixes[index < 0 ? mixes.length : index] = draft;
  }
  const tabs: Tab[] = [
    { id: 'home', title: m.feeds_tabs_for_you({}, options), stream: 'home' },
    { id: 'following', title: m.home_feed_following({}, options), stream: 'following' },
    ...mixes,
    ...(settings.topicFeeds ?? []),
    ...(settings.zoneFeeds ?? []),
    ...(settings.searchFeeds ?? []),
    ...feedsFor(settings),
  ];
  // Equal names are allowed, including a personal feed named after a built-in stream.
  const names = new Map<string, number>();
  for (const tab of tabs) names.set(tab.title, (names.get(tab.title) ?? 0) + 1);
  const seen = new Map<string, number>();
  return tabs.map((tab): Tab => {
    if (names.get(tab.title) === 1) return tab;
    if (defaultHomeTabs.includes(tab.id)) {
      seen.set(tab.title, 1);
      return tab;
    }
    let position = (seen.get(tab.title) ?? 0) + 1;
    // An authored name can already contain the next suffix.
    let suffix = ' · ' + position.toLocaleString(locale);
    while (names.has(tab.title + suffix)) suffix = ' · ' + (++position).toLocaleString(locale);
    seen.set(tab.title, position);
    return { ...tab, title: tab.title + suffix, suffix };
  });
}
