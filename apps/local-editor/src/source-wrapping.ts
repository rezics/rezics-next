import { StateField } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { lineCount } from './line-count.ts';
import { textSize } from './text-window.ts';

// CodeMirror virtualizes long wrapped lines. Its height estimates can put a
// jump to the following line off screen even after scrolling to the selection.
// Use horizontal scrolling for these documents and restore wrapping on edits.
export const sourceWrapping = StateField.define<number>({
  ...lineCount((line) => line.length > textSize, textSize + 1),
  provide: (field) =>
    EditorView.contentAttributes.from(field, (count) => ({
      class: count ? '' : 'cm-lineWrapping',
    })),
});
