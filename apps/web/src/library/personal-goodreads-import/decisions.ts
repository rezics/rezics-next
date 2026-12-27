import { identifierPreview, identityPeers } from '@rezics/ui/short-identifier';
import type { GoodreadsPreview, GoodreadsRow } from './native';
import type { GoodreadsChoice, GoodreadsDisposition } from './row';

type Source = Pick<GoodreadsRow, 'ordinal' | 'title'>;
export type Evidence = Pick<GoodreadsRow, 'isbn' | 'isbn13' | 'basis' | 'exclusiveShelf' | 'author'>;
export type Draft = {
  kind: 'draft';
  targetId: string;
  stateId: string;
  recheck: boolean;
};
export type Reviewed = Source &
  Evidence & {
    kind: 'reviewed';
    targetId: string;
    edition: GoodreadsChoice['edition'];
    state: string;
    stateId: string;
    token: string;
  };
export type Decision = Reviewed | (Source & (Draft | GoodreadsDisposition));
export type Decisions = Map<number, Decision>;

export function reviewedItems(decisions: Decisions) {
  const items = [...decisions.values()]
    .filter((item): item is Reviewed => item.kind === 'reviewed')
    .sort((a, b) => a.ordinal - b.ordinal);
  // Equal labels can first meet when rows from different pages are confirmed together.
  const ties = identityPeers(
    items,
    (item) => item.targetId,
    (item) => [item.edition.label],
  );
  return items.map((item) => {
    const peers = ties.get(item.targetId);
    return !peers || item.edition.preview
      ? item
      : {
          ...item,
          edition: { ...item.edition, preview: identifierPreview(item.targetId, peers) },
        };
  });
}

export function reopen(item: Reviewed): Decision {
  const { ordinal, title, targetId, stateId } = item;
  return { ordinal, title, kind: 'draft', targetId, stateId, recheck: true };
}

/** A new preview may withdraw a choice. It cannot authorize a replacement or rewrite a receipt. */
export function reconcile(decisions: Decisions, page: GoodreadsPreview, expired: boolean) {
  const next = new Map(decisions);
  if (expired) for (const item of reviewedItems(next)) next.set(item.ordinal, reopen(item));
  for (const row of page.rows) {
    const saved = next.get(row.ordinal);
    if (!saved || saved.kind === 'skipped' || saved.kind === 'applied') continue;
    const candidate = row.candidates.find((item) => item.id === saved.targetId);
    if (saved.kind === 'retained') {
      if (candidate?.existingState !== saved.stateId) next.delete(row.ordinal);
      continue;
    }
    const state = candidate?.states.find((item) => item.id === saved.stateId);
    if (
      saved.kind === 'reviewed' &&
      (!row.rowToken ||
        !candidate ||
        candidate.existingState !== null ||
        !state ||
        row.basis !== saved.basis ||
        state.label !== saved.state ||
        candidate.label !== saved.edition.label)
    )
      next.set(row.ordinal, reopen(saved));
  }
  return next;
}

export function remainingRows(total: number, decisions: Decisions) {
  let remaining = total;
  let added = 0;
  let first = 0;
  let recheck: number | undefined;
  for (const item of decisions.values()) {
    if (item.kind === 'applied') added++;
    if (item.kind !== 'draft') remaining--;
    else if (item.recheck && recheck === undefined) recheck = item.ordinal;
  }
  while (first < total && decisions.has(first) && decisions.get(first)?.kind !== 'draft') first++;
  return { remaining, added, first: recheck ?? first };
}
