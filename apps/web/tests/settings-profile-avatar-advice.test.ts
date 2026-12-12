import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createStoryFetch } from '../.storybook/cloudflare-workers';
import { setStoryRequestContext } from '../.storybook/react-start';
import { storyKernelOrigin } from '../.storybook/kernel-origin';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { storyViewerId } from '../src/kernel/fake/identities';
import { answerFakeRoute } from '../src/kernel/fake-modules';
import { parseAvatarUploadAdvice } from '../src/settings/ports/content';
import { readSiteAvatarUploadAdvice } from '../src/threads/upload';

const site = 'https://storybook.test';
const path = '/media/avatar-upload-advice';
const entry = '/en/settings?profile=self#profile';
const originalFetch = globalThis.fetch;
const previous = ['window', 'Request', '__rezicsStoryContext'].map(
  (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
);
const live: string[] = [];
const calls: Request[] = [];

beforeEach(() => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: new URL('/iframe.html', site) },
  });
  setStoryRequestContext({ visitor: 'Signed In', url: entry });
  live.length = 0;
  calls.length = 0;
  const recorded = createStoryRecordedKernelFetch();
  const fallback = async (input: RequestInfo | URL) => {
    live.push(input instanceof Request ? input.url : String(input));
    return new Response(null, { status: 404 });
  };
  const kernel = async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push(new Request(input, init));
    return recorded(input, init);
  };
  globalThis.fetch = createStoryFetch(
    Object.assign(fallback, { preconnect: originalFetch.preconnect }),
    Object.assign(kernel, { preconnect: originalFetch.preconnect }),
  );
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('personal Settings reads private avatar advice through the site and recorded kernel without a reservation', async () => {
  const result = await readSiteAvatarUploadAdvice(new AbortController().signal);
  expect(parseAvatarUploadAdvice(result.body, storyViewerId)).toMatchObject({
    viewer: { accountId: storyViewerId },
    target: { containerId: storyViewerId, purpose: 'avatar' },
    allowedActions: ['upload'],
  });
  expect(parseAvatarUploadAdvice(result.body, 'someone-else')).toBeNull();
  expect(calls).toHaveLength(1);
  expect(calls[0]!.url).toBe(storyKernelOrigin + '/v1' + path);
  expect(calls[0]!.method).toBe('GET');
  expect(calls[0]!.headers.get('authorization')).toBe('Bearer recorded-story-token');
  expect(calls[0]!.headers.has('cookie')).toBe(false);

  setStoryRequestContext({ visitor: 'Signed In', url: '/settings?profile=avatar-denied#profile' });
  const denied = await fetch(path);
  expect(denied.status).toBe(200);
  expect(denied.headers.get('cache-control')).toBe('private, no-store');
  expect(parseAvatarUploadAdvice(await denied.json(), storyViewerId)?.allowedActions).toEqual([]);
  setStoryRequestContext({ visitor: 'Signed In', url: '/settings?profile=avatar-unavailable#profile' });
  const unavailable = await fetch(path);
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toMatchObject({ code: 'dependency_unavailable' });
  expect(calls.map((request) => request.method)).toEqual(['GET', 'GET', 'GET']);
  expect(live).toEqual([]);
});

test('avatar advice requires a prepared session and an exact self profile fixture', async () => {
  expect((await fetch(path, { credentials: 'omit' })).status).toBe(401);
  expect((await fetch(path, { headers: { authorization: 'Bearer supplied' } })).status).toBe(401);
  expect((await fetch(path + '?extra=1')).status).toBe(400);
  setStoryRequestContext({ visitor: 'Signed Out', url: entry });
  expect((await fetch(path)).status).toBe(401);
  expect(calls).toHaveLength(0);
  const request = new Request(storyKernelOrigin + '/v1' + path, {
    headers: { authorization: 'Bearer recorded-story-token' },
  });
  for (const url of [
    '/accounts',
    '/settings?profile=organization',
    '/settings?managedAccount=other',
    '/settings?profile=self&profile=self',
  ]) {
    setStoryRequestContext({ visitor: 'Signed In', url });
    expect(await answerFakeRoute('story', request)).toBeUndefined();
  }
  setStoryRequestContext({ visitor: 'Signed In', url: entry, accountId: 'other-viewer' });
  expect(await answerFakeRoute('story', request)).toBeUndefined();
  setStoryRequestContext({ visitor: 'Signed In', url: entry });
  expect(await answerFakeRoute('story', new Request(request.url))).toBeUndefined();
  expect(
    await answerFakeRoute('story', new Request(request.url + '?extra=1', { headers: request.headers })),
  ).toBeUndefined();
  expect(live).toEqual([]);
});

test('the preview leaves non-advice traffic alone and propagates cancellation', async () => {
  const aborted = new AbortController();
  aborted.abort();
  await expect(fetch(path, { signal: aborted.signal })).rejects.toMatchObject({ name: 'AbortError' });
  await fetch(path, { method: 'POST' });
  await fetch('/media/recorded/webp-160');
  await fetch('https://other.test' + path);
  expect(live).toEqual([path, '/media/recorded/webp-160', 'https://other.test' + path]);
  expect(calls).toHaveLength(0);
});
