import { expect, test } from 'bun:test';
import { normalizeDocument } from '@rezics/document';
import type { Editor } from '@tiptap/core';
import { undo } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';
import { act, createRef, useState } from 'react';
import { preparePassageEdit, type PassageEditReader } from '../src/components/editor-passage-edit.ts';
import { maxSnapshotBytes } from '../src/components/rich-text-editor-snapshot.ts';
import { editorRoot } from './helpers/editor-dom.ts';
import { editorStateFixture } from './helpers/editor-state.ts';

test(
  'a passage edit follows the exact selected occurrence and returns the revised selection in one undo step',
  () =>
    editorRoot(async (host, root) => {
      const { RichTextEditor } = await import('../src/components/rich-text-editor.tsx');
      let published = normalizeDocument({
        version: 'rezics-document-v1',
        profile: 'blocks',
        doc: {
          type: 'doc',
          content: [
            { type: 'heading', attrs: { id: 'forecast', level: 2 }, content: [{ type: 'text', text: 'Rain, Rain' }] },
            {
              type: 'paragraph',
              attrs: { id: 'body' },
              content: [
                { type: 'text', text: 'then ' },
                { type: 'text', text: 'Rain', marks: [{ type: 'bold' }] },
                { type: 'text', text: ' again.' },
                { type: 'text', text: ' Hidden', marks: [{ type: 'spoiler' }] },
              ],
            },
          ],
        },
      });
      const read = createRef<PassageEditReader>();
      function Draft() {
        const [value, setValue] = useState(published);
        return (
          <RichTextEditor
            label="Draft"
            toolbar="never"
            value={value}
            passageEditRef={read}
            onChange={(snapshot) => {
              published = snapshot;
              setValue(snapshot);
            }}
          />
        );
      }
      const capture = () => {
        const result = read.current!(published);
        if (!result || typeof result === 'string') throw new Error('Expected an editable passage');
        return result;
      };
      await act(async () => root.render(<Draft />));
      const { editor } = host.querySelector('.tiptap') as HTMLElement & { editor: Editor };
      editor.view.setProps({ handleScrollToSelection: () => true });
      const original = editor.state.doc;
      const select = (anchor: number, head: number) =>
        editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(original, anchor, head)));
      await act(async () => {
        expect(read.current!(published)).toBe('missing');
        select(1, original.content.size - 1);
        expect(read.current!(published)).toBe('unsupported');
        select(1, 5);
        const first = capture();
        select(7, 11);
        expect(first.replace([{ part: 1, text: 'Snow' }])).toBe(false);
        select(original.child(0).nodeSize + 1 + 'then Rain'.length, 7);
        const passage = capture();
        expect(passage.parts).toEqual(['Rain', 'then ', 'Rain']);
        expect(
          passage.replace([
            { part: 3, text: 'Thunder' },
            { part: 1, text: 'Snow' },
          ]),
        ).toBe(true);
        expect(passage.current()).toBe(false);
      });
      expect(published.doc.content?.[0]?.content?.[0]?.text).toBe('Rain, Snow');
      expect(published.doc.content?.[1]).toMatchObject({
        attrs: { id: 'body' },
        content: [
          { text: 'then ' },
          { text: 'Thunder', marks: [{ type: 'bold' }] },
          { text: ' again.' },
          { text: ' Hidden', marks: [{ type: 'spoiler' }] },
        ],
      });
      const followup = capture();
      expect(followup.parts).toEqual(['Snow', 'then ', 'Thunder']);
      expect(editor.state.selection.head).toBe(7);
      await act(async () => {
        expect(undo(editor.state, editor.view.dispatch)).toBe(true);
        expect(editor.state.doc.eq(original)).toBe(true);
        expect(followup.replace([{ part: 3, text: 'Sun' }])).toBe(false);
        expect(read.current!(published)).toBeNull();
      });
    }),
  15_000,
);

test('oversized selections and edits exceeding the whole document budget are refused intact', () => {
  const fixture = editorStateFixture({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a'.repeat(maxSnapshotBytes - 512) }] }],
  });
  const { editor } = fixture;
  const original = editor.state.doc;
  const read = () =>
    preparePassageEdit(
      editor,
      () => true,
      () => {},
    );
  fixture.select(TextSelection.create(original, 1, 4002));
  expect(read()).toBe('limit');
  fixture.select(TextSelection.create(original, 1, 2));
  const passage = read();
  if (!passage || typeof passage === 'string') throw new Error('Expected an editable passage');
  expect(passage.replace([{ part: 1, text: '字'.repeat(4000) }])).toBe(false);
  expect(editor.state.doc).toBe(original);
});
