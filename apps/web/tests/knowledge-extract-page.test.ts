import { expect, test } from 'bun:test';
import { documentText, normalizeDocument } from '@rezics/document';
import { pageExcerpt } from '../src/knowledge/extract-page';

test('a visible selection beside a spoiler never acquires the concealed title, body or original identity', () => {
  const source = normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'original-block' },
          content: [
            { type: 'text', text: 'Hidden', marks: [{ type: 'spoiler' }] },
            { type: 'text', text: 'Ferry', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' tomorrow' },
          ],
        },
      ],
    },
  });
  const range = { first: 0, last: 0 };
  const selection = pageExcerpt(source, { ...range, selection: { from: 7, to: 12 } });
  if (typeof selection === 'string') throw new Error('Visible selection was lost');
  expect(selection.title).toBe('Ferry');
  expect(documentText(selection.body)).toBe('Ferry');
  expect(selection.body.doc.content![0]!.attrs!.id).not.toBe('original-block');
  expect(selection.body.doc.content![0]!.content![0]!.marks?.[0]?.type).toBe('bold');
  expect(pageExcerpt(source, { ...range, selection: { from: 6, to: 12 } })).toBe('unsupported');
  expect(pageExcerpt(source, range)).toBe('unsupported');
});
