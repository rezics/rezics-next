import type { Text } from '@codemirror/state';

const blockSize = 32_768;
export const queryLimit = 256;
export const pageSize = 20;

// Keep one checkpoint per matching block. A common character in a large
// manuscript must not allocate a range (or a DOM node) for every occurrence.
export class PassageSearch {
  private readonly pattern: RegExp;
  private readonly blocks: { from: number; to: number; before: number }[] = [];
  private offset = 0;
  total = 0;
  first: number | undefined;

  constructor(
    readonly doc: Text,
    readonly query: string,
    matchCase: boolean,
  ) {
    if (!query || query.length > queryLimit) throw new RangeError('Invalid search length');
    this.pattern = new RegExp(query.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&'), matchCase ? 'gu' : 'giu');
  }

  private *positions(from: number, to: number) {
    // Include the tail of a literal starting just before the block boundary.
    const text = this.doc.sliceString(from, Math.min(this.doc.length, to + this.query.length - 1));
    this.pattern.lastIndex = 0;
    for (let match; (match = this.pattern.exec(text));) {
      if (from + match.index >= to) break;
      yield from + match.index;
    }
  }

  // Yield to input between batches. Dropping this instance cancels the scan.
  scan(caret: number) {
    const deadline = performance.now() + 8;
    while (this.offset < this.doc.length) {
      const from = this.offset;
      const to = Math.min(this.doc.length, from + blockSize);
      const before = this.total;
      this.offset = to;
      for (const position of this.positions(from, to)) {
        if (this.first === undefined && position >= caret) this.first = this.total;
        this.total++;
        this.offset = Math.max(to, position + this.query.length);
      }
      if (this.total > before) this.blocks.push({ from, to, before });
      if (performance.now() >= deadline) break;
    }
    return this.offset >= this.doc.length;
  }

  passage(from: number) {
    const { doc, query } = this;
    const line = doc.lineAt(from);
    const to = from + query.length;
    const before = doc.sliceString(Math.max(line.from, from - 48), from);
    const after = doc.sliceString(to, Math.min(to + 64, line.to));
    return {
      from,
      to,
      line: line.number,
      column: from - line.from + 1,
      before: (from - before.length > line.from ? '…' : '') + before.replace(/^[\uDC00-\uDFFF]/, ''),
      text: doc.sliceString(from, to),
      after: after.replace(/[\uD800-\uDBFF]$/, '') + (to + after.length < line.to ? '…' : ''),
    };
  }

  page(start: number, size: number) {
    const offsets: number[] = [];
    for (const [index, block] of this.blocks.entries()) {
      if ((this.blocks[index + 1]?.before ?? this.total) <= start) continue;
      let ordinal = block.before;
      for (const position of this.positions(block.from, block.to)) {
        if (ordinal++ >= start) offsets.push(position);
        if (offsets.length === size) return offsets;
      }
    }
    return offsets;
  }
}
