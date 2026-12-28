import type { BookSelection } from './review.ts';
import type { BookOutcome } from './apply.ts';

/** One stable, source-ordered plan. An interrupted caller retries the first unacknowledged batch. */
export function bookTransferBatches(rows: BookSelection[]) {
  if (
    !rows.length ||
    rows.length > 5000 ||
    new Set(rows.map(({ choice }) => choice.targetId)).size !== rows.length ||
    new Set(rows.map(({ lookup }) => lookup.ordinal)).size !== rows.length
  )
    throw new RangeError('Duplicate or missing book choice');
  const batches: BookSelection[][] = [];
  let page: BookSelection[] = [];
  const flush = () => {
    if (page.length) batches.push(page);
    page = [];
  };
  for (const selection of [...rows].sort((a, b) => a.lookup.ordinal - b.lookup.ordinal)) {
    const { labels, journal } = selection;
    if (labels.length > 64) throw new RangeError('Too many source labels');
    if (labels.length) {
      flush();
      for (let i = 0; i < labels.length; i += 8)
        batches.push([{ ...selection, journal: i ? null : journal, labels: labels.slice(i, i + 8) }]);
    } else {
      if (page.length >= (journal || page.some((row) => row.journal) ? 4 : 8)) flush();
      page.push(selection);
    }
  }
  flush();
  return batches;
}

export function recordBookOutcomes(results: Map<number, BookOutcome>, batch: BookSelection[], outcomes: BookOutcome[]) {
  if (
    outcomes.length !== batch.length ||
    batch.some(
      ({ lookup, choice }, index) =>
        outcomes[index]?.ordinal !== lookup.ordinal || outcomes[index]?.targetId !== choice.targetId,
    )
  )
    throw new Error('Unexpected import receipt');
  for (const result of outcomes) {
    const prior = results.get(result.ordinal);
    if (!prior) {
      results.set(result.ordinal, result);
      continue;
    }
    // Multiple label chunks can share a book. Preserve its first entry and journal outcome.
    const before = prior.labels,
      after = result.labels;
    results.set(result.ordinal, {
      ...prior,
      entry: result.entry === 'changed' ? 'changed' : prior.entry,
      labels:
        before && after
          ? {
              assigned: [...before.assigned, ...after.assigned],
              existing: [...before.existing, ...after.existing],
              skipped: [...before.skipped, ...after.skipped],
              ...(before.issue || after.issue ? { issue: before.issue ?? after.issue! } : {}),
            }
          : (before ?? after),
    });
  }
}
