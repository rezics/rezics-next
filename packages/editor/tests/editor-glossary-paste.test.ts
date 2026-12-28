import { expect, test } from 'bun:test';
import { applyGlossaryPaste, previewGlossaryPaste } from '../src/components/editor-glossary-paste.ts';
import { editorStateFixture } from './helpers/editor-state.ts';

test('reordered glossary IDs distinguish a revised sense, an unchanged sense and a hidden translation', () => {
  const note = editorStateFixture({ type: 'doc', content: [{ type: 'paragraph' }] });
  const initial = previewGlossaryPaste(
    note.editor.state.doc,
    'L1\t등불\t提灯\nL2\t등불\t灯火\nL3\t밤\t夜晚',
    'identified',
    'ko',
    'zh-Hans',
  );
  if ('error' in initial) throw new Error(initial.error);
  const all = new Set([1, 2, 3]);
  expect(applyGlossaryPaste(note.editor, initial.preview, all, () => true)).toBe('applied');

  const { editor } = editorStateFixture(note.snapshot().doc);
  const { doc, schema, tr } = editor.state;
  const end = doc.content.size - 1;
  editor.view.dispatch(tr.addMark(end - '夜晚'.length, end, schema.marks.spoiler!.create()));
  const before = editor.state.doc;
  const next = previewGlossaryPaste(
    before,
    'L2\t등불\t烛光\nL1\t등불\t提灯\nL3\t밤\t夜',
    'identified',
    'ko',
    'zh-Hans',
  );
  if ('error' in next) throw new Error(next.error);
  expect(next.preview.entries.map((entry) => entry.match)).toEqual([
    { source: '등불', reading: '', translation: '灯火', sourceLocale: 'ko', translationLocale: 'zh-Hans' },
    'same',
    'inspect',
  ]);
  expect(applyGlossaryPaste(editor, next.preview, all, () => true)).toBe('invalid');
  expect(editor.state.doc).toBe(before);
});
