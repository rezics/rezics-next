import { expect, test } from 'bun:test';
import { ficSourceLink, ficSourceNotice, reviewedFicSources } from '../src/fic-source.ts';

test('a manual link never silently drops a query, fragment, credential or hidden path transition', () => {
  expect(ficSourceLink('HTTPS://Books.Example/works/24')).toBe('https://books.example/works/24');
  for (const part of [
    'me@books.example/works/1',
    'books.example/works/1?token=a',
    'books.example/work#p',
    'books.example/%2e./work',
    'books.example/%72edirect/x',
    'books.example/%252fwork',
    'books.example/a%0ab',
    'books.example/a\\..\\work',
    'books.example:443/work',
    'localhost/view',
    '127.0.0.1/view',
    'bit.ly/view',
  ])
    expect(ficSourceLink('https://' + part)).toBeUndefined();
});

test('approval is exact, suspended by host, and closed for conflicting decisions', () => {
  const source = 'https://books.example/works/24';
  const notice = {
    source,
    authorId: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bc0',
    threadId: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bc1',
    postId: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bc2',
    revisionId: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bc3',
  };
  const current = { hosts: ['books.example'], notices: [notice] };
  expect(ficSourceNotice(source, JSON.stringify(current))).toEqual(notice);
  expect(ficSourceNotice(source + '/1', JSON.stringify(current))).toBeUndefined();
  expect(ficSourceNotice(source, JSON.stringify({ ...current, hosts: [] }))).toBeUndefined();
  expect(
    reviewedFicSources(JSON.stringify({ ...current, notices: [notice, { ...notice, revisionId: notice.postId }] })),
  ).toEqual([]);
  expect(reviewedFicSources(JSON.stringify({ ...current, notices: [notice, { source: '*' }] }))).toEqual([]);
});
