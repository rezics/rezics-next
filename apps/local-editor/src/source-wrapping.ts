import { StateField, type Text } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { textSize } from './text-window.ts';

// CodeMirror virtualizes long wrapped lines. Its height estimates can put a
// jump to the following line off screen even after scrolling to the selection.
// Use horizontal scrolling for these documents and restore wrapping on edits.
function longLines(doc: Text, first = 1, last = doc.lines) {
  if (first > last || doc.length <= textSize) return 0;
  let count = 0;
  for (const line of doc.iterLines(first, last + 1)) {
    if (line.length > textSize) count++;
  }
  return count;
}

export const sourceWrapping = StateField.define<number>({
  create: (state) => longLines(state.doc),
  update(count, transaction) {
    if (!transaction.docChanged) return count;
    const before = transaction.startState.doc;
    const after = transaction.newDoc;
    // A batch can touch the same paragraph many times or join several
    // paragraphs. Count the union of touched lines once on each side.
    let oldLast = 0;
    let newLast = 0;
    transaction.changes.iterChangedRanges((from, to, start, end) => {
      const oldFirst = Math.max(oldLast + 1, before.lineAt(from).number);
      const newFirst = Math.max(newLast + 1, after.lineAt(start).number);
      oldLast = before.lineAt(to).number;
      newLast = after.lineAt(end).number;
      count += longLines(after, newFirst, newLast) - longLines(before, oldFirst, oldLast);
    });
    return count;
  },
  provide: (field) =>
    EditorView.contentAttributes.from(field, (count) => ({
      class: count ? '' : 'cm-lineWrapping',
    })),
});
