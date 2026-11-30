import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { documentText, serializeDocument } from '@rezics/document';
import { redo, undo } from '@tiptap/pm/history';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import {
  applyBlockMarkdown,
  captureBlockMarkdown,
  editableBlockMarkdown,
} from '../src/components/editor-block-source.ts';
import { DocumentBody } from '../src/components/document-body.tsx';
import { editorStateFixture } from './helpers/editor-state.ts';

const fixtureDocument = () =>
  editorStateFixture({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'a', lang: 'zh-Hant', dir: 'rtl', textAlign: 'right' },
        content: [{ type: 'text', text: '原稿' }],
      },
      {
        type: 'extensionBlock',
        attrs: {
          id: 'opaque',
          definition: 'example',
          version: '1',
          payload: { detail: [1, 'nested'] },
          fallback: 'Text',
        },
      },
    ],
  });

test('applies a selected block as one undoable edit without changing its identity or the opaque sibling', () => {
  const fixture = fixtureDocument();
  const { editor } = fixture;
  fixture.select(TextSelection.create(editor.state.doc, 2));
  const original = serializeDocument(fixture.snapshot());
  const opaque = editor.state.doc.child(1);
  const target = captureBlockMarkdown(editor, 'blocks')!;
  expect(target.source).toBe('原稿');
  expect(applyBlockMarkdown(editor, target, '新稿 **加粗** *斜體* `x_1`', () => true)).toBe('applied');
  expect(fixture.transactionCount).toBe(2); // Selection and one change.
  expect(editor.state.doc.firstChild?.attrs).toEqual({ id: 'a', lang: 'zh-Hant', dir: 'rtl', textAlign: 'right' });
  expect(editor.state.doc.child(1)).toBe(opaque);
  expect(documentText(fixture.snapshot())).toBe('新稿 加粗 斜體 x_1\nText');
  const marks = editor.state.doc.firstChild!.content.content.flatMap((node) =>
    node.marks.map((mark) => mark.type.name),
  );
  expect(marks).toEqual(['bold', 'italic', 'code']);
  const edited = serializeDocument(fixture.snapshot());
  expect(undo(editor.state, (tx) => editor.view.dispatch(tx))).toBe(true);
  expect(serializeDocument(fixture.snapshot())).toBe(original);
  expect(redo(editor.state, (tx) => editor.view.dispatch(tx))).toBe(true);
  expect(serializeDocument(fixture.snapshot())).toBe(edited);
});

test('rejects unsupported or invalid source, keeps pending target, and does not dispatch after retirement', () => {
  const fixture = fixtureDocument();
  const { editor } = fixture;
  const target = captureBlockMarkdown(editor, 'blocks')!;
  const original = editor.state.doc;
  for (const source of [
    '# Type change',
    'one\n\ntwo',
    '![media](https://example.com/a)',
    'a [link](https://example.com)',
    '>!spoiler!<',
    '[^missing]',
    '[name]: https://example.com',
  ]) {
    expect(applyBlockMarkdown(editor, target, source, () => true)).toBe('invalid');
    expect(editor.state.doc).toBe(original);
  }
  expect(applyBlockMarkdown(editor, target, '原稿', () => true)).toBe('unchanged');
  expect(applyBlockMarkdown(editor, target, 'retired', () => false)).toBe('stale');
  fixture.setEditable(false);
  expect(applyBlockMarkdown(editor, target, 'read only', () => true)).toBe('stale');
  expect(fixture.transactionCount).toBe(0);

  fixture.setEditable(true);
  editor.view.dispatch(editor.state.tr.insertText('newer ', 1));
  expect(applyBlockMarkdown(editor, target, 'stale', () => true)).toBe('stale');
  expect(editor.state.doc.firstChild?.textContent).toBe('newer 原稿');

  const opaquePosition = editor.state.doc.firstChild!.nodeSize;
  fixture.select(NodeSelection.create(editor.state.doc, opaquePosition));
  expect(captureBlockMarkdown(editor, 'blocks')).toBeNull();
});

test('refuses a paragraph with ruby, native styling, or formatting that its projection cannot reproduce', () => {
  const fixture = editorStateFixture({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'ruby' },
        content: [{ type: 'ruby', attrs: { rt: 'かん' }, content: [{ type: 'text', text: '漢' }] }],
      },
      {
        type: 'paragraph',
        attrs: { id: 'styled' },
        content: [{ type: 'text', text: 'styled', marks: [{ type: 'underline' }] }],
      },
      { type: 'paragraph', attrs: { id: 'literal' }, content: [{ type: 'text', text: 'trailing space ' }] },
    ],
  });
  for (const index of [0, 1, 2])
    expect(editableBlockMarkdown(fixture.editor.state.doc.child(index), 'blocks')).toBeNull();
});

