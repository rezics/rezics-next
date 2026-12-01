import { expect, test } from 'bun:test';
import { getSchema } from '@tiptap/core';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { documentExtensionsForProfile } from '../src/components/document-extensions.ts';
import { editedBlockPosition, resolveEditPosition } from '../src/components/editor-edit-position.ts';

const schema = getSchema(documentExtensionsForProfile('blocks'));
function document(blocks: readonly (readonly [string, string])[]) {
  return schema.node(
    'doc',
    null,
    blocks.map(([id, text]) => schema.node('paragraph', { id }, [schema.text(text)])),
  );
}

test('records a changed text block and ignores moving its mounted selection', () => {
  const doc = document([
    ['first', 'Alpha'],
    ['second', 'Beta'],
  ]);
  const initial = EditorState.create({ schema, doc });
  const betaStart = doc.firstChild!.nodeSize + 1;
  const moved = initial.tr.setSelection(TextSelection.create(doc, betaStart + 2));
  const working = initial.apply(moved);
  expect(editedBlockPosition(working, moved)).toBeNull();

  const entered = working.tr.insertText('X');
  const afterEntry = working.apply(entered);
  expect(editedBlockPosition(afterEntry, entered)).toEqual({ blockId: 'second', offset: 3 });

  const elsewhere = afterEntry.tr.insertText('Y', 3);
  expect(editedBlockPosition(afterEntry.apply(elsewhere), elsewhere)).toEqual({ blockId: 'first', offset: 3 });
});

test('finds the exact surviving block after reordering, clamps shortened text and respects Unicode', () => {
  const reopened = document([
    ['second', 'x😀'],
    ['first', 'Alpha'],
  ]);
  const shortened = resolveEditPosition(reopened, { blockId: 'second', offset: 99 });
  expect(shortened).toBe(4);
  expect(resolveEditPosition(reopened, { blockId: 'second', offset: 2 })).toBe(4);
  expect(resolveEditPosition(reopened, { blockId: 'first', offset: 2 })).toBe(reopened.firstChild!.nodeSize + 3);
  expect(resolveEditPosition(reopened, { blockId: 'removed', offset: 2 })).toBeNull();
  expect(resolveEditPosition(reopened, { blockId: 'second', offset: -1 })).toBeNull();
  const duplicate = document([
    ['second', 'one'],
    ['second', 'two'],
  ]);
  expect(resolveEditPosition(duplicate, { blockId: 'second', offset: 0 })).toBeNull();
});
