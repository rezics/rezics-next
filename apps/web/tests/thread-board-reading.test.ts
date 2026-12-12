import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { NativeDocumentImage } from '../src/threads/document-media-image';
import { ThreadPageError } from '../src/threads/thread-page-error';
import { threadLocation } from '../src/threads/thread-href';

const threadId = '11111111-1111-4111-8111-111111111111';

test('reply continuation keeps the exact supplied cursor and one first-page restart', () => {
  const placeReturn = '/en/discussions?sort=new';
  const next = threadLocation('en', { id: threadId, title: 'A note for the local showcase' }, 'opaque+/cursor==');
  expect(next).toBe(
    `/en/threads/${threadId}/a-note-for-the-local-showcase?cursor=${encodeURIComponent('opaque+/cursor==')}`,
  );
  const restart = threadLocation('en', { id: threadId }, undefined, undefined, undefined, placeReturn);
  expect(restart).toBe(`/en/threads/${threadId}?placeReturn=${encodeURIComponent(placeReturn)}`);
  expect(restart).not.toContain('cursor=');
  const markup = renderToStaticMarkup(createElement(ThreadPageError, { threadId, placeReturn }));
  expect(markup).toContain('role="alert"');
  expect(markup).toContain(renderToStaticMarkup(m.thread_page_invalid_cursor()));
  expect(markup).toContain(renderToStaticMarkup(m.thread_page_restart()));
  expect(markup.match(/<a /g)).toHaveLength(1);
  expect(markup).toContain(`href="${restart.replace(/&/g, '&amp;')}"`);
  expect(markup).not.toContain('cursor=');
});

test('current document images expose their native media identity', () => {
  const markup = renderToStaticMarkup(
    createElement(NativeDocumentImage, { image: null, alt: 'Opening still', locale: 'en', mediaId: threadId }),
  );
  expect(markup).toContain('data-slot="document-image"');
  expect(markup).toContain(`data-media-id="${threadId}"`);
});
