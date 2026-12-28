import type { Text } from '@codemirror/state';
import { fullPreview } from './markdown-buffer.ts';

// Bound both the number of blocks mounted and the cost of a single huge line.
// The excerpt is a reading aid only. File commands always use the full buffer.
const maxLines = 500;
const maxChars = 64_000;

export function excerpt(doc: Text, at: number, previous: boolean) {
  if (fullPreview(doc)) return { from: 0, to: doc.length };
  if ((previous && at > 0) || at === doc.length) {
    const first = Math.max(1, doc.lineAt(at).number - maxLines);
    const start = Math.max(doc.line(first).from, at - maxChars);
    const line = doc.lineAt(start);
    const from = start > line.from && line.to + 1 < at ? line.to + 1 : start;
    return { from, to: at };
  }
  const from = at;
  const line = doc.lineAt(from).number;
  let to = Math.min(doc.length, from + maxChars);
  if (line + maxLines <= doc.lines) to = Math.min(to, doc.line(line + maxLines).from);
  const boundary = doc.lineAt(to).from;
  if (to < doc.length && boundary > from) to = boundary;
  return { from, to };
}
