import { placement, type SidebarSettings } from '@rezics/client';
export { arrangeSources } from '@rezics/client';
import { feedsFor, type PinnableFeed } from './model';

export function sidebarFeeds(settings: SidebarSettings) {
  const feeds: PinnableFeed[] = [
    ...feedsFor(settings),
    ...(settings.feedMixes ?? []),
    ...(settings.topicFeeds ?? []),
    ...(settings.zoneFeeds ?? []),
    ...(settings.searchFeeds ?? []),
  ];
  return new Map(feeds.map((feed) => [placement(feed), feed]));
}
