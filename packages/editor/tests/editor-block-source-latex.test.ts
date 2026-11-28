import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { serializeDocument } from '@rezics/document';
import { redo, undo } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';
import { applyBlockMarkdown, captureBlockMarkdown } from '../src/components/editor-block-source.ts';
import { DocumentBody } from '../src/components/document-body.tsx';
import { editorStateFixture } from './helpers/editor-state.ts';

test('round-trips literal TeX and currency without letting CommonMark consume formula characters', () => {
  const fixture = editorStateFixture({
    type: 'doc',
    content: [{ type: 'paragraph', attrs: { id: 'prose' }, content: [{ type: 'text', text: 'Costs $5 to $10.' }] }],
  });
  const { editor } = fixture;
  const target = captureBlockMarkdown(editor, 'blocks')!;
  expect(target.source).toBe('Costs $5 to $10.');

  for (const source of [
    String.raw`Write \(\frac{a}{b}\).`,
    String.raw`Write \[\frac{a}{b}\].`,
    'Write $x+_y_+z$.',
    'Write $$x+_y_+z$$.',
    'Write $&lt;x&gt;$.',
  ]) {
    expect(applyBlockMarkdown(editor, target, source, () => true)).toBe('invalid');
    expect(editor.state.doc).toBe(target.doc);
  }

  const source = String.raw`Costs \$5 and \$10. Literal $E=mc^2$ and $$x^{2}$$. TeX \\(\frac{a}{b}\\).`;
  const literal = String.raw`Costs $5 and $10. Literal $E=mc^2$ and $$x^{2}$$. TeX \(\frac{a}{b}\).`;
  expect(applyBlockMarkdown(editor, target, source, () => true)).toBe('applied');
  const editedBlock = editor.state.doc.firstChild!;
  expect(editedBlock.textContent).toBe(literal);
  expect(editedBlock.firstChild!.marks).toHaveLength(0);
  const reopened = captureBlockMarkdown(editor, 'blocks')!;
  expect(applyBlockMarkdown(editor, reopened, reopened.source, () => true)).toBe('unchanged');
  expect(undo(editor.state, (tx) => editor.view.dispatch(tx))).toBe(true);
  expect(applyBlockMarkdown(editor, captureBlockMarkdown(editor, 'blocks')!, reopened.source, () => true)).toBe(
    'applied',
  );
  expect(editor.state.doc.firstChild!.eq(editedBlock)).toBe(true);
  const reader = renderToStaticMarkup(createElement(DocumentBody, { document: fixture.snapshot() }));
  expect(reader).toContain(literal);
  expect(reader).not.toMatch(/<math\b/u);
});

test('round-trips a math-labeled fence as inert code and isolates its transaction', () => {
  const fixture = editorStateFixture({
    type: 'doc',
    content: [
      { type: 'paragraph', attrs: { id: 'prose' }, content: [{ type: 'text', text: 'The price is $5.' }] },
      {
        type: 'codeBlock',
        attrs: { id: 'equation', language: 'math', lang: 'ar', dir: 'rtl' },
        content: [{ type: 'text', text: String.raw`\frac{a}{b}` + '\n' }],
      },
      {
        type: 'extensionBlock',
        attrs: {
          id: 'opaque',
          definition: 'example',
          version: '1',
          payload: { exact: [1, 'nested'] },
          fallback: 'Opaque',
        },
      },
    ],
  });
  const { editor } = fixture;
  const prose = editor.state.doc.child(0);
  const opaque = editor.state.doc.child(2);
  fixture.select(TextSelection.create(editor.state.doc, prose.nodeSize + 1));
  const original = serializeDocument(fixture.snapshot());
  const target = captureBlockMarkdown(editor, 'blocks')!;
  expect(target.source).toBe('```math\n' + String.raw`\frac{a}{b}` + '\n\n```');
  expect(applyBlockMarkdown(editor, target, '~~~math\nx\n~~~\nextra\n~~~', () => true)).toBe('invalid');
  expect(editor.state.doc).toBe(target.doc);

  const html = '<img src=x onerror=alert(1)>';
  const tex = [
    String.raw`  $$x_{i}$$ & \$5`,
    String.raw`\href{javascript:alert(1)}{x} \htmlClass{example}{y}`,
    html,
    '\t  ',
    '```',
    '~~~',
    '',
    '',
  ].join('\n');
  const source = '~~~~math\n' + tex + '\n~~~~';
  expect(applyBlockMarkdown(editor, target, source, () => true)).toBe('applied');
  expect(fixture.transactionCount).toBe(2); // Selection and one change.
  expect(editor.state.doc.child(0)).toBe(prose);
  expect(editor.state.doc.child(2)).toBe(opaque);
  const result = editor.state.doc.child(1);
  expect(result.type.name).toBe('codeBlock');
  expect(result.attrs).toEqual(target.block.attrs);
  expect(result.textContent).toBe(tex);
  expect(captureBlockMarkdown(editor, 'blocks')?.source).toBe('````math\n' + tex + '\n````');

  const reader = renderToStaticMarkup(createElement(DocumentBody, { document: fixture.snapshot() }));
  expect(reader).toContain('<pre data-block-id="equation" lang="ar" dir="rtl">');
  expect(reader).toContain('<code data-language="math"');
  expect(reader).toContain('&lt;img src=x onerror=alert(1)&gt;');
  expect(reader).toContain(String.raw`\href{javascript:alert(1)}{x}`);
  expect(reader).not.toMatch(/<(?:img|math|script|a)\b/u);

  const edited = serializeDocument(fixture.snapshot());
  expect(undo(editor.state, (tx) => editor.view.dispatch(tx))).toBe(true);
  expect(serializeDocument(fixture.snapshot())).toBe(original);
  expect(redo(editor.state, (tx) => editor.view.dispatch(tx))).toBe(true);
  expect(serializeDocument(fixture.snapshot())).toBe(edited);
});
