import { parseSearch } from '../router-search';
import { discoverySearchParams, searchUrlIntake, type SearchLoaderDeps } from '../search/search-params';
import type { SidebarSettings } from '../shell/sidebar-settings';
import { removeBookShelfPin, removeFeedPreferences } from './model';

export type SearchFeed = NonNullable<SidebarSettings['searchFeeds']>[number];

export function searchFeedQuery(state: SearchLoaderDeps) {
  if (state.invalidInput) return;
  const params = discoverySearchParams({ ...state, cursor: undefined });
  // Keep repeated values in their authored order, including display-language preference.
  params.sort();
  if (
    ![...params].some(
      ([key, value]) =>
        value.trim() &&
        (['q', 'type', 'kinds', 'condition', 'filter', 'geo'].includes(key) ||
          key.startsWith('f.') ||
          key.startsWith('r.')),
    )
  )
    return;
  return params.toString();
}

/** A saved predicate must still be representable in full. Never drop a retired field or a source. */
export function readSearchFeedQuery(query: string) {
  if (!query || query.length > 4096) return;
  const raw = new URLSearchParams(query);
  if (raw.toString() !== query || raw.has('cursor')) return;
  const intake = searchUrlIntake(parseSearch(query), query);
  raw.sort();
  if (intake.kind === 'ready' && searchFeedQuery(intake.request) === raw.toString()) return intake.request;
}

export function findSearchFeed(settings: SidebarSettings, query: string) {
  const exact = settings.searchFeeds?.find((item) => item.query === query);
  return (
    exact ??
    settings.searchFeeds?.find((item) => {
      const params = new URLSearchParams(item.query);
      params.sort();
      return params.toString() === query;
    })
  );
}

export function saveSearchFeed(settings: SidebarSettings, id: string, feed?: SearchFeed, tab = false): SidebarSettings {
  const saved = settings.searchFeeds ?? [];
  // Removing a Home tab leaves the shelf alone. Changing the predicate retires the old choice.
  if (saved.find((item) => item.id === id)?.query !== feed?.query) settings = removeBookShelfPin(settings, id);
  const searchFeeds = saved.filter((entry) => entry.id !== id);
  if (!feed) return removeFeedPreferences({ ...settings, searchFeeds }, id);
  const index = saved.findIndex((entry) => entry.id === id);
  searchFeeds.splice(index < 0 ? searchFeeds.length : index, 0, feed);
  const next = { ...settings, searchFeeds };
  const tabs = settings.feedTabs ?? ['home', 'following'];
  if (tab && !tabs.includes(id)) next.feedTabs = [...tabs, id];
  if (!tab && tabs.includes(id)) return removeFeedPreferences(next, id);
  return next;
}
