import { passageKey } from './passage';
import type { Row } from './project';
import { orderOf, passageMarkers, type Chapter } from './chapters';

function passages(rows: readonly Row[], chapters?: Chapter[]) {
  const markers = passageMarkers(rows, chapters);
  const uses = rows.map(() => [] as [number, string, number][]);
  const parts = chapters ?? [{ title: '', passages: rows.map((_, i) => i + 1) }];
  parts.forEach(({ title, passages }, chapter) =>
    passages.forEach((position, i) => uses[position - 1]!.push([chapter, title, i])),
  );
  return rows.map((row, index) => ({
    ...row,
    marker: markers[index],
    ordered: !!chapters,
    uses: uses[index]!,
    position: index + 1,
  }));
}

type Passage = ReturnType<typeof passages>[number];
type Difference = 'added' | 'removed' | 'number' | 'location' | 'revision' | 'authors' | 'review' | 'position' | 'uses';
type Pair = { before?: Passage; after?: Passage; differences: Difference[] };

function differences(before: Passage, after: Passage) {
  const changes: Difference[] = [];
  if (before.marker && after.marker && before.marker.number !== after.marker.number) changes.push('number');
  if (passageKey(before) !== passageKey(after)) changes.push('location');
  if (before.revision !== after.revision) changes.push('revision');
  if (JSON.stringify(before.authors) !== JSON.stringify(after.authors)) changes.push('authors');
  if (!!before.review !== !!after.review) changes.push('review');
  if (before.position !== after.position) changes.push('position');
  if ((before.ordered || after.ordered) && JSON.stringify(before.uses) !== JSON.stringify(after.uses))
    changes.push('uses');
  return changes;
}

/** Both inputs come from openProject. An ID and location occur together at most once per file. */
export function comparePassages(
  earlier: readonly Row[],
  later: readonly Row[],
  beforeChapters?: Chapter[],
  afterChapters?: Chapter[],
) {
  const left = passages(earlier, beforeChapters);
  const right = passages(later, afterChapters);
  const unique = (rows: readonly Row[], parts?: Chapter[]) => [
    ...new Set(orderOf(rows, parts).map((i) => rows[i]!.id)),
  ];
  const oldIds = unique(earlier, beforeChapters);
  const newIds = unique(later, afterChapters);
  const reassigned = oldIds.flatMap((id, index) => {
    const next = newIds[index];
    return next && next !== id ? [{ number: index + 1, before: id, after: next }] : [];
  });

  // Reserve all exact matches before suggesting a locator change. Never zip repeated rows by order.
  const matched = new Map<Passage, Passage>();
  const remaining = new Set(right);
  for (const before of left) {
    const exact = right.find((row) => passageKey(row) === passageKey(before));
    if (exact) {
      matched.set(before, exact);
      remaining.delete(exact);
    }
  }
  for (const id of new Set(earlier.map((row) => row.id))) {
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
