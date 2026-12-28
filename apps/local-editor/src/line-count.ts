import type { EditorState, Text, Transaction } from '@codemirror/state';

// A batch can touch the same paragraph many times or join several
// paragraphs. Count the union of touched lines once on each side.
export function lineCount(matches: (line: string) => boolean, minimum = 0) {
  function count(doc: Text, first = 1, last = doc.lines) {
    if (first > last || doc.length < minimum) return 0;
    let total = 0;
    for (const line of doc.iterLines(first, last + 1)) {
      if (matches(line)) total++;
    }
    return total;
  }

  return {
    create: (state: EditorState) => count(state.doc),
    update(total: number, transaction: Transaction) {
      if (!transaction.docChanged) return total;
      const before = transaction.startState.doc;
      const after = transaction.newDoc;
      let oldLast = 0;
      let newLast = 0;
      transaction.changes.iterChangedRanges((from, to, start, end) => {
        const oldFirst = Math.max(oldLast + 1, before.lineAt(from).number);
        const newFirst = Math.max(newLast + 1, after.lineAt(start).number);
        oldLast = before.lineAt(to).number;
        newLast = after.lineAt(end).number;
        total += count(after, newFirst, newLast) - count(before, oldFirst, oldLast);
      });
      return total;
    },
  };
}
