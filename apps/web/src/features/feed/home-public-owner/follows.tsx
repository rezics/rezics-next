import { createContext, useMemo, type ReactNode } from 'react';
import { useHomeFollow } from '../../../library/home-follow';
import { useReaderAddress } from '../../../session/reader';
import { homeFeedViewer, type FeedInput, type FeedItem, type HomeFeedResult } from '../../pages/home-feed-read';
import type { FeedWindow } from '../home-feed-window';
import { homeFeedTitle } from '../home-feed-destination';

export function homeFollowTargetType(item: FeedItem) {
  const { destination, key, source, summary } = item;
  if (destination.id !== key.id || summary.id !== key.id || destination.kind !== key.kind) return;
  if (destination.kind === 'realm' && source === 'discovery' && key.owner === 'community') return 'realm';
  if (
    destination.kind === 'collection' &&
    ((source === 'discovery' && key.owner === 'commerce') || (source === 'following' && key.owner === 'library'))
  )
    return 'collection';
}

export const HomeOwnerFollowsContext = createContext<((item: FeedItem) => ReactNode) | undefined>(undefined);

type OwnerFollowsProps = {
  snapshot: FeedWindow;
  reader: string;
  credentialEpoch: string;
  locale: string;
  read: (input: FeedInput, signal: AbortSignal) => Promise<HomeFeedResult>;
  retry: () => void;
  window: { snapshot: () => FeedWindow; subscribe: (listener: () => void) => () => void };
  children: ReactNode;
};

/** A single admission and a single batch for the page. Only deliberate recovery reads the page again. */
export function HomeOwnerFollows({
  snapshot,
  reader,
  credentialEpoch,
  locale,
  read,
  retry,
  window,
  children,
}: OwnerFollowsProps) {
  const address = useReaderAddress(null, undefined, locale);
  const result = snapshot.result;
  const lease = useMemo(
    () => ({ lifetime: {}, isCurrent: () => window.snapshot().result === result }),
    [window, result, credentialEpoch],
  );
  const renderFollow = useHomeFollow({
    page: snapshot.result.state === 'ready' ? snapshot.result.page : undefined,
    targetType: homeFollowTargetType,
    title: homeFeedTitle,
    address,
    lease,
    reader,
    matchesViewer: (session) => homeFeedViewer(session)?.scope === credentialEpoch,
    pageCurrent: () => !snapshot.busy && !snapshot.refreshFailure && window.snapshot() === snapshot,
    locale,
    retry,
    review: async (current, resolve) => {
      if (!current()) return null;
      const controller = new AbortController();
      const unsubscribe = window.subscribe(() => {
        if (!current()) controller.abort();
      });
      try {
        const result = await read(snapshot.input, controller.signal);
        if (!current() || result.state !== 'ready') return null;
        return resolve(result.page);
      } finally {
        unsubscribe();
      }
    },
  });
  return <HomeOwnerFollowsContext.Provider value={renderFollow}>{children}</HomeOwnerFollowsContext.Provider>;
}
