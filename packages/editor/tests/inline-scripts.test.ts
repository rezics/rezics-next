import { expect, test } from 'bun:test';
import { Editor, getSchema } from '@tiptap/core';
import { DOMParser, DOMSerializer } from '@tiptap/pm/model';
import {
  documentVersion,
  normalizeDocument,
  parseDocument,
  schemaForProfile,
  type DocumentProfile,
} from '@rezics/document';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentBody } from '../src/components/document-body.tsx';
import { documentExtensionsForProfile } from '../src/components/document-extensions.ts';
import { availableCommands, markCommands } from '../src/components/editor-commands.ts';
import { sanitizePastedHTML } from '../src/components/editor-surface.ts';
import { editorDOM } from './helpers/editor-dom.ts';

const profiles = ['text', 'blocks'] as const;

function readMarkup(profile: DocumentProfile, doc: unknown) {
  const snapshot = normalizeDocument(parseDocument({ version: documentVersion, profile, doc }));
  const root = document.createElement('div');
  root.innerHTML = renderToStaticMarkup(createElement(DocumentBody, { document: snapshot }));
  return root;
}

test('native editor command selects a script, replaces its opposite and preserves nested formatting in the reader', async () =>
  editorDOM(() => {
    for (const profile of profiles) {
      const editor = new Editor({
        extensions: documentExtensionsForProfile(profile),
        injectCSS: false,
        content: {
          type: 'doc',
          content: [{ type: 'paragraph', attrs: { id: 'formula' }, content: [{ type: 'text', text: 'H2O' }] }],
        },
        editorProps: { handleScrollToSelection: () => true },
      });
      try {
        editor.commands.setTextSelection({ from: 2, to: 3 });
        const run = (id: string) => {
          const command = availableCommands(markCommands, editor).find((candidate) => candidate.id === id)!;
          command.run(editor, () => {});
        };
        run('bold');
        run('superscript');
        expect(editor.isActive('superscript')).toBe(true);
        run('subscript');
        expect(editor.isActive('superscript')).toBe(false);
        expect(editor.isActive('subscript')).toBe(true);
        expect(editor.getJSON().content![0]!.content![1]!.marks).toEqual([{ type: 'bold' }, { type: 'subscript' }]);
        const root = readMarkup(profile, editor.getJSON());
        expect(root.querySelector('p')?.textContent).toBe('H2O');
        expect(root.querySelector('sub')?.textContent).toBe('2');
        expect(root.querySelector('strong')?.textContent).toBe('2');
        expect(root.querySelector('sup')).toBeNull();
        run('subscript');
        expect(editor.isActive('subscript')).toBe(false);
        expect(editor.isActive('bold')).toBe(true);
      } finally {
        editor.destroy();
      }
    }
  }));

test('safe HTML import and DOM reserialization preserve scripts independently of footnotes', async () =>
  editorDOM(() => {
    const body = document.createElement('div');
    body.innerHTML = sanitizePastedHTML(
      '<p data-block-id="text" lang="ar" dir="rtl">水<sup onclick="bad()"><em>二&lt;tag&gt;</em></sup>' +
        '<sub><strong>٢</strong></sub><sup data-footnote-reference="source">source</sup>' +
        '&lt;sup&gt;</p><aside data-footnote-definition="source" data-block-id="definition">' +
        '<p data-block-id="note">Note</p></aside>',
    );
    expect(body.querySelector('[onclick]')).toBeNull();
    for (const profile of profiles) {
      for (const schema of [schemaForProfile(profile), getSchema(documentExtensionsForProfile(profile))]) {
        const parser = DOMParser.fromSchema(schema);
        const doc = parser.parse(body);
        const content = doc.firstChild!.toJSON().content;
        expect(content).toEqual([
          { type: 'text', text: '水' },
          { type: 'text', text: '二<tag>', marks: [{ type: 'italic' }, { type: 'superscript' }] },
          { type: 'text', text: '٢', marks: [{ type: 'bold' }, { type: 'subscript' }] },
          { type: 'footnoteReference', attrs: { label: 'source' } },
          { type: 'text', text: '<sup>' },
        ]);
        const roundtrip = document.createElement('div');
        roundtrip.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content, { document }));
        expect(parser.parse(roundtrip).toJSON()).toEqual(doc.toJSON());
        const root = readMarkup(profile, doc.toJSON());
        expect(root.querySelector('p')?.getAttribute('dir')).toBe('rtl');
        expect(root.querySelector('p')?.getAttribute('lang')).toBe('ar');
        expect(root.querySelector('sup')?.textContent).toBe('二<tag>');
        expect(root.querySelector('sup tag')).toBeNull();
        expect(root.querySelector('sub')?.textContent).toBe('٢');
        expect(root.querySelector('a[aria-label="Go to footnote source"] sup')?.textContent).toBe('source');
      }
    }
  }));
