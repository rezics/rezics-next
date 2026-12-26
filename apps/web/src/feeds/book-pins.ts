import { bookShelfSearch, type SidebarSettings } from '@rezics/client';
import { feedLimitReached, removeBookShelfPin } from './model';
import { findSearchFeed, searchFeedQuery } from './search-query';
import {
  catalogueQuery,
  catalogueSearch,
  discoveryLimit,
  interestKey,
  matchingInterests,
  textPlan,
  planLanguage,
  selectPlans,
  topicKey,
  visibleInterests,
  type BookPlan,
  type TopicHost,
} from './topics';

/** A pin retains a saved predicate, never an authorization or a snapshot of its results. */
export function pinnedBookPlans(settings: SidebarSettings, host?: TopicHost) {
  const hidden = settings.hiddenBookInterests ?? [];
  const plans: BookPlan[] = [];
  for (const id of settings.bookShelfPins ?? []) {
    const saved = settings.topicFeeds?.find((item) => item.id === id);
    if (saved) {
      const terms = visibleInterests(matchingInterests(saved.terms, host?.available), hidden);
      const topic = { terms, ...(host ? { zone: host.zone } : {}) };
      const key = topicKey(topic);
      // Both terms, the source, route, node and active tab must still match.
      if (key !== topicKey(saved)) continue;
      plans.push({ key, kind: 'interest', topic, pin: { id, title: saved.title } });
      continue;
    }
    if (host) continue;
    const search = settings.searchFeeds?.find((item) => item.id === id);
    if (!search) continue;
    const selection = bookShelfSearch(search.query);
    if (!selection) continue;
    const pin = { id, title: search.title, language: selection.language };
    // The same catalogue filter in two languages is two distinct saved searches.
    const unique = (key: string) => (plans.some((plan) => plan.key === key) ? key + '@' + selection.language : key);
    if (selection.kind === 'text') {
      plans.push({ ...textPlan(selection.query, selection.language), pin });
    } else if (selection.kind === 'facet') {
      const facet = { property: selection.property, concept: selection.concept, label: search.title };
      if (visibleInterests([facet], hidden).length)
        plans.push({ key: unique(interestKey(facet)), kind: 'facet', facet, pin });
    } else {
      plans.push({ key: unique(selection.kind), kind: selection.kind, pin });
    }
  }
  return plans;
}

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
