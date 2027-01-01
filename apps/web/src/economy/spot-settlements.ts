import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useLayoutEffect, useRef, useState } from 'react';
import type { MarketSearch } from './address';
import type { FillVisit, SpotSettlementRead, SpotViewData } from './native';

type Selection = NonNullable<SpotViewData['selected']>;
type Rows = NonNullable<Selection['fills']>['fills'];
export type SettlementReader = (visit: FillVisit, signal: AbortSignal) => Promise<SpotSettlementRead>;

const delays = [3_000, 5_000, 10_000, 20_000, 30_000];

/** A revision covers every immutable row in order. Apply all transitions together,
 * rejecting a changed page or a contradiction of an already posted statement. */
function advance(rows: Rows, result: SpotSettlementRead, revision: string): Rows | null {
  if (result.kind !== 'current' || result.revision !== revision || result.settlements.length !== rows.length)
    return null;
  const next = rows.slice();
  for (const [index, row] of rows.entries()) {
    const status = result.settlements[index]!;
    if (row.status === 'settled') {
      if (
        status.status !== 'settled' ||
        status.settledAt !== row.settledAt ||
        status.statementOperations.base !== row.statementOperations.base ||
        status.statementOperations.quote !== row.statementOperations.quote
      )
        return null;
    } else if (status.status === 'settled') {
      next[index] = {
        ...row,
        status: 'settled',
        settledAt: status.settledAt,
        statementOperations: status.statementOperations,
      };
    }
  }
  return next;
}

export function useSpotSettlements(
  selected: Selection | null,
  search: MarketSearch,
  readAt: number | undefined,
  read: SettlementReader | undefined,
) {
  const source = selected?.fills;
  const revision = source?.revision;
  const { instrument, order, fills: cursor } = search;
  const [progress, setProgress] = useState(() => ({ source, readAt, rows: source?.fills, attempt: 0 }));
  const changed = progress.source !== source || progress.readAt !== readAt;
  if (changed) setProgress({ source, readAt, rows: source?.fills, attempt: 0 });
  const rows = changed ? source?.fills : progress.rows;
  const enabled =
    !!read &&
    !!revision &&
    !!order &&
    !!instrument &&
    selected?.instrument.instrumentId === instrument &&
    selected.order?.orderId === order &&
    selected.order.instrumentId === instrument &&
    rows?.some((row) => row.status === 'pending');
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), [source, readAt, enabled, instrument, order, cursor]);
  useVisibleRead(progress, enabled ? (delays[progress.attempt] ?? null) : null, () => void check());
  async function check() {
    if (!enabled || !rows || !read || !instrument || !order || !revision) return;
    const request = new AbortController();
    active.current = request;
    let next: Rows | null = null;
    try {
      const result = await read(
        { instrument, order, ...(cursor && { cursor }), revision },
        AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
      );
      next = advance(rows, result, revision);
    } catch {
      // Leave the last verified page and the explicit market refresh available.
    }
    if (request.signal.aborted) return;
    setProgress((current) =>
      current !== progress
        ? current
        : {
            ...current,
            rows: next ?? rows,
            attempt: next ? current.attempt + 1 : delays.length,
          },
    );
  }
  return rows;
}
