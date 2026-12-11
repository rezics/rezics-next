// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { bookFeedComponent, bookFeedFilter, validateBookFeedSources } from '../src/book-feed.ts';
import type { CompositionDocument, CompositionNode } from '../src/registry.ts';

const props = { id: 'latest', title: 'Latest', source: 'works', order: 'recentReviews', limit: 3 };
const read = bookFeedComponent.read(props);
const filter = { statement: { property: 'schema:genre', in: ['018f0000-0000-7000-8000-00a000000001'] } };
const list = (types: string[]): CompositionNode => ({
  type: 'TypeList',
  props: { id: 'works', title: 'Works', types, sort: 'name', filter, limit: 6 },
});
function page(children: CompositionNode[]): CompositionDocument {
  return {
    root: { props: {} },
    content: [
      { type: 'BookFeed', props },
      { type: 'Stack', props: { id: 'stack', gap: 'md', children } },
    ],
  };
}

test('a feed can precede its list and uses the full selected predicate, independent of the visible prefix', () => {
  const document = page([list(['schema:Book'])]);
  expect(validateBookFeedSources(document)).toEqual([]);
  expect(read).toEqual({ kind: 'bookFeed', source: 'works', order: 'recentReviews', limit: 3 });
  expect(bookFeedFilter(document, read)).toEqual({ and: [{ type: { in: ['schema:Book'] } }, filter] });
});

test('missing, mixed, edition, geographic and tab-dependent populations never fall back to all books', () => {
  const geographic = list(['schema:Book']);
  geographic.props.geo = {};
  const tab = { type: 'BookTabs', props: { id: 'tabs', children: [list(['schema:Book'])] } };
  for (const children of [[], [list(['schema:Book', 'bf:Instance'])], [list(['bf:Instance'])], [geographic], [tab]]) {
    const document = page(children);
    expect(validateBookFeedSources(document)).toEqual([{ pointer: '/content/0/props/source', code: 'invalid' }]);
    expect(() => bookFeedFilter(document, read)).toThrow('Invalid BookFeed source');
  }
});
