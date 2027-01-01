import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useMemo, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { rememberCursor, seenCursor, type CursorHistory } from '../search/visited-pages';
import type { Position } from './feed-trail';

type Scan = {
  owner: string;
  cursor: string | undefined;
  from: string | undefined;
  history: CursorHistory | undefined;
  checks: number;
  stopped: boolean;
};

/** Replace the gap at the requested rank. Only an explicit page choice adds to the return trail. */
export function useSparseFeed({
  owner,
  position,
  next,
  busy,
  preparing = false,
  move,
  limit = 32,
}: {
  owner: string;
  position: Position;
  next: string | null | undefined;
  busy: boolean;
  preparing?: boolean;
  move: (target: Position) => void | boolean;
  limit?: number;
}) {
  const [scan, setScan] = useState<Scan>();
  // Activity keeps the previous window mounted until the replacement arrives.
  const replacing = busy && scan?.owner === owner && scan.from === position.cursor && scan.cursor === next;
  const current = scan?.owner === owner && (scan.cursor === position.cursor || replacing) ? scan : undefined;
  useEffect(() => {
    if (scan && !busy && (!current || (!next && !preparing))) setScan(undefined);
  }, [scan, current, busy, next, preparing]);
  const history = current?.history;
  const stalled =
    !!next &&
    !replacing &&
    (next === position.cursor || position.trail.prior.includes(next) || seenCursor(history, next));
  const checks = current?.checks ?? 0;
  const stopped = current?.stopped || checks >= limit;
  const receipt = useMemo(() => ({}), [owner, next, position.cursor]);
  useVisibleRead(receipt, next && !busy && !stalled && !stopped ? 200 : null, () => {
    if (!next || move({ cursor: next, trail: position.trail }) === false) return;
    const prior = history ?? (position.cursor ? rememberCursor(undefined, position.cursor) : undefined);
    setScan({
      owner,
      cursor: next,
      from: position.cursor,
      history: rememberCursor(prior, next),
      checks: checks + 1,
      stopped: false,
    });
  });
  const progress =
    !stalled && (next || (current && busy)) ? (
      <div className="flex flex-wrap items-center justify-center gap-2 py-3 text-sm text-muted-foreground">
        {!stopped && <p role="status">{m.discovery_loading()}</p>}
        <Button
          variant="outline"
          className="ui-control"
          onClick={() => {
            setScan({
              owner,
              cursor: current?.cursor ?? position.cursor,
              from: current?.from,
              history,
              checks: 0,
              stopped: !stopped,
            });
          }}
        >
          {stopped ? m.search_collection_check_start() : m.search_collection_check_stop()}
        </Button>
      </div>
    ) : null;
  return { progress, stalled };
}
