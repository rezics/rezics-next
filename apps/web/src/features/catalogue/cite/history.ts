import type { Row } from './project';
import { inlineMarkers } from './render';

function passages(rows: readonly Row[]) {
  const markers = inlineMarkers(rows);
  return rows.map((row, index) => ({
    ...row,
    marker: markers[index]!,
    position: index + 1,
  }));
}

type Passage = ReturnType<typeof passages>[number];
type Difference = 'added' | 'removed' | 'number' | 'location' | 'revision' | 'authors' | 'review' | 'position';
type Pair = { before?: Passage; after?: Passage; differences: Difference[] };

function differences(before: Passage, after: Passage) {
  const changes: Difference[] = [];
  if (before.marker.number !== after.marker.number) changes.push('number');
  if (before.location !== after.location) changes.push('location');
  if (before.revision !== after.revision) changes.push('revision');
  if (JSON.stringify(before.authors) !== JSON.stringify(after.authors)) changes.push('authors');
  if (!!before.review !== !!after.review) changes.push('review');
  if (before.position !== after.position) changes.push('position');
  return changes;
}

/** Both inputs come from openProject. An ID and location occur together at most once per file. */
export function comparePassages(earlier: readonly Row[], later: readonly Row[]) {
  const left = passages(earlier);
  const right = passages(later);
  const oldIds = [...new Set(left.map((row) => row.id))];
  const newIds = [...new Set(right.map((row) => row.id))];
  const reassigned = oldIds.flatMap((id, index) => {
    const next = newIds[index];
    return next && next !== id ? [{ number: index + 1, before: id, after: next }] : [];
  });

  // Reserve all exact matches before suggesting a locator change. Never zip repeated rows by order.
  const matched = new Map<Passage, Passage>();
  const remaining = new Set(right);
  for (const before of left) {
    const exact = right.find((row) => row.id === before.id && row.location === before.location);
    if (exact) {
      matched.set(before, exact);
      remaining.delete(exact);
    }
  }
  for (const id of oldIds) {
    const from = left.filter((row) => row.id === id && !matched.has(row));
    const to = [...remaining].filter((row) => row.id === id);
    if (from.length === 1 && to.length === 1) {
      matched.set(from[0]!, to[0]!);
      remaining.delete(to[0]!);
    }
  }
  const pairs: Pair[] = left.map((before) => {
    const after = matched.get(before);
    return after ? { before, after, differences: differences(before, after) } : { before, differences: ['removed'] };
  });
  for (const after of remaining) pairs.push({ after, differences: ['added'] });
  return { reassigned, pairs };
}
