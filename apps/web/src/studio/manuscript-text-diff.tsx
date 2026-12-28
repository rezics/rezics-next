import { graphemes } from '../threads/prose-prefix';
import type { Locale } from '../paraglide/runtime.js';

type Run = { text: string; changed: boolean };
type Token = { text: string; id: number };

// Align words and punctuation, not the intervening spaces. In particular, a shared
// space inside two different phrases should not split a single replacement in two.
function align(left: string, right: string, locale: Locale) {
  if (Math.max(left.length, right.length) > 8192) return null;
  const words = new Intl.Segmenter(locale, { granularity: 'word' });
  const ids = new Map<string, number>();
  function tokenize(text: string) {
    const tokens: Token[] = [];
    for (const { segment } of words.segment(text)) {
      if (tokens.length === 1024) return null;
      const id = ids.get(segment) ?? (/^\s+$/u.test(segment) ? 0 : ids.size + 1);
      ids.set(segment, id);
      tokens.push({ text: segment, id });
    }
    return tokens;
  }
  const a = tokenize(left);
  const b = tokenize(right);
  if (!a || !b) return null;
  const cols = b.length + 1;
  const cells = (a.length + 1) * cols;
  if (cells > 65536) return null;

  // Longest common subsequence over interned tokens. Cap both work and storage
  // before allocating the table. On ties keep the earliest exact match.
  const scores = new Uint16Array(cells);
  const match = (i: number, j: number) => a[i]!.id !== 0 && a[i]!.id === b[j]!.id;
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const at = i * cols + j;
      scores[at] = match(i, j) ? 1 + scores[at + cols + 1]! : Math.max(scores[at + cols]!, scores[at + 1]!);
    }
  }
  const before: Run[] = [];
  const after: Run[] = [];
  let i = 0;
  let j = 0;
  function write(runs: Run[], from: number, to: number, tokens: Token[], changed: boolean) {
    if (to > from)
      runs.push({
        text: tokens
          .slice(from, to)
          .map((token) => token.text)
          .join(''),
        changed,
      });
  }
  while (i < a.length || j < b.length) {
    let startA = i;
    let startB = j;
    while (i < a.length && j < b.length && !match(i, j)) {
      const at = i * cols + j;
      if (scores[at + cols]! >= scores[at + 1]!) i++;
      else j++;
    }
    if (i === a.length || j === b.length) {
      i = a.length;
      j = b.length;
    }
    // Retain identical whitespace at the edges of each gap, including newlines.
    while (startA < i && startB < j && a[startA]!.text === b[startB]!.text) {
      const run = { text: a[startA++]!.text, changed: false };
      before.push(run);
      after.push(run);
      startB++;
    }
    let endA = i;
    let endB = j;
    while (endA > startA && endB > startB && a[endA - 1]!.text === b[endB - 1]!.text) {
      endA--;
      endB--;
    }
    write(before, startA, endA, a, true);
    write(after, startB, endB, b, true);
    if (i < a.length) {
      i++;
      j++;
    }
    write(before, endA, i, a, false);
    write(after, endB, j, b, false);
  }
  return { before, after };
}

export function comparePassages(before: string, after: string, locale: Locale, excerpt = false, excerptLength = 256) {
  let offset = 0;
  const length = Math.min(before.length, after.length);
  while (offset < length && before[offset] === after[offset]) offset++;
  let suffix = 0;
  while (suffix < length - offset && before.at(-suffix - 1) === after.at(-suffix - 1)) suffix++;

  // Locate distant edits in one scan. Leave context for word boundaries on both sides.
  const start = graphemes.segment(before).containing(Math.max(0, offset - 48))?.index ?? 0;
  let trim = Math.max(0, suffix - 48);
  if (
    trim &&
    [before, after].some((text) => {
      const cut = text.length - trim;
      return graphemes.segment(text).containing(cut)?.index !== cut;
    })
  )
    trim = 0;
  const middle = (text: string) => text.slice(start, text.length - trim);
  const aligned = align(middle(before), middle(after), locale);

  function display(text: string, runs: Run[] | undefined) {
    const result: Run[] = [];
    const end =
      excerpt && text.length > start + excerptLength
        ? graphemes.segment(text).containing(start + excerptLength)!.index
        : text.length;
    if (start) result.push({ text: excerpt ? '…' : text.slice(0, start), changed: false });
    let cursor = start;
    for (const run of runs ?? []) {
      if (cursor >= end) break;
      result.push({ text: run.text.slice(0, end - cursor), changed: run.changed });
      cursor += run.text.length;
    }
    if (cursor < end) result.push({ text: text.slice(cursor, end), changed: false });
    if (end < text.length) result.push({ text: '…', changed: false });
    return result;
  }
  return { before: display(before, aligned?.before), after: display(after, aligned?.after), limited: !aligned };
}

export function ComparedText({ runs }: { runs: Run[] }) {
  return (
    <p dir="auto" className="text-base leading-6 whitespace-pre-wrap wrap-anywhere">
      {runs.map(({ text, changed }, index) =>
        changed ? (
          <mark key={index} className="bg-muted font-bold text-foreground underline decoration-2 underline-offset-4">
            {text}
          </mark>
        ) : (
          text
        ),
      )}
    </p>
  );
}
