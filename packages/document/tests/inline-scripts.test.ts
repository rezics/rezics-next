// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import {
  checkDocument,
  documentText,
  documentVersion,
  fromMarkdown,
  normalizeDocument,
  parseDocument,
  serializeDocument,
  type DocumentMark,
  type DocumentProfile,
} from '../src/index.ts';

const styles = (profile: DocumentProfile, marks: DocumentMark[]) => ({
  version: documentVersion,
  profile,
  doc: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'written', lang: 'ar', dir: 'rtl' },
        content: [
          { type: 'text', text: 'كَيمياء 水' },
          { type: 'text', text: '٢', marks },
          { type: 'text', text: 'O' },
        ],
      },
    ],
  },
});

test('both document profiles preserve an exact text script and reject conflicting or attributed scripts', () => {
  for (const profile of ['text', 'blocks'] as const) {
    for (const name of ['superscript', 'subscript']) {
      const snapshot = styles(profile, [{ type: name }, { type: 'bold' }]);
      expect(checkDocument(snapshot)).toBe(true);
      const canonical = serializeDocument(snapshot);
      const restored = parseDocument(JSON.parse(canonical));
      expect(restored).toEqual(normalizeDocument(snapshot));
      expect(restored.doc.content![0]!.content![1]!.marks).toEqual([{ type: 'bold' }, { type: name }]);
      expect(documentText(restored)).toBe('كَيمياء 水٢O');
      expect(checkDocument(styles(profile, [{ type: name, attrs: { style: 'display:none' } }]))).toBe(false);
    }
    expect(checkDocument(styles(profile, [{ type: 'superscript' }, { type: 'subscript' }]))).toBe(false);
  }
});

test('CommonMark does not reinterpret unadopted script or LaTeX syntax', () => {
  const source = 'x^2^ H~2~O $x^2$ <sup>2</sup> <sub>2</sub>';
  expect(documentText(fromMarkdown(source))).toBe(source);
  const code = fromMarkdown('`x^2^ H~2~O $x^2$`');
  expect(code.doc.content![0]!.content).toEqual([
    { type: 'text', text: 'x^2^ H~2~O $x^2$', marks: [{ type: 'code' }] },
  ]);
});
