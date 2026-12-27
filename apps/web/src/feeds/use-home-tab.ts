import { useRouter } from '@tanstack/react-router';
import { useContext, useState } from 'react';
import type { FeedStream } from '../features/pages/home-feed-read';
import { replaceReadingLocator } from '../shell/reading-history';
import { SidebarContext } from '../shell/sidebar-controls';
import { feedPath, isPreset } from './model';

export const HOME_TAB_KEY = 'rezicsHomeTab';

/** Resolve a fresh visit once. Saving layout changes later must not replay the stream or replace a reading. */
export function useHomeTab(locale: string, member: boolean) {
  const router = useRouter({ warn: false });
  const { settings, pending } = useContext(SidebarContext);
  const [started, setStarted] = useState(false);
  const waiting = member && !started && pending;

  // During a cross-stream request the old result keeps its own title and tuning until the new one arrives.
  const [tabs, setTabs] = useState<Record<FeedStream, string>>({ home: 'home', following: 'following' });
  function select(stream: FeedStream, id: string) {
    setTabs((current) => (current[stream] === id ? current : { ...current, [stream]: id }));
  }
  function active(stream: FeedStream) {
    return settings.feedMixes?.find((tab) => tab.id === tabs[stream] && tab.stream === stream)?.id ?? stream;
  }

  function restore(browser: Window, explicit?: FeedStream) {
    setStarted(true);
    if (explicit) {
      const id = browser.history.state?.[HOME_TAB_KEY];
      const mix = settings.feedMixes?.find((tab) => tab.id === id && tab.stream === explicit);
      return { stream: explicit, id: mix?.id ?? explicit };
    }
    const hash = router?.history.location.hash || browser.location.hash;
    const requested = /^#?feed=([a-zA-Z0-9-]+)$/.exec(hash)?.[1];
    if (requested && browser.location.hash === hash) {
      const url = new URL(browser.location.href);
      url.hash = '';
      replaceReadingLocator(browser, url);
    }
    const id = requested ?? settings.feedTabs?.[0] ?? 'home';
    if (id === 'home' || id === 'following') return { id, stream: id as FeedStream };
    const mix = settings.feedMixes?.find((tab) => tab.id === id);
    if (mix) return mix;
    if (
      !requested &&
      (isPreset(id) ||
        settings.feeds?.some((feed) => feed.id === id) ||
        settings.topicFeeds?.some((feed) => feed.id === id) ||
        settings.zoneFeeds?.some((feed) => feed.id === id) ||
        settings.searchFeeds?.some((feed) => feed.id === id))
    ) {
      const href = `/${locale}${feedPath(id)}`;
      // The personal timeline owns its own reads. Replace the empty Home entry so Back cannot loop.
      if (router) void router.navigate({ href, replace: true });
      else browser.location.replace(href);
      return;
    }
    return { id: 'home', stream: 'home' as const };
  }

  return { waiting, restore, active, select };
}
