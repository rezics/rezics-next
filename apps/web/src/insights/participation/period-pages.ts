import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import { useLocation, useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { localizeHref } from '../../paraglide/runtime.js';
import { participationHref, type Filters } from './address';
import type { Result } from './contract';

type History = AnyRouter['history'];
type Entry = { owner: string; key: string; index: number; cursor: string; trail: PageTrail };
type Move = 'next' | 'previous' | 'period';
const entries = new WeakMap<History, Entry[]>();
const limit = 8;

// The period controls and the paging anchors can serialize the same operands in different orders.
function address(href: string) {
  const url = new URL(href, 'https://activity.invalid');
  url.searchParams.sort();
  return url.href;
}

export function usePeriodPages(owner: string, result: Result | undefined, replacing: boolean) {
  const { history } = useRouter();
  const key = useLocation({ select: (location) => location.state.__TSR_key });
  // Keep the activated link mounted with its rows while the replacement read is pending.
  const [displayed, setDisplayed] = useState(key);
  if (!replacing && displayed !== key) setDisplayed(key);
  const pending = useRef<(() => void) | undefined>(undefined);
  const refused = result?.kind === 'denied' || result?.kind === 'closed';
  useLayoutEffect(() => {
    if (refused)
      entries.set(
        history,
        (entries.get(history) ?? []).filter((entry) => entry.owner !== owner),
      );
    return () => pending.current?.();
  }, [history, owner, refused]);

  const page = result?.kind === 'ready' ? result : undefined;
  const cursor = page?.selection.cursor;
  const recent = entries.get(history) ?? [];
  const trail =
    recent.find((entry) => entry.owner === owner && entry.key === displayed && entry.cursor === cursor)?.trail ??
    startTrail(cursor ?? undefined);
  const previous = trail.prior.at(-1);

  function track(move: Move, filters: Filters, retainedCursor?: string) {
    pending.current?.();
    const from = history.location.state;
    if (!page || replacing || !key || key !== from.__TSR_key) return;
    const target = move === 'period' ? cursor : move === 'next' ? page.next : (retainedCursor ?? previous);
    if (!target || (move === 'previous' && !trail.prior.includes(target))) return;
    const destinationTrail = move === 'period' ? trail : advanceTrail(trail, cursor ?? undefined, target, move, limit);
    const expected = address(localizeHref(participationHref(page.selection.realmId, filters, target)));
    const index = from.__TSR_index + 1;
    const stop = history.subscribe(({ action, location }) => {
      stop();
      pending.current = undefined;
      const destination = location.state.__TSR_key;
      if (
        action.type !== 'PUSH' ||
        !destination ||
        location.state.__TSR_index !== index ||
        address(location.href) !== expected
      )
        return;
      const retained = recent.filter((entry) => entry.index < index).slice(1 - limit);
      retained.push({ owner, key: destination, index, cursor: target, trail: destinationTrail });
      entries.set(history, retained);
    });
    pending.current = stop;
  }

  function arrived(destination: string, target: string | null) {
    const retained = target
      ? recent.filter((entry) => entry.owner === owner && entry.key !== displayed).slice(1 - limit)
      : [];
    if (target)
      retained.push({ owner, key: destination, index: history.location.state.__TSR_index, cursor: target, trail });
    entries.set(history, retained);
  }
  return { previous, trail, track, arrived };
}

export type PeriodPages = ReturnType<typeof usePeriodPages>;
