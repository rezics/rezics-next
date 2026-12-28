import { expect, test } from 'bun:test';
import { Editor, getSchema } from '@tiptap/core';
import { act } from 'react';
import { documentExtensionsForProfile } from '../src/components/document-extensions.ts';
import { editorOutline } from '../src/components/editor-outline.tsx';
import { editorWorkbenchLabels } from '../src/components/editor-workbench-labels.ts';
import { editorDOM } from './helpers/editor-dom.ts';

const schema = getSchema(documentExtensionsForProfile('blocks'));

test('passage counts use text code points across breaks and blocks after a long UTF-16 prefix', () => {
  const heading = schema.node('heading', { level: 2 }, schema.text('A!'));
  const prefix = '🚀 '.repeat(300);
  const doc = schema.node('doc', null, [
    heading,
    schema.node('paragraph', null, [schema.text(prefix + '序 '), schema.node('hardBreak'), schema.text('👩‍🚀')]),
    schema.node('paragraph', null, schema.text('，\u3000e\u0301!')),
  ]);
  const outline = editorOutline(doc);
  expect(outline.characters).toBe(310);
  expect(outline.charactersWithSpaces).toBe(612);
  // From 序 through the combining accent, leaving the final punctuation out.
  expect(outline.selectedCharacters(heading.nodeSize + 1 + prefix.length, doc.content.size - 2)).toEqual({
    withoutSpaces: 7,
    withSpaces: 9,
  });
});

test('outline findings use stable document order and treat semantic inline content as nonempty', () => {
  const doc = schema.node('doc', null, [
    schema.node('heading', { id: 'opening', level: 2 }, schema.text('Opening')),
    schema.node('heading', { id: 'blank', level: 4 }, [schema.text('  '), schema.node('hardBreak')]),
    schema.node('heading', { id: 'shallower', level: 3 }, schema.text('Shallower')),
    schema.node(
      'heading',
      { id: 'mention', level: 5 },
      schema.node('mention', { accountId: '00000000-0000-4000-8000-000000000000' }),
    ),
    schema.node('heading', { id: 'reset', level: 1 }, schema.text('Reset')),
  ]);
  const outline = editorOutline(doc, 'en');
  expect(
    outline.issues.map((issue) => [
      issue.kind,
      issue.heading.id,
      issue.number,
      issue.kind === 'skipped' ? issue.previousLevel : null,
    ]),
  ).toEqual([
    ['empty', 'blank', 2, null],
    ['skipped', 'blank', 2, 2],
    ['skipped', 'mention', 4, 3],
  ]);
  expect(outline.words).toBe(3);
});

test('opening skips and findings beyond the outline tree remain locatable under the display bound', () => {
  const opening = schema.node('heading', { id: 'opening', level: 3 }, schema.text('Opening'));
  expect(editorOutline(schema.node('doc', null, opening)).issues[0]).toMatchObject({
    kind: 'skipped',
    number: 1,
    previousLevel: null,
  });
  const doc = schema.node(
    'doc',
    null,
    Array.from({ length: 520 }, (_, index) =>
      schema.node('heading', { id: `heading-${index}`, level: 1 }, index < 256 ? schema.text('Heading') : undefined),
    ),
  );
  const outline = editorOutline(doc);
  expect(outline.headings).toHaveLength(256);
  expect(outline.issues).toHaveLength(256);
  expect(outline.totalIssues).toBe(264);
  expect(outline.issues[0]).toMatchObject({ heading: { id: 'heading-256' }, number: 257 });
});

test('a finding jumps to the stable live heading even when its outline branch is collapsed', () =>
  editorDOM(async () => {
    const { createRoot } = await import('react-dom/client');
    const { EditorOutline } = await import('../src/components/editor-outline.tsx');
    const editorElement = document.body.appendChild(document.createElement('div'));
    const outlineElement = document.body.appendChild(document.createElement('div'));
    const editor = new Editor({
      element: editorElement,
      extensions: documentExtensionsForProfile('blocks'),
      injectCSS: false,
      editorProps: { handleScrollToSelection: () => true },
      content: {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { id: 'opening', level: 2 }, content: [{ type: 'text', text: 'Opening' }] },
          { type: 'heading', attrs: { id: 'skipped', level: 4 }, content: [{ type: 'text', text: 'Skipped' }] },
        ],
      },
    });
    const root = createRoot(outlineElement);
    try {
      await act(async () =>
        root.render(<EditorOutline editor={editor} labels={editorWorkbenchLabels} isCurrent={() => true} />),
      );
      const collapse = outlineElement.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')!;
      await act(async () => collapse.click());
      expect([...outlineElement.querySelectorAll('button')].some((button) => button.textContent === 'Skipped')).toBe(
        false,
      );
      const finding = [...outlineElement.querySelectorAll('button')].find(
        (button) => button.textContent === 'Heading 2 jumps from H2 to H4',
      )!;
      await act(async () => {
        editor.view.dispatch(
          editor.state.tr.insert(0, editor.schema.node('paragraph', { id: 'shift' }, editor.schema.text('Shift'))),
        );
        const shifted = editor.state.doc;
        finding.click();
        expect(editor.state.doc).toBe(shifted);
        expect(editor.state.selection.$head.parent.attrs.id).toBe('skipped');
        expect(editor.state.selection.$head.parentOffset).toBe(0);
      });
    } finally {
      await act(async () => root.unmount());
      editor.destroy();
      editorElement.remove();
      outlineElement.remove();
    }
  }));

test('word target progress reuses the live count in the editor language', () =>
  editorDOM(async () => {
    const { createRoot } = await import('react-dom/client');
    const { EditorOutline } = await import('../src/components/editor-outline.tsx');
    const editorElement = document.body.appendChild(document.createElement('div'));
    const outlineElement = document.body.appendChild(document.createElement('div'));
    const editor = new Editor({
      element: editorElement,
      extensions: documentExtensionsForProfile('blocks'),
      injectCSS: false,
      editorProps: { attributes: { lang: 'zh-Hant' } },
      content: {
        type: 'doc',
        content: [{ type: 'paragraph', attrs: { id: 'body' }, content: [{ type: 'text', text: '你好世界' }] }],
      },
    });
    const root = createRoot(outlineElement);
    const count = editorOutline(editor.state.doc, 'zh-Hant').words;
    expect(count).toBe(2);
    try {
      await act(async () =>
        root.render(
          <EditorOutline
            editor={editor}
            labels={editorWorkbenchLabels}
            isCurrent={() => true}
            wordTarget={{ words: 3, progressLabel: '{count} of {target} words', settings: null }}
          />,
        ),
      );
      const progress = outlineElement.querySelector('progress')!;
      expect(progress.value).toBe(count);
      expect(progress.max).toBe(3);
      expect(progress.getAttribute('aria-valuetext')).toBe('2 of 3 words');
      await act(async () => {
        editor.view.dispatch(editor.state.tr.insertText(' one two', 5));
      });
      expect(progress.value).toBe(3);
      expect(progress.getAttribute('aria-valuetext')).toBe('4 of 3 words');
    } finally {
      await act(async () => root.unmount());
      editor.destroy();
      editorElement.remove();
      outlineElement.remove();
    }
  }));
