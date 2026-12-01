import { redo, undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { expect, test } from 'bun:test';
import { markdownBuffer, markdownSource } from '../src/markdown-buffer.ts';

function buffer(source: string) {
  let state = EditorState.create({ doc: source, extensions: markdownBuffer(source) });
  return {
    source: () => markdownSource(state),
    edit(from: number, to: number, insert: string) {
      state = state.update({ changes: { from, to, insert } }).state;
    },
    undo() {
      undo({
        state,
        dispatch: (transaction) => {
          state = transaction.state;
        },
      });
    },
    redo() {
      redo({
        state,
        dispatch: (transaction) => {
          state = transaction.state;
        },
      });
    },
  };
}

test('editing and undo retain a BOM, mixed line endings and opaque Markdown', () => {
  const original = '\uFEFF# 章\r\n[[opaque]]\nقصة  \rEnd\r\n';
  const manuscript = buffer(original);
  expect(manuscript.source()).toBe(original);

  const replacement = '\uFEFF# 作品\r\n[[opaque]]\nقصة  \rEnd\r\n';
  manuscript.edit(3, 4, '作品');
  expect(manuscript.source()).toBe(replacement);
  manuscript.undo();
  expect(manuscript.source()).toBe(original);
  manuscript.redo();
  expect(manuscript.source()).toBe(replacement);
});

test('undo restores the exact deleted line break and redo removes it', () => {
  const original = 'A\r\nB\nC\rD';
  const manuscript = buffer(original);
  manuscript.edit(3, 4, '');
  expect(manuscript.source()).toBe('A\r\nBC\rD');
  manuscript.undo();
  expect(manuscript.source()).toBe(original);
  manuscript.redo();
  expect(manuscript.source()).toBe('A\r\nBC\rD');
});

test('inserting at a tracked line break preserves both line breaks in order', () => {
  const manuscript = buffer('A\r\nB\nC');
  manuscript.edit(3, 3, '\n');
  expect(manuscript.source()).toBe('A\r\nB\r\n\nC');
  manuscript.undo();
  expect(manuscript.source()).toBe('A\r\nB\nC');
});

test('removing text between bare CR and LF does not collapse two line breaks on reopen', () => {
  const original = 'A\nB\rC\nD';
  const manuscript = buffer(original);
  manuscript.edit(4, 5, '');
  expect(manuscript.source()).toBe('A\nB\r\r\nD');
  expect(buffer(manuscript.source()).source()).toBe('A\nB\r\r\nD');
  manuscript.undo();
  expect(manuscript.source()).toBe(original);
});
