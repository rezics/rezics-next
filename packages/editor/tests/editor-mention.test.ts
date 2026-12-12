import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeDocument } from '@rezics/document';
import { DocumentBody } from '../src/components/document-body.tsx';

const accountId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const mentionDocument = (linked = false) =>
  normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'p' },
          content: [accountId, '0192f3a0-6c1e-7b2a-9d4e-000000000002'].map((id) => ({
            type: 'mention',
            attrs: { accountId: id },
            ...(linked ? { marks: [{ type: 'link', attrs: { href: 'https://other.test/' } }] } : {}),
          })),
        },
      ],
    },
  });

test('locale links use the current handle even with a conflicting mark, and unknown mentions stay plain', () => {
  for (const linked of [false, true]) {
    const document = mentionDocument(linked);
    const html = renderToStaticMarkup(
      createElement(DocumentBody, {
        document,
        locale: 'zh-Hans',
        mentions: { [accountId]: { handle: 'current-handle' } },
      }),
    );
    expect(html).toContain('href="/zh-Hans/@current-handle"');
    expect(html).toContain('@current-handle</a>@');
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).not.toContain('https://other.test/');
    expect(renderToStaticMarkup(createElement(DocumentBody, { document }))).not.toContain('<a ');
  }
});

test('mention handles containing markup and scripts render only as text and encoded attributes', () => {
  const handle = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const html = renderToStaticMarkup(
    createElement(DocumentBody, {
      document: mentionDocument(),
      locale: 'en',
      mentions: { [accountId]: { handle } },
    }),
  );
  expect(html).toContain('@&lt;img');
  expect(html).toContain(encodeURIComponent(handle));
  expect(html).not.toContain('<script');
  expect(html).not.toContain('<img');
});
