import { useContext } from 'react';
import { FeedBrowsingMode, setFeedBrowsing, useFeedBrowsing } from './browsing';

function choose(value: string | undefined) {
  if (value === 'continuous' || value === 'pages') setFeedBrowsing(value);
}

/** Fixed examples can display a mode without editing the browser's preference. */
export function useFeedBrowsingChoice() {
  const mode = useFeedBrowsing();
  const fixed = useContext(FeedBrowsingMode);
  return { mode, choose: fixed ? undefined : choose };
}
