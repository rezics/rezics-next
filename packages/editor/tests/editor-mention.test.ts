import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeDocument } from '@rezics/document';
import { DocumentBody } from '../src/components/document-body.tsx';

const accountId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const document = normalizeDocument({
  version: 'rezics-document-v1',
  profile: 'blocks',
  doc: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'p' },
        content: [
          { type: 'mention', attrs: { accountId } },
          { type: 'mention', attrs: { accountId: '0192f3a0-6c1e-7b2a-9d4e-000000000002' } },
        ],
      },
    ],
  },
});

test('mentions show the current handle as a locale link, or a plain @ for unknown accounts', () => {
  const html = renderToStaticMarkup(
    createElement(DocumentBody, {
      document,
      locale: 'zh-Hans',
      mentions: { [accountId]: { handle: 'current-handle' } },
    }),
  );
  expect(html).toContain('href="/zh-Hans/@current-handle"');
  expect(html).toContain('@current-handle</a>@');
  expect((html.match(/<a /g) ?? []).length).toBe(1);
  expect(renderToStaticMarkup(createElement(DocumentBody, { document }))).not.toContain('<a ');
});

test('mention handles containing markup and scripts render only as text and encoded attributes', () => {
  const handle = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const html = renderToStaticMarkup(
    createElement(DocumentBody, {
      document,
      locale: 'en',
      mentions: { [accountId]: { handle } },
    }),
  );
  expect(html).toContain('@&lt;img');
  expect(html).toContain(encodeURIComponent(handle));
  expect(html).not.toContain('<script');
  expect(html).not.toContain('<img');
});

test('a document link mark cannot replace a mention destination or link an unresolved mention', () => {
  const marked = normalizeDocument({
    ...document,
    doc: {
      ...document.doc,
      content: document.doc.content?.map((paragraph) => ({
        ...paragraph,
        content: paragraph.content?.map((node) => ({
          ...node,
          marks: [{ type: 'link', attrs: { href: 'https://other.test/' } }],
        })),
      })),
    },
  });
  const html = renderToStaticMarkup(
    createElement(DocumentBody, { document: marked, mentions: { [accountId]: { handle: 'current-handle' } } }),
  );
  expect(html).not.toContain('https://other.test/');
  expect(html.match(/<a /g)).toHaveLength(1);
  expect(html).toContain('@current-handle</a>@');
});
