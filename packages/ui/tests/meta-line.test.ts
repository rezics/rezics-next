import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MetaLine, metaText } from '../src/components/meta-line.tsx';

test('MetaLine skips empty values and inserts a decorative separator between visible items', () => {
  const items = ['one', null, '', false, true, undefined, 0, 'three'];
  const html = renderToStaticMarkup(createElement(MetaLine, { items }));
  let decorative = '';
  new HTMLRewriter()
    .on('[aria-hidden=true]', {
      text(chunk) {
        decorative += chunk.text;
      },
    })
    .transform(html);
  expect(decorative).toBe('··');
  expect(html.replace(/<[^>]+>/gu, '')).toBe('one ·\u00a00 ·\u00a0three');
  const empty = renderToStaticMarkup(createElement(MetaLine, { items: [false, '', null, undefined] }));
  expect(empty.replace(/<[^>]+>/gu, '')).toBe('');
});

test('metaText uses matching break-before separator spacing', () => {
  expect(metaText(['one', false, '', null, 'two', 'three'])).toBe('one ·\u00a0two ·\u00a0three');
  expect(metaText([false, '', null])).toBe('');
});
