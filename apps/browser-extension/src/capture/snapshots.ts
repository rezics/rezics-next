import { readingParts, excerpt, highlightError, location, savedText, type Highlight } from './highlights';
import type { ClipCursor, SavedClip } from './saved';
import type { CaptureServices } from './services';

export type Copy = Pick<SavedClip, 'id' | 'revision' | 'title' | 'mode' | 'captured'>;
export type Transfer = {
  source: Copy;
  target: Copy;
  choice: { kind: 'annotation' } | { kind: 'highlight'; original: number; start: number; words: string; note: boolean };
};

export async function copies(
  port: Pick<CaptureServices, 'scanClips'>,
  target: SavedClip,
  marked: boolean,
  after: ClipCursor | undefined,
  signal: AbortSignal,
) {
  const rows: (Copy & { sample: string; count: number; annotated: boolean })[] = [];
  let next: ClipCursor | undefined;
  await port.scanClips(after, false, signal, (item) => {
    if (item.id === target.id || item.url !== target.url || !savedText(item)) return false;
    const count = item.highlights?.length ?? 0;
    const annotated = !!item.note.trim();
    if (marked && !count && !annotated) return false;
    if (rows.length === 6) {
      const last = rows.at(-1)!;
      next = [last.captured, last.id];
      return true;
    }
    const { id, revision, captured, title, mode } = item;
    rows.push({ id, revision, captured, title, mode, count, annotated, sample: savedText(item).slice(0, 100) });
    return false;
  });
  return { rows, next };
}

// Run against both records read inside the write transaction. Never accept replacement clip contents.
export function carry(request: Transfer, source?: SavedClip, target?: SavedClip): SavedClip {
  if (!source || source.id !== request.source.id || source.revision !== request.source.revision)
    throw Error('The source was changed or deleted. Choose a saved copy again.');
  if (!target || target.id !== request.target.id || target.revision !== request.target.revision)
    throw Error('The destination was changed or deleted. Return to Saved and reopen it.');
  if (source.id === target.id || source.url !== target.url || !savedText(source) || !savedText(target))
    throw Error('Choose two saved texts with the same source address.');
  const { choice } = request;
  const next = { ...target, revision: target.revision + 1 };
  if (choice.kind === 'annotation') {
    if (!source.note.trim() || target.note) throw Error('Copy an annotation only to an empty note.');
    return { ...next, note: source.note };
  }
  if (target.highlightDraft) throw Error('Finish the unfinished highlight in the destination first.');
  const original = source.highlights?.find((mark) => mark.start === choice.original);
  if (!original) throw Error('Choose a saved highlight.');
  const body = savedText(target);
  const { start, words } = choice;
  const mark: Highlight = { start, end: start + words.length, note: choice.note ? original.note : '' };
  if (excerpt(body, mark) !== words) throw Error('Choose the exact words in the destination.');
  const highlights = [...(target.highlights ?? []), mark].sort((a, b) => a.start - b.start);
  const error = highlightError(body, highlights);
  if (error) throw Error(error);
  const parts = readingParts(body);
  const { offset, part } = location(parts, start);
  if (mark.end > offset + parts[part]!.length) throw Error('Choose shorter words within one reading part.');
  return { ...next, highlights };
}

// Include overlapping occurrences. Never choose the first match on the reader's behalf.
export function occurrences(text: string, words: string) {
  const starts: number[] = [];
  if (words.trim()) {
    for (let at = text.indexOf(words); at !== -1; at = text.indexOf(words, at + 1)) starts.push(at);
  }
  return starts;
}

export type Change = { start: number; end: number };
type Pair = [Change, Change];

// Retain unchanged edges even on very long articles. Compare interior words only within
// a fixed memory budget, otherwise present the entire differing region for paged review.
export function differences(a: string, b: string): { changes: Pair[]; grouped?: boolean } {
  if (a === b) return { changes: [] };
  let start = 0;
  let left = a.length;
  let right = b.length;
  while (start < left && a[start] === b[start]) start++;
  while (left > start && right > start && a[left - 1] === b[right - 1]) {
    left--;
    right--;
  }
  const boundary = (char: string | undefined) => !char || /\s/u.test(char);
  while (start && !boundary(a[start - 1]) && (!boundary(a[start]) || !boundary(b[start]))) start--;
  while (left < a.length && !boundary(a[left]) && (!boundary(a[left - 1]) || !boundary(b[right - 1]))) {
    left++;
    right++;
  }

  function tokens(text: string, end: number) {
    const result: string[] = [];
    for (const match of text.slice(start, end).matchAll(/\s+|\S+/gu)) {
      if (result.length === 384) return;
      result.push(match[0]);
    }
    return result;
  }
  const x = tokens(a, left);
  const y = tokens(b, right);
  if (!x || !y)
    return {
      grouped: true,
      changes: [
        [
          { start, end: left },
          { start, end: right },
        ],
      ],
    };

  const lengths = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      lengths[i]![j] = x[i] === y[j] ? 1 + lengths[i + 1]![j + 1]! : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!);
    }
  }
  let i = 0,
    j = 0,
    from = start,
    to = start;
  const changes: Pair[] = [];
  while (i < x.length || j < y.length) {
    if (x[i] === y[j]) {
      from += x[i++]!.length;
      to += y[j++]!.length;
      continue;
    }
    const old = from;
    const current = to;
    while (x[i] !== y[j]) {
      if (j === y.length || (i < x.length && lengths[i + 1]![j]! >= lengths[i]![j + 1]!)) from += x[i++]!.length;
      else to += y[j++]!.length;
    }
    changes.push([
      { start: old, end: from },
      { start: current, end: to },
    ]);
  }
  return { changes };
}
