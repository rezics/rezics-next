import { expect, test } from 'bun:test';
import { readBookRealmHome } from '../src/community/book-realm-placement-read';

const work = '00000000-0000-4000-8000-000000000001';
const realm = '00000000-0000-4000-8000-000000000002';
const nativeScope = { scope: 'same-home', allRealms: 'preparing' } as const;
const origin = 'https://kernel.test';
const reader = 'reader-fixture';

test('same-home placement read is private and cannot silently become anonymous', async () => {
  const calls: { url: string; options?: RequestInit }[] = [];
  const signal = new AbortController().signal;
  const value = { ...nativeScope, state: 'ready', items: [{ realmId: realm, title: null }], next: null };
  const request = ((url, options?: RequestInit) => {
    calls.push({ url: String(url), ...(options && { options }) });
    return Promise.resolve(Response.json(value));
  }) as typeof fetch;
  expect(await readBookRealmHome(request, work, origin, null, reader, undefined, signal)).toEqual({ kind: 'denied' });
  expect(await readBookRealmHome(request, work, origin, 'Bearer fixture', null, undefined, signal)).toEqual({
    kind: 'denied',
  });
  expect(calls).toHaveLength(0);
  expect(await readBookRealmHome(request, work, origin, 'Bearer fixture', reader, 'zh-Hant', signal)).toEqual({
    kind: 'read',
    reader,
    value,
  });
  expect(calls).toHaveLength(1);
  expect(calls[0]?.url).toBe(`${origin}/v1/books/${work}/realmPlacements/sameHome`);
  const options = calls[0]?.options;
  expect(options?.cache).toBe('no-store');
  expect(options?.redirect).toBe('manual');
  expect(options?.signal).toBe(signal);
  expect(new Headers(options?.headers).get('authorization')).toBe('Bearer fixture');
  expect(new Headers(options?.headers).get('accept-language')).toBe('zh-Hant');
  await readBookRealmHome(request, work, origin, 'Bearer fixture', reader, 'zh-Hant', signal, 'opaque-key');
  expect(calls[1]?.url).toBe(`${calls[0]?.url}?cursor=opaque-key`);
  const stale = (() => Promise.resolve(Response.json({ code: 'stale_cursor' }, { status: 409 }))) as typeof fetch;
  expect(
    await readBookRealmHome(stale, work, origin, 'Bearer fixture', reader, 'zh-Hant', signal, 'opaque-key'),
  ).toEqual({ kind: 'stale' });
});

test('preparing remains explicit and conflicting scope, partial items or malformed authority fail closed', async () => {
  const signal = new AbortController().signal;
  const read = (body: object, status = 200, headers: HeadersInit = {}) =>
    readBookRealmHome(
      (() => Promise.resolve(Response.json(body, { status, headers }))) as typeof fetch,
      work,
      origin,
      'Bearer fixture',
      reader,
      undefined,
      signal,
    );
  const preparing = { ...nativeScope, state: 'preparing' };
  expect(await read(preparing)).toEqual({ kind: 'read', reader, value: preparing });
  const before = Date.now();
  const advised = await read(preparing, 202, { 'Retry-After': '95' });
  expect(advised.kind === 'read' && advised.retryAt).toBeGreaterThanOrEqual(before + 95_000);
  expect(await read({ ...preparing, items: [] })).toEqual({ kind: 'unavailable' });
  expect(await read({ ...nativeScope, allRealms: 'ready', state: 'ready', items: [], next: null })).toEqual({
    kind: 'unavailable',
  });
  const items = [
    { realmId: realm, title: 'A' },
    { realmId: realm, title: 'duplicate' },
  ];
  expect(await read({ ...nativeScope, state: 'ready', items, next: null })).toEqual({ kind: 'unavailable' });
  expect(
    await read({ ...nativeScope, state: 'ready', next: null, items: [{ realmId: 'unknown', title: 'A' }] }),
  ).toEqual({
    kind: 'unavailable',
  });
  expect(await read({}, 404)).toEqual({ kind: 'denied' });
  expect(await read({}, 503)).toEqual({ kind: 'unavailable' });
});