test('preserves knowledge notation literally and edits exact fenced LaTeX, without asserting wiki or math rendering', () => {
  const literal = '中 x^2^ H~2~O <sup>2</sup><sub>3</sub> [[Page|txt]] $E=mc^2$';
  const tex = String.raw`\frac{a_{i}}{b^2}` + '\n```\n\n';
  const fixture = editorStateFixture(
    {
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { id: 'literal' }, content: [{ type: 'text', text: literal }] },
        { type: 'codeBlock', attrs: { id: 'equation', language: 'latex' }, content: [{ type: 'text', text: tex }] },
      ],
    },
    'text',
  );
  const { editor } = fixture;
  const plain = captureBlockMarkdown(editor, 'text')!;
  expect(plain.source).toBe(literal);
  expect(applyBlockMarkdown(editor, plain, literal + ' | unchanged syntax', () => true)).toBe('applied');
  expect(editor.state.doc.firstChild?.textContent).toBe(literal + ' | unchanged syntax');
  expect(editor.state.doc.firstChild?.firstChild?.marks).toHaveLength(0);

  const codePosition = editor.state.doc.firstChild!.nodeSize + 1;
  fixture.select(TextSelection.create(editor.state.doc, codePosition));
  const formula = captureBlockMarkdown(editor, 'text')!;
  expect(formula.source).toBe('~~~latex\n' + tex + '\n~~~');
  const edited = String.raw`\begin{aligned} E &= mc^2 \\ H_{2}O \end{aligned}` + '\n\n';
  const source = '~~~latex\n' + edited + '\n~~~';
  expect(applyBlockMarkdown(editor, formula, source, () => true)).toBe('applied');
  expect(editor.state.doc.child(1).attrs.id).toBe('equation');
  expect(editor.state.doc.child(1).attrs.language).toBe('latex');
  expect(editor.state.doc.child(1).textContent).toBe(edited);
  const reader = renderToStaticMarkup(createElement(DocumentBody, { document: fixture.snapshot() }));
  expect(reader).toContain('x^2^ H~2~O &lt;sup&gt;2&lt;/sup&gt;&lt;sub&gt;3&lt;/sub&gt; [[Page|txt]] $E=mc^2$');
  expect(reader).toContain('data-language="latex"');
  expect(reader).not.toContain('<sup>2</sup>');
  expect(editableBlockMarkdown(editor.state.doc.child(1), 'text')).toBe('```latex\n' + edited + '\n```');
});

test('rejects ambiguous notation instead of letting CommonMark remove its source characters', () => {
  const fixture = fixtureDocument();
  const { editor } = fixture;
  const target = captureBlockMarkdown(editor, 'blocks')!;
  const latex = String.raw`\(\frac{a}{b}\)`;
  expect(applyBlockMarkdown(editor, target, latex, () => true)).toBe('invalid');
  expect(applyBlockMarkdown(editor, target, '$a+_b_+c$', () => true)).toBe('invalid');
  expect(applyBlockMarkdown(editor, target, 'x<sup>**2**</sup>', () => true)).toBe('invalid');
  expect(editor.state.doc).toBe(target.doc);
  expect(applyBlockMarkdown(editor, target, '`' + latex + '`', () => true)).toBe('applied');
  expect(editor.state.doc.firstChild?.textContent).toBe(latex);
});

test('relevels a heading and clears to an empty paragraph without losing either stable ID', () => {
  const fixture = editorStateFixture({
    type: 'doc',
    content: [
      { type: 'heading', attrs: { id: 'h', level: 1 }, content: [{ type: 'text', text: 'Heading' }] },
      { type: 'paragraph', attrs: { id: 'p' }, content: [{ type: 'text', text: 'Body' }] },
    ],
  });
  const { editor } = fixture;
  expect(applyBlockMarkdown(editor, captureBlockMarkdown(editor, 'blocks')!, '## 新標題', () => true)).toBe('applied');
  expect(editor.state.doc.firstChild?.attrs.level).toBe(2);
  expect(editor.state.doc.firstChild?.attrs.id).toBe('h');
  fixture.select(TextSelection.create(editor.state.doc, editor.state.doc.firstChild!.nodeSize + 1));
  const paragraph = captureBlockMarkdown(editor, 'blocks')!;
  expect(applyBlockMarkdown(editor, paragraph, '', () => true)).toBe('applied');
  expect(editor.state.doc.child(1).attrs.id).toBe('p');
  expect(editor.state.doc.child(1).content.size).toBe(0);
  expect(captureBlockMarkdown(editor, 'blocks')?.source).toBe('');
});

