import type { Section } from '@rezics/document/markdown-outline';
import { rawBoundary } from './text-window.ts';

export function sectionTitle(item: Section, limit = 240) {
  const end = rawBoundary(item.title, limit);
  return end < item.title.length ? item.title.slice(0, end) + '…' : item.title;
}

export function sectionContext(item: Section) {
  const names = [];
  for (let parent = item.parent; parent; parent = parent.parent)
    names.unshift(sectionTitle(parent, 96) || 'Untitled heading');
  return names.join(' / ');
}

export function opening(source: string, item: Section) {
  const end = Math.min(item.to, rawBoundary(source, item.body + 128));
  return source
    .slice(item.body, end)
    .trim()
    .split(/[\r\n]/, 1)[0]!;
}

export function sectionIndex(rows: Section[], line: number) {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (rows[middle]!.line < line) low = middle + 1;
    else high = middle;
  }
  return low;
}

// Check both neighbours before adding a range. A parent must never silently
// expand a choice or include the same child a second time.
export function placement(selected: Section[], item: Section) {
  const low = sectionIndex(selected, item.line);
  const next = selected[low];
  const previous = selected[low - 1];
  const checked = next?.line === item.line;
  const overlap =
    previous && previous.to > item.from ? previous : !checked && next && next.from < item.to ? next : null;
  return { index: low, checked, overlap };
}

export function toggleSection(selected: Section[], item: Section) {
  const { index, checked, overlap } = placement(selected, item);
  if (overlap) return selected;
  const changed = selected.slice();
  if (checked) changed.splice(index, 1);
  else changed.splice(index, 0, item);
  return changed;
}

export function prepareProof(source: string, selected: Section[]) {
  // A non-final section already ends with its original line break.
  return { source, parts: selected.map(({ from, to }) => source.slice(from, to)) };
}

export type ChapterProof = ReturnType<typeof prepareProof>;
