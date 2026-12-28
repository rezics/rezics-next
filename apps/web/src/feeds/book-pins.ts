import { bookShelfSearch, type SidebarSettings } from '@rezics/client';
import { feedLimitReached, removeBookShelfPin } from './model';
import { findSearchFeed, searchFeedQuery } from './search-query';
import {
  catalogueQuery,
  catalogueSearch,
  discoveryLimit,
  planLanguage,
  selectPlans,
  topicKey,
  type BookPlan,
} from './topics';

/** Reserve the last free position for a different topic whenever the host has one. */
export function bookShelfWindow(choices: BookPlan[], pins: BookPlan[], requested: string[]) {
  const candidates = choices.filter(({ key }) => !pins.some((pin) => pin.key === key));
  const capacity = discoveryLimit - pins.length;
  const visible = selectPlans(candidates, requested).slice(0, capacity);
  if (
    pins.length &&
    !requested.length &&
    visible.length &&
    visible.every(({ kind }) => kind === 'interest' || kind === 'text')
  ) {
    const other = candidates.find(({ kind }) => kind !== 'interest' && kind !== 'text');
    if (other) visible[visible.length - 1] = other;
  }
  return { candidates, visible };
}

export function savedShelfId(settings: SidebarSettings, plan: BookPlan, locale: string) {
  if (plan.pin) return plan.pin.id;
  if ('topic' in plan) return settings.topicFeeds?.find((item) => topicKey(item) === plan.key)?.id;
  const query = searchFeedQuery(catalogueSearch(catalogueQuery(plan), planLanguage(plan, locale)));
  return query && findSearchFeed(settings, query)?.id;
}

/** Creating a feed and its pin is one settings write, independent of sidebar and Home placement. */
export function toggleBookShelfPin(
  settings: SidebarSettings,
  plan: BookPlan,
  locale: string,
  name: string,
): SidebarSettings | 'pin-limit' | 'feed-limit' | 'invalid' {
  if (plan.pin) return removeBookShelfPin(settings, plan.pin.id);
  const pins = settings.bookShelfPins ?? [];
  if (pins.length >= 2) return 'pin-limit';
  const saved = savedShelfId(settings, plan, locale);
  if (!saved && feedLimitReached(settings)) return 'feed-limit';
  const id = saved || crypto.randomUUID();
  const feed = { id, title: [...name].slice(0, 80).join('').trim(), pinned: false };
  const next = { ...settings, bookShelfPins: [...pins, id] };
  if ('topic' in plan) {
    if (!saved) next.topicFeeds = [...(settings.topicFeeds ?? []), { ...feed, ...plan.topic }];
  } else {
    const query = searchFeedQuery(catalogueSearch(catalogueQuery(plan), planLanguage(plan, locale)));
    if (!query || !bookShelfSearch(query)) return 'invalid';
    // Older, differently ordered parameter keys describe the same query. Keep the existing identity.
    const searches = settings.searchFeeds ?? [];
    next.searchFeeds = saved
      ? searches.map((item) => (item.id === id ? { ...item, query } : item))
      : [...searches, { ...feed, query }];
  }
  return next;
}
