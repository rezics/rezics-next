import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useLayoutEffect, useRef, useState } from 'react';
import type { LoansOrigin } from './loan-intent';
import type { RecordedLoan } from './loan-receipt';
import type { LoanItem } from './loan-reading';
import type { LoansPageData } from './loans-read';

export type LoanRecheck = (recorded: RecordedLoan, signal: AbortSignal) => Promise<LoansPageData | undefined>;

type Visit = {
  page: LoansPageData;
  receipts: Map<string, RecordedLoan>;
  pending?: RecordedLoan | undefined;
};

/** Keep a bounded set of confirmations in this visit, even if a row leaves the fresh Open page. */
export function useLoansAfterSave(
  initial: LoansPageData,
  origin: LoansOrigin,
  recheck: LoanRecheck | undefined,
  carried: RecordedLoan | undefined,
) {
  const { isCurrent } = origin;
  const [source, setSource] = useState({ initial, isCurrent });
  const [visit, setVisit] = useState<Visit>(() => ({
    page: initial,
    receipts: new Map(carried && initial.inventoryState !== 'forbidden' ? [[carried.saved.loan.id, carried]] : []),
  }));
  const { page, receipts, pending } = visit;
  const request = useRef<AbortController | null>(null);
  if (source.initial !== initial || source.isCurrent !== isCurrent || (receipts.size && !isCurrent('copy.list'))) {
    setSource({ initial, isCurrent });
    setVisit({ page: initial, receipts: new Map() });
  }
  useLayoutEffect(() => () => request.current?.abort(), [initial, isCurrent]);
  useVisibleRead(pending, pending && recheck ? 0 : null, async () => {
    if (!pending || !recheck || !isCurrent('copy.list')) return;
    const controller = new AbortController();
    request.current = controller;
    const unavailable = {
      ...page,
      boundary: null,
      next: null,
      items: [],
      inventoryState: 'unavailable' as const,
    };
    const observed = await recheck(pending, controller.signal).catch(() => unavailable);
    if (controller.signal.aborted || !isCurrent('copy.list') || !observed) return;
    if (observed.inventoryState === 'forbidden') {
      setVisit({ page: observed, receipts: new Map() });
      return;
    }
    const stale = observed.items.some(({ loan }) => {
      const previous = receipts.get(loan.id)?.saved.loan;
      return previous && (loan.copyId !== previous.copyId || loan.revision < previous.revision);
    });
    setVisit({ page: stale ? unavailable : observed, receipts });
  });

  function remember(recorded: RecordedLoan) {
    const next = new Map(receipts);
    next.delete(recorded.saved.loan.id);
    next.set(recorded.saved.loan.id, recorded);
    if (next.size > 20) next.delete(next.keys().next().value!);
    setVisit({ page, receipts: next, pending: recheck ? recorded : undefined });
  }

  // Merge only the receipt rows that no longer appear, without changing the order of current records.
  const items: LoanItem[] = [...page.items];
  for (const { previous } of receipts.values()) {
    if (!previous || items.some((item) => item.loan.id === previous.loan.id)) continue;
    const index = initial.items.findIndex((item) => item.loan.id === previous.loan.id);
    items.splice(Math.max(0, index), 0, previous);
  }
  return {
    page,
    items,
    receipts,
    remember,
    pending,
    retry: () => setVisit({ ...visit, pending: [...receipts.values()].at(-1) }),
  };
}
