import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import { parseRealmAuthor, realmAuthorHref, type RealmAuthorKind } from '../src/search/realm-author';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { loadRealmAuthor } = await import('../src/search/realm-author-source');

const realm = '01930000-0000-7000-8000-000000000011';
const author = '01930000-0000-7000-8000-000000000022';
const threadId = '01930000-0000-7000-8000-000000000033';
const postId = '01930000-0000-7000-8000-000000000044';
const at = '2026-10-01T00:00:00Z';
function setup(kind: RealmAuthorKind, mode: 'ok' | 'denied' | 'retired' | 'stale' | 'sparse' = 'ok') {
  const requests: URL[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(url);
      if (url.pathname === '/v1/accounts')
        return Response.json({
          accounts: [
            { state: 'active', handle: 'different', id: 'another-account' },
            { state: mode === 'retired' ? 'retired' : 'active', handle: 'Alice', id: author },
          ],
        });
      if (url.pathname === '/v1/realmAddresses/reader-club') return Response.json({ realmId: realm });
      if (url.pathname === '/v1/realms/' + realm)
        return mode === 'denied'
          ? Response.json({}, { status: 404 })
          : Response.json({ realm: { realmId: realm, title: 'Reader Club' } });
      expect(url.searchParams.get('realmId')).toBe(realm);
      expect(url.searchParams.get('limit')).toBe('10');
      const replies = kind === 'reply';
      expect(url.pathname).toBe(`/v1/accounts/${author}/${replies ? 'posts' : 'threads'}`);
      expect(url.searchParams.get('kind')).toBe(replies ? null : kind);
      if (mode === 'stale') return Response.json({}, { status: 400 });
      const entry = replies
        ? {
            id: postId,
            authorId: author,
            createdAt: at,
            body: fromPlainText('A signed reply'),
            thread: { id: threadId, title: 'Clockwork' },
          }
        : {
            id: threadId,
            kind,
            authorId: author,
            createdAt: at,
            title: 'Clockwork',
            firstPost: { availability: 'available', body: fromPlainText('A signed opening') },
          };
      return Response.json({ [replies ? 'posts' : 'threads']: mode === 'sparse' ? [] : [entry], next: 'opaque' });
    }) as typeof fetch,
  });
  return { client, requests };
}

test.each(['discussion', 'review', 'reply'] as const)(
  'resolves exact handle and Realm for native %s results',
  async (kind) => {
    const { client, requests } = setup(kind);
    const result = await loadRealmAuthor(
      client,
      'ja',
      { realm: 'reader-club', author: 'alice', kind },
      new AbortController().signal,
    );
    expect(result).toMatchObject({
      state: 'ready',
      realmId: realm,
      realmTitle: 'Reader Club',
      handle: 'Alice',
      next: 'opaque',
      entries: [
        {
          id: kind === 'reply' ? postId : threadId,
          title: 'Clockwork',
          excerpt: kind === 'reply' ? 'A signed reply' : 'A signed opening',
          href: `/ja/threads/${threadId}/clockwork` + (kind === 'reply' ? `?post=${postId}#post-${postId}` : ''),
        },
      ],
    });
    expect(requests.map((url) => url.pathname).sort()).toEqual([
      '/v1/accounts',
      `/v1/accounts/${author}/${kind === 'reply' ? 'posts' : 'threads'}`,
      '/v1/realmAddresses/reader-club',
      `/v1/realms/${realm}`,
    ]);
    expect(requests.find((url) => url.pathname === '/v1/accounts')?.searchParams.get('handle')).toBe('alice');
  },
);

test.each(['denied', 'retired'] as const)('%s selection reads no author contributions', async (mode) => {
  const { client, requests } = setup('reply', mode);
  const result = await loadRealmAuthor(
    client,
    'en',
    { realm, author: 'Alice', kind: 'reply' },
    new AbortController().signal,
  );
  expect(result.state).toBe(mode === 'retired' ? 'missing-author' : 'missing-realm');
  expect(requests.map((url) => url.pathname).sort()).toEqual(['/v1/accounts', `/v1/realms/${realm}`]);
});

test('sparse and invalid continuations retain the chosen Realm, author and kind', async () => {
  const fields = { realm, author: 'Alice', kind: 'review' as const, cursor: 'opaque/+==' };
  const url = new URL(realmAuthorHref('zh-Hant', fields), 'https://web.test');
  expect(parseRealmAuthor(Object.fromEntries(url.searchParams))).toEqual({ valid: true, fields });
  for (const mode of ['sparse', 'stale'] as const) {
    const { client, requests } = setup('review', mode);
    const result = await loadRealmAuthor(client, 'zh-Hant', fields, new AbortController().signal);
    expect(requests.at(-1)?.searchParams.get('cursor')).toBe(fields.cursor);
    if (mode === 'sparse') expect(result).toMatchObject({ state: 'ready', entries: [], next: 'opaque' });
    else expect(result).toEqual({ state: 'restart' });
  }
});

test('a personal Realm page resolves no handle and carries only the selected Realm and history filters', async () => {
  const fields = { realm, author: '', scope: 'self' as const, kind: 'reply' as const, order: 'oldest' as const };
  const url = new URL(realmAuthorHref('en', fields), 'https://web.test');
  expect(url.searchParams.has('author')).toBeFalse();
  expect(parseRealmAuthor(Object.fromEntries(url.searchParams))).toEqual({ valid: true, fields });
  const { client, requests } = setup('reply');
  const result = await loadRealmAuthor(client, 'en', fields, new AbortController().signal, author);
  expect(result).toMatchObject({ state: 'ready', entries: [{ id: postId }] });
  expect(requests.map((request) => request.pathname)).toEqual([`/v1/realms/${realm}`, `/v1/accounts/${author}/posts`]);
  expect(requests[1]!.searchParams.get('order')).toBe('oldest');
});

test('invalid public selections cannot widen into a different search', () => {
  for (const fields of [
    { realm: ['x'] },
    { realm: 'https://other.test/x' },
    { author: 'a/b' },
    { kind: 'article' },
    { cursor: 'old' },
    { realm, author: 'Alice', scope: 'self' },
    { realm: 'reader-club', scope: 'self' },
  ])
    expect(parseRealmAuthor(fields).valid).toBeFalse();
  expect(parseRealmAuthor({ realm: 'reader-club', author: '@Alice' }).fields).toEqual({
    realm: 'reader-club',
    author: 'Alice',
    kind: 'discussion',
  });
  expect(realmAuthorHref('fr', { realm })).toBe(`/fr/search/realm-author?realm=${realm}`);
});