test('opts in per capture and preserves legacy literals while scripts round-trip through the reader and history', () => {
  const fixture = fixtureDocument();
  const { editor } = fixture;
  const literal = '原稿 x^2^ H~2~O';
  const commonmark = captureBlockMarkdown(editor, 'blocks')!;
  expect(applyBlockMarkdown(editor, commonmark, literal, () => true)).toBe('applied');
  expect(editor.state.doc.firstChild?.firstChild?.marks).toHaveLength(0);
  const before = serializeDocument(fixture.snapshot());
  const opaque = editor.state.doc.child(1);
  const target = captureBlockMarkdown(editor, 'blocks', 'scripts')!;
  expect(target.source).toBe('原稿 x\\^2\\^ H\\~2\\~O');
  expect(applyBlockMarkdown(editor, target, target.source, () => true)).toBe('unchanged');
  const source = target.source + ' | x^**二**^ H~*٢*~O';
  expect(applyBlockMarkdown(editor, target, source, () => true)).toBe('applied');
  expect(editor.state.doc.firstChild?.attrs).toEqual({ id: 'a', lang: 'zh-Hant', dir: 'rtl', textAlign: 'right' });
  expect(editor.state.doc.child(1)).toBe(opaque);
  expect(documentText(fixture.snapshot())).toBe(literal + ' | x二 H٢O\nText');
  expect(captureBlockMarkdown(editor, 'blocks')).toBeNull();
  expect(captureBlockMarkdown(editor, 'blocks', 'scripts')?.source).toBe(source);
  const reader = renderToStaticMarkup(createElement(DocumentBody, { document: fixture.snapshot() }));
  expect(reader).toContain(literal);
  expect(reader).toContain('<sup>二</sup>');
  expect(reader).toContain('<sub>٢</sub>');
  const after = serializeDocument(fixture.snapshot());
  expect(undo(editor.state, (tx) => editor.view.dispatch(tx))).toBe(true);
  expect(serializeDocument(fixture.snapshot())).toBe(before);
  expect(redo(editor.state, (tx) => editor.view.dispatch(tx))).toBe(true);
  expect(serializeDocument(fixture.snapshot())).toBe(after);
});

test('keeps escaped, malformed and protected notation literal when scripts are enabled', () => {
  const { editor } = fixtureDocument();
  const target = captureBlockMarkdown(editor, 'blocks', 'scripts')!;
  const source = [
    'x^open | H~~2~~O | ^ spaced^ | ~ spaced~ | &#94;e&#94;',
    String.raw`x\^2\^ H\~2\~O $x^2^$ [[p~2~]] <sup>x^2^</sup>`,
    '`^code^ ~code~` and x^3^',
  ].join(' | ');
  expect(applyBlockMarkdown(editor, target, source, () => true)).toBe('applied');
  const block = editor.state.doc.firstChild!;
  expect(block.textContent).toBe(
    'x^open | H~~2~~O | ^ spaced^ | ~ spaced~ | ^e^ | x^2^ H~2~O $x^2^$ [[p~2~]] <sup>x^2^</sup> | ^code^ ~code~ and x3',
  );
  expect(block.content.content.map((node) => [node.text, node.marks.map((mark) => mark.type.name)]).slice(-3)).toEqual([
    ['^code^ ~code~', ['code']],
    [' and x', []],
    ['3', ['superscript']],
  ]);
  expect(editableBlockMarkdown(block, 'blocks', 'scripts')).not.toBeNull();
});

test('reopens a heading with a script spanning multiple emphasis runs in the text profile', () => {
  const fixture = editorStateFixture(
    {
      type: 'doc',
      content: [{ type: 'heading', attrs: { id: 'h', level: 1 }, content: [{ type: 'text', text: 'Heading' }] }],
    },
    'text',
  );
  const { editor } = fixture;
  const source = '## 題 ^**加**と*斜*^~٢~';
  const target = captureBlockMarkdown(editor, 'text', 'scripts')!;
  expect(applyBlockMarkdown(editor, target, source, () => true)).toBe('applied');
  expect(editor.state.doc.firstChild?.attrs.id).toBe('h');
  expect(editor.state.doc.firstChild?.attrs.level).toBe(2);
  expect(captureBlockMarkdown(editor, 'text', 'scripts')?.source).toBe(source);
});
