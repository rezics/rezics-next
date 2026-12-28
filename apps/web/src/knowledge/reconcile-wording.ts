const words = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'word' }) : undefined;

// Keep one envelope per writer. Repeated words can let an insertion or deletion
// slide either way. Include every possible placement in the disputed range.
function change(base: string[], next: string[]) {
  const shorter = Math.min(base.length, next.length);
  let left = 0;
  let right = 0;
  while (left < shorter && base[left] === next[left]) left++;
  while (right < shorter && base.at(-1 - right) === next.at(-1 - right)) right++;
  const start = Math.min(left, shorter - right);
  const tail = Math.min(right, shorter - left);
  return { start, end: base.length - tail, words: next.slice(start, next.length - tail).join('') };
}

/** A suggestion only. Require an intact token between edits in the exact same text run. */
export function separateEdits(previous: string, mine: string, saved: string) {
  if (!words || !previous || !mine || !saved || Math.max(previous.length, mine.length, saved.length) > 8192) return;
  const split = (text: string) => Array.from(words.segment(text), ({ segment }) => segment);
  const base = split(previous);
  const a = change(base, split(mine));
  const b = change(base, split(saved));
  const [first, last] = a.start < b.start ? [a, b] : [b, a];
  if (first.end >= last.start) return;
  const result =
    base.slice(0, first.start).join('') +
    first.words +
    base.slice(first.end, last.start).join('') +
    last.words +
    base.slice(last.end).join('');
  if (result.trim() && result !== previous && result !== saved && result !== mine) return result;
}
