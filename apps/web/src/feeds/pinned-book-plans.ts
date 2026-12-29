import { bookShelfSearch, type SidebarSettings } from '@rezics/client';
import { interestKey, matchingInterests, visibleInterests } from './topic-selection';
import { textPlan, topicKey, type BookPlan, type TopicHost } from './topics';

/** A pin retains a saved predicate, never an authorization or a snapshot of its results. */
export function pinnedBookPlans(settings: SidebarSettings, host?: TopicHost) {
  const hidden = settings.hiddenBookInterests ?? [];
  const plans: BookPlan[] = [];
  for (const id of settings.bookShelfPins ?? []) {
    const saved = settings.topicFeeds?.find((item) => item.id === id);
    if (saved) {
      const terms = visibleInterests(matchingInterests(saved.terms, host?.available), hidden);
      const topic = {
        terms,
        ...(host ? { zone: host.zone } : {}),
        ...(saved.characterBands ? { characterBands: saved.characterBands } : {}),
      };
      const key = topicKey(topic);
      // Keep the entire predicate, source, route, node and active tab.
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
