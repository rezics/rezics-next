import { expect, test } from 'bun:test';
import { createKernelClient, paths, SESSION_HEADER } from '@rezics/client';
import { directKernelFetch } from '../src/kernel/direct-fetch';
import { pathHref, publicPath } from '../src/paths/address';
import { targetHref } from '../src/paths/destination';
import { directoryQuery, targetFromLink } from '../src/paths/selection';

test('a redirected Path read cannot replace the session used for the next request', async () => {
  const signal = new AbortController().signal;
  const page = { items: [], next: null };
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    headers: { authorization: 'Bearer viewer' },
    session: 'original',
    fetch: directKernelFetch((async (input, init) => {
      calls.push(new Request(input, init));
      expect(init).toMatchObject({ cache: 'no-store', redirect: 'manual', signal });
      return calls.length === 1
        ? Response.json(page, {
            status: 308,
            headers: { location: 'https://elsewhere.test/', [SESSION_HEADER]: 'replacement' },
          })
        : Response.json(page);
    }) as typeof fetch),
  });
  const api = paths(client);
  await expect(api.namespaces({}, signal)).rejects.toThrow();
  expect(calls).toHaveLength(1);
  expect(await api.namespaces({}, signal)).toEqual(page);
  expect(calls).toHaveLength(2);
  for (const call of calls) {
    expect(new URL(call.url).origin).toBe('https://kernel.test');
    expect(call.headers.get('authorization')).toBe('Bearer viewer');
    expect(call.headers.get(SESSION_HEADER)).toBe('original');
  }
});

test('a namespace overlapping a Web route uses the explicit Path entry, including unknown children', () => {
  expect(publicPath('/settings/reader', {})).toBeUndefined();
  expect(pathHref('en', 'settings/reader')).toBe('/en/p/settings/reader');
  expect(publicPath('/p/settings/reader', {})).toEqual({ path: 'settings/reader' });
  expect(publicPath('/z/aurora%2Fnews', {})).toBeUndefined();
  expect(publicPath('/z/aurora/news', {})).toEqual({ path: 'z/aurora/news' });
  expect(pathHref('en', '@avery')).toBe('/en/@avery');
});

test('a UUID-looking namespace name stays distinct from addressing that namespace by ID', () => {
  const namespaceId = '019b37c0-182e-7000-8000-000000000401';
  const path = 'aurora/図書';
  const link = new URL(pathHref('en', path, namespaceId), 'https://rezics.test');
  expect(publicPath(link.pathname.slice(3), Object.fromEntries(link.searchParams))).toEqual({ namespaceId, path });
  expect(publicPath('/' + namespaceId + '/' + path, {})).toEqual({ path: namespaceId + '/' + path });
});

test('resolved child identities use their current parent and locator', () => {
  expect(targetHref('en', { family: 'post', id: 'reply', threadId: 'topic' })).toBe(
    '/en/threads/topic?post=reply#post-reply',
  );
  expect(targetHref('en', { family: 'zone-page', id: 'page', zoneId: 'zone', route: 'news/local' })).toBe(
    '/en/zones/zone/news/local',
  );
  expect(
    targetHref('en', { family: 'zone-page', id: 'page', zoneId: 'zone', route: 'subjects/private' }),
  ).toBeUndefined();
  expect(targetHref('en', { family: 'plugin', id: 'https://example.org' })).toBeUndefined();
});

test('opening a namespace distinguishes public names from explicit keys and rejects ambiguous or foreign addresses', () => {
  const origin = 'https://rezics.test';
  const id = '019b37c0-182e-7000-8000-000000000401';
  const read = (text: string) => directoryQuery(text, origin, 'namespace');
  expect(read('/ja/' + id)).toEqual({ path: id });
  expect(read(id)).toEqual({ id });
  expect(read('/en/p?namespaceId=' + id + '&path=aurora%2Fui')).toEqual({ id });
  expect(read('/en/my/paths?namespaceId=' + id + '&namespaceId=' + id)).toBeNull();
  expect(read('https://elsewhere.test/en/my/paths?namespaceId=' + id)).toBeNull();
  expect(read('/en/p/settings')).toEqual({ path: 'settings' });
});

test('a Zone page lookup keeps the route with its parent and cannot bind a Subject or a containing thread by mistake', () => {
  const origin = 'https://rezics.test';
  const id = '019b37c0-182e-7000-8000-000000000401';
  const post = '019b37c0-182e-7000-8000-000000000402';
  const url = '/de/zones/' + id + '/guide/setup';
  expect(directoryQuery(url, origin, 'zone-page')).toEqual({ id, route: 'guide/setup' });
  expect(directoryQuery(url, origin, 'zone')).toBeNull();
  expect(directoryQuery('/de/zones/' + id + '/subjects/' + post, origin, 'zone-page')).toBeNull();
  expect(targetFromLink('/en/threads/' + id, origin, 'post')).toBeNull();
  expect(targetFromLink('/en/threads/' + id + '?post=' + post + '#post-' + post, origin, 'post')).toBe(post);
  expect(targetFromLink('/en/threads/' + id + '?post=' + post + '#post-' + id, origin, 'post')).toBeNull();
});
