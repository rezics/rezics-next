export type Passage = {
  line: number;
  count: number;
  from: number;
  to: number;
  contextFrom: number;
  contextTo: number;
};

export type ManuscriptChange = {
  edits: Passage;
  external: Passage;
  saved?: Passage;
  changed?: 'mine' | 'disk' | 'both';
};

export const comparisonLimit = 2_000_000;
const maxLines = 80_000;
const maxDistance = 400;
const maxPassage = 32_768;

// Include each original line terminator in its identity. A final newline,
// mixed CR/LF and the BOM must not disappear in a source comparison.
function lines(source: string, ids: Map<string, number>) {
  const offsets = [0];
  const keys: number[] = [];
  for (const [line] of source.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)) {
    if (!line) break;
    if (keys.length === maxLines) return null;
    const id = ids.get(line) ?? ids.size;
    ids.set(line, id);
    keys.push(id);
    offsets.push(offsets[keys.length - 1]! + line.length);
  }
  return { offsets, keys };
}

function passage(offsets: number[], start: number, end: number): Passage {
  return {
    line: start + 1,
    count: end - start,
    from: offsets[start]!,
    to: offsets[end]!,
    contextFrom: offsets[Math.max(0, start - 4)]!,
    contextTo: offsets[Math.min(offsets.length - 1, end + 4)]!,
  };
}

// Myers' furthest-reaching paths. Keep one frontier per edit distance so
// backtracking visits only the changed lines, even between distant scenes.
function editsBetween(left: number[], right: number[]) {
  const center = maxDistance + 1;
  const frontier = new Int32Array(2 * center + 1);
  const trace: Int32Array[] = [];
  let remaining = 1_000_000;
  function fromAbove(row: Int32Array, k: number, d: number) {
    return k === -d || (k !== d && row[center + k - 1]! < row[center + k + 1]!);
  }
  for (let d = 0; d <= maxDistance; d++) {
    trace.push(frontier.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = fromAbove(frontier, k, d) ? frontier[center + k + 1]! : frontier[center + k - 1]! + 1;
      let y = x - k;
      while (x < left.length && y < right.length && left[x] === right[y]) {
        if (--remaining < 0) return null;
        x++;
        y++;
      }
      frontier[center + k] = x;
      if (x !== left.length || y !== right.length) continue;

      const changes: { a: number; b: number; endA: number; endB: number }[] = [];
      for (let step = d; step > 0; step--) {
        const row = trace[step]!;
        const diagonal = x - y;
        const insert = fromAbove(row, diagonal, step);
        const previous = diagonal + (insert ? 1 : -1);
        x = row[center + previous]!;
        y = x - previous;
        const endA = x + Number(!insert);
        const endB = y + Number(insert);
        const next = changes.at(-1);
        if (next && next.a === endA && next.b === endB) {
          next.a = x;
          next.b = y;
        } else changes.push({ a: x, b: y, endA, endB });
      }
      return changes.reverse();
    }
  }
  return null;
}

/** A null result requests full text. Never offer an incomplete list of changes. */
export function manuscriptChanges(edits: string, external: string): ManuscriptChange[] | null {
  if (edits === external) return [];
  if (Math.max(edits.length, external.length) > comparisonLimit) return null;
  const ids = new Map<string, number>();
  const left = lines(edits, ids);
  const right = lines(external, ids);
  if (!left || !right) return null;
  const ranges = editsBetween(left.keys, right.keys);
  if (!ranges) return null;
  const changes = [];
  for (const { a, b, endA, endB } of ranges) {
    const edits = passage(left.offsets, a, endA);
    const external = passage(right.offsets, b, endB);
    if (edits.to - edits.from > maxPassage || external.to - external.from > maxPassage) return null;
    changes.push({ edits, external });
  }
  return changes;
}

// Anchor unchanged edges before tracing the middle. Otherwise changing the
// first of two identical lines can match the second to the wrong occurrence.
function sinceSaved(saved: number[], current: number[]) {
  let start = 0;
  let end = 0;
  const limit = Math.min(saved.length, current.length);
  while (start < limit && saved[start] === current[start]) start++;
  while (end < limit - start && saved.at(-1 - end) === current.at(-1 - end)) end++;
  const ranges = editsBetween(saved.slice(start, saved.length - end), current.slice(start, current.length - end))?.map(
    ({ a, endA, b, endB }) => ({ from: start + a, to: start + endA, delta: endB - b - (endA - a) }),
  );
  if (!ranges || saved.length !== current.length || !ranges.some((range) => range.delta)) return ranges;

  // A later correction can put repeated lines inside the changed middle.
  // Prefer the original line numbers only when that alignment is also
  // shortest. A real shift (moving a paragraph) must keep its cheaper path.
  let remaining = ranges.reduce((count, range) => count + range.to - range.from, 0);
  const aligned: typeof ranges = [];
  for (let i = start; i < limit - end; i++) {
    if (saved[i] === current[i]) continue;
    if (--remaining < 0) return ranges;
    const previous = aligned.at(-1);
    if (previous && previous.to === i) previous.to++;
    else aligned.push({ from: i, to: i + 1, delta: 0 });
  }
  return aligned;
}

/** Compare in coordinates of the last successful Open or Save. A null
 * result leaves the ordinary two-way comparison available without advice. */
export function changesSinceSave(saved: string, edits: string, external: string): ManuscriptChange[] | null {
  if (edits === external) return [];
  if (Math.max(saved.length, edits.length, external.length) > comparisonLimit) return null;
  const ids = new Map<string, number>();
  const base = lines(saved, ids);
  const left = lines(edits, ids);
  const right = lines(external, ids);
  if (!base || !left || !right) return null;
  const mine = sinceSaved(base.keys, left.keys);
  const disk = sinceSaved(base.keys, right.keys);
  if (!mine || !disk) return null;
  const ranges = [
    ...mine.map((range) => ({ ...range, mine: true })),
    ...disk.map((range) => ({ ...range, mine: false })),
  ].sort((a, b) => a.from - b.from || a.to - b.to);

  const changes: ManuscriptChange[] = [];
  let leftShift = 0;
  let rightShift = 0;
  let index = 0;
  while (index < ranges.length) {
    const { from } = ranges[index]!;
    const leftStart = from + leftShift;
    const rightStart = from + rightShift;
    let to = from;
    let changedLeft = false;
    let changedRight = false;
    // Adjacent replacements can stand alone. Keep an insertion touching
    // another edit with that edit, including competing inserts at EOF.
    do {
      const range = ranges[index++]!;
      if (range.mine) {
        changedLeft = true;
        leftShift += range.delta;
      } else {
        changedRight = true;
        rightShift += range.delta;
      }
      to = Math.max(to, range.to);
      const next = ranges[index];
      if (!next || next.from > to) break;
      if (next.from === to && next.to !== to && range.from !== to) break;
    } while (index < ranges.length);
    const a = passage(left.offsets, leftStart, to + leftShift);
    const b = passage(right.offsets, rightStart, to + rightShift);
    const original = passage(base.offsets, from, to);
    if ([a, b, original].some((part) => part.to - part.from > maxPassage)) return null;
    if (edits.slice(a.from, a.to) === external.slice(b.from, b.to)) continue;
    if (changes.length === maxDistance) return null;
    changes.push({
      edits: a,
      external: b,
      saved: original,
      changed: changedLeft && changedRight ? 'both' : changedLeft ? 'mine' : 'disk',
    });
  }
  return changes;
}
