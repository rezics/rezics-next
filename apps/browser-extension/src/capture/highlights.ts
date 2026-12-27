import type { SavedClip } from './saved';

// UTF-16 offsets in the immutable saved string, never in the source page or a rendered line.
export type Highlight = { start: number; end: number; note: string };
export const highlightLimit = 48;
export const noteLimit = 512;

export function savedText(item: SavedClip) {
  return item.quote?.exact ?? item.markdown;
}

export function excerpt(text: string, { start, end }: Highlight) {
  return text.slice(start, end);
}

export function location(parts: string[], start: number) {
  let part = 0;
  let offset = 0;
  while (part < parts.length - 1 && offset + parts[part]!.length <= start) {
    offset += parts[part++]!.length;
  }
  const character = Array.from(parts[part]!.slice(0, start - offset)).length + 1;
  return { part, offset, label: 'Part ' + (part + 1) + ' · Character ' + character };
}

export function highlightError(text: string, marks: Highlight[]) {
  if (marks.length > highlightLimit) return 'Remove a highlight first. Each clip holds up to ' + highlightLimit + '.';
  let previous = 0;
  for (const mark of marks) {
    const { start, end, note } = mark;
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end > text.length ||
      end <= start ||
      end - start > 1200 ||
      !excerpt(text, mark).trim() ||
      note.length > noteLimit
    )
      return 'Choose text in this part and shorten the note.';
    if (start < previous) return 'This overlaps another highlight. Edit it or choose different words.';
    previous = end;
  }
}
