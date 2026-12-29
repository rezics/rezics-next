import { passageKey } from './passage';
import { maxCitations, type Row } from './project';
import { passageMarkers, type Chapter } from './chapters';

export type Byline = 'current' | 'file';

/** Both lists are already admitted. Keep the open order, then append selected passages in file order. */
export function planMerge(
  current: readonly Row[],
  incoming: readonly Row[],
  skipped: ReadonlySet<number>,
  bylines: ReadonlyMap<string, Byline>,
  chapters?: Chapter[],
  fileChapters?: Chapter[],
) {
  const rows = [...current];
  const markers = passageMarkers(incoming, fileChapters);
  const passages = incoming.map((row, index) => {
    const match = current.findIndex((other) => passageKey(other) === passageKey(row));
    const target = match >= 0 ? match : skipped.has(index) ? undefined : rows.push(row) - 1;
    return { row, index, duplicate: match >= 0, target, marker: markers[index] };
  });
  const result = passageMarkers(rows, chapters);
  let unresolved = 0;
  let replacements = 0;
  // Group for credit decisions only. Never use a title, ISBN, external key or in-text number as an ID.
  const groups = [...new Set(incoming.map((row) => row.id))].map((id) => {
    const items = passages.filter(({ row }) => row.id === id);
    const first = items[0]!.row;
    const existing = current.find((row) => row.id === id);
    const active = items.some((item) => item.target !== undefined);
    const conflict =
      active && !!existing && !!first.authors && JSON.stringify(existing.authors) !== JSON.stringify(first.authors);
    const choice = bylines.get(id);
    if (conflict && !choice) unresolved++;
    const replace = conflict && choice === 'file';
    if (replace) replacements++;
    const authors = replace || !existing ? first.authors : existing.authors;
    if (active && existing) {
      const pending = replace && items.some(({ row, target }) => target !== undefined && row.review);
      for (const [index, row] of rows.entries()) {
        if (row.id !== id) continue;
        const { authors: _previous, ...rest } = row;
        rows[index] = { ...rest, ...(authors && { authors }), ...(pending && { review: true }) };
      }
    }
    const kept = current.flatMap((row, index) => (row.id === id ? [index] : []));
    return { id, items, first, existing, kept, conflict, choice, authors };
  });
  const additions = rows.length - current.length;
  const ready = !unresolved && rows.length <= maxCitations && (additions > 0 || replacements > 0);
  return { rows, groups, result, additions, replacements, unresolved, ready };
}
