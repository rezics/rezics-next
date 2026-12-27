import { redo, undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { expect, test } from 'bun:test';
import { moveTransaction } from '../src/scene-history.ts';
import { planMove } from '../src/scene-move.ts';
import { manuscriptChanges } from '../src/manuscript-changes.ts';
import { reviewedDraft } from '../src/reviewed-draft.ts';
import { markdownBuffer, markdownSource, reviewTransaction } from '../src/markdown-buffer.ts';

function buffer(source: string) {
  let state = EditorState.create({ doc: source, extensions: markdownBuffer(source) });
  return {
    source: () => markdownSource(state),
    apply(draft: ReturnType<typeof reviewedDraft>) {
      state = reviewTransaction(state, draft)!.state;
    },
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

test('one undo recovers the unsaved reading after two choices shift mixed line endings', () => {
  const original = '\uFEFF# 朝\r\n鐘\r\n鐘\r\n\nA\rB';
  const manuscript = buffer(original);
  manuscript.edit(8, 8, ' 🔔');
  const mine = '\uFEFF# 朝\r\n鐘\r\n鐘 🔔\r\n\nA\rB';
  const disk = '\uFEFF# 朝\r\n風\n鐘\r\n鐘\r\n\nقصة\nB';
  const draft = reviewedDraft(
    mine,
    disk,
    manuscriptChanges(mine, disk)!,
    new Map([
      [0, 'disk'],
      [1, 'mine'],
      [2, 'disk'],
    ]),
  );
  const combined = '\uFEFF# 朝\r\n風\n鐘\r\n鐘 🔔\r\n\nقصة\nB';
  manuscript.apply(draft);
  expect(manuscript.source()).toBe(combined);
  manuscript.undo();
  expect(manuscript.source()).toBe(mine);
  manuscript.redo();
  expect(manuscript.source()).toBe(combined);
});

test('a selection through the last break follows the complete section to the next heading', () => {
  const source = '# Chapter\r\n## Dawn\nThe first note.\n## Noon\rThe bell.\n## Dusk\nThe second note.\r\n';
  const state = EditorState.create({ doc: source, extensions: markdownBuffer(source) });
  const selected = state.update({
    selection: { anchor: state.doc.line(2).from, head: state.doc.line(4).from },
  }).state;
  const review = planMove(source, { line: 2, direction: 'down' });
  if (typeof review === 'string') throw new Error(review);
  const moved = moveTransaction(selected, source, review)!.state;
  expect(markdownSource(moved)).toBe(
    '# Chapter\r\n## Noon\rThe bell.\n## Dawn\nThe first note.\n## Dusk\nThe second note.\r\n',
  );
  expect(moved.sliceDoc(moved.selection.main.from, moved.selection.main.to)).toBe('## Dawn\nThe first note.\n');
});
