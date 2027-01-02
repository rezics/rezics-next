import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useRouter, type RouterHistory } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useSparseNavigation, type SparseTurn } from '../search/use-sparse-navigation';

type Position = { scope: string; entry: string; cursor: string | null; turn: SparseTurn; restarted: boolean };
const positions = new WeakMap<RouterHistory, Position>();

function normalizedAddress(href: string) {
  const url = new URL(href, 'https://insights.invalid');
  url.searchParams.sort();
  return url.href;
}

// Only an automatic replacement may carry the four-read budget across a route remount.
// Keep private choices with the page owner, outside the address and router state.
export function useInsightContinuation({
  scope,
  cursor,
  next,
  expired,
  current,
  prior,
  href,
  follow,
  arrived,
}: {
  scope: string | undefined;
  cursor: string | null;
  next: string | null | undefined;
  expired: boolean;
  current: () => boolean;
  prior: readonly (string | undefined)[] | undefined;
  href: (target: string | null) => string;
  follow?: (address: string) => Promise<void>;
  arrived: (entry: string, target: string | null) => void;
}) {
  const router = useRouter({ warn: false });
  const history = router?.history;
  const key = router?.state.location.state.__TSR_key;
  const identity = useMemo(() => ({ scope, key, cursor }), [scope, key, cursor]);
  const [failed, setFailed] = useState<typeof identity>();
  const saved = history && positions.get(history);
  const here = saved && saved.scope === scope && saved.entry === key && saved.cursor === cursor ? saved : undefined;
  const turn: SparseTurn = { ...here?.turn };
  if (failed === identity && !expired && !next) setFailed(undefined);
  const active = !!scope && !!key && !!history && failed !== identity;
  const restart = active && expired && !!cursor && !here?.restarted;
  const sparse = useSparseNavigation({
    turn,
    cursor,
    prior,
    next: active ? next : null,
    replace: (target) => void replace(target),
  });
  useVisibleRead(identity, restart ? 0 : null, () => void replace(null));

  async function replace(target: string | null) {
    if (!history || !key || !scope || !current() || history.location.state.__TSR_key !== key) return;
    const address = href(target);
    const index = history.location.state.__TSR_index;
    let accepted = false;
    const stop = history.subscribe(({ action, location }) => {
      stop();
      const entry = location.state.__TSR_key;
      if (
        action.type !== 'REPLACE' ||
        !entry ||
        location.state.__TSR_index !== index ||
        normalizedAddress(location.href) !== normalizedAddress(address)
      )
        return;
      accepted = true;
      positions.set(history, {
        scope,
        entry,
        cursor: target,
        turn: target ? turn : {},
        restarted: !target || !!here?.restarted,
      });
      arrived(entry, target);
    });
    try {
      if (follow) await follow(address);
      else await router.navigate({ href: address, replace: true, resetScroll: false });
    } catch {
      // A cancelled navigation stays recoverable at this address.
    } finally {
      stop();
      if (!accepted && current()) setFailed(identity);
    }
  }
  return {
    pending: restart || sparse.pending,
    interrupted: sparse.cycle || (failed === identity && !expired),
    restarted: here?.restarted,
  };
}
