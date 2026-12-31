import { afterAll, expect, test } from 'bun:test';
import {
  createServerFn,
  getRequest,
  prepareStoryServerRequests,
  requestForStory,
  setStoryRequestContext,
  storySessionCsrfToken,
} from '../.storybook/react-start';
import { env } from '../.storybook/cloudflare-workers';
import { readSessionIdentity } from '../src/session/state';
import { prepareSession, sessionSubject, viewerCredential } from '../src/session/request';

const previousRequest = globalThis.Request;
const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const previousContext = Object.getOwnPropertyDescriptor(globalThis, '__rezicsStoryContext');
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: { location: new URL('https://storybook.test/iframe.html') },
});
globalThis.Request = new Proxy(previousRequest, {
  construct(target, args, newTarget) {
    const request = Reflect.construct(target, args, newTarget) as Request;
    request.headers.delete('origin');
    return request;
  },
});
afterAll(() => {
  globalThis.Request = previousRequest;
  for (const [key, previous] of [
    ['window', previousWindow],
    ['__rezicsStoryContext', previousContext],
  ] as const) {
    if (previous) Object.defineProperty(globalThis, key, previous);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('cloned private story reads retain their captured session and prepare distinct request identities', async () => {
  setStoryRequestContext({ visitor: 'Signed In', url: '/ja/library/copies?cursor=opaque%2Bpage' });
  const request = requestForStory();
  await prepareSession(request, env);
  setStoryRequestContext({ visitor: 'Signed Out', url: '/en/library' });
  const clone = new Request(request.clone()).clone();
  expect(clone).not.toBe(request);
  expect(clone.url).toBe(request.url);
  expect(clone.headers.get('cookie')).toBe(request.headers.get('cookie'));
  expect(clone.headers.get('host')).toBe('storybook.test');
  expect(sessionSubject(clone)).toBeUndefined();
  await prepareSession(clone, env);
  expect(sessionSubject(clone)).toBe('story-viewer');
  expect(viewerCredential(clone)).toBe('Bearer recorded-story-token');
});

test('anonymous and credentials-omitted story clones never acquire the later visitor session', async () => {
  setStoryRequestContext({ visitor: 'Signed Out', url: '/en/library/labels' });
  const anonymous = requestForStory();
  setStoryRequestContext({ visitor: 'Signed In', url: '/en/library/labels' });
  const omitted = requestForStory(undefined, { credentials: 'omit' });
  for (const request of [anonymous.clone(), new Request(anonymous), omitted.clone(), new Request(omitted)]) {
    expect(request.headers.get('cookie')).toBeNull();
    await prepareSession(request, env);
    expect(sessionSubject(request)).toBeUndefined();
    expect(viewerCredential(request)).toBeNull();
  }
});

test('network requests and explicit replacement headers do not inherit fixture credentials', () => {
  setStoryRequestContext({ visitor: 'Signed In', url: '/en/orders' });
  const serverRequest = requestForStory();
  expect(new Request(serverRequest).headers.get('cookie')).toBe(serverRequest.headers.get('cookie'));
  expect(new Request(serverRequest, { headers: { accept: 'text/plain' } }).headers.get('cookie')).toBeNull();
  expect(new Request('https://example.test/').headers.get('cookie')).toBeNull();
});

test('a delayed member read stays with its original actor across guest and replacement visits', async () => {
  const url = '/en/subjects/fieldnotes/details';
  const released = Promise.withResolvers<void>();
  const read = createServerFn().handler(async () => {
    const request = getRequest().clone();
    await released.promise;
    return readSessionIdentity(request, env);
  });
  setStoryRequestContext({ visitor: 'Signed In', accountId: 'first-reader', url });
  const release = prepareStoryServerRequests();
  const firstToken = storySessionCsrfToken();
  const member = read();
  release();
  setStoryRequestContext({ visitor: 'Signed Out', url });
  const guest = read();
  setStoryRequestContext({ visitor: 'Signed In', accountId: 'second-reader', url });
  const next = read();
  released.resolve();
  expect(await member).toEqual({ state: 'signed-in', subject: 'first-reader', csrfToken: firstToken });
  expect(await guest).toEqual({ state: 'signed-out', csrfToken: null });
  expect(await next).toEqual({ state: 'signed-in', subject: 'second-reader', csrfToken: storySessionCsrfToken() });
});

test('an opted-in story server call preserves the submitted CSRF and requires the synthetic session token', async () => {
  setStoryRequestContext({ visitor: 'Signed In', url: '/en/check-in' });
  const release = prepareStoryServerRequests();
  const write = createServerFn({ method: 'POST' }).handler(async (_input: { headers?: HeadersInit }) => {
    const request = getRequest();
    await prepareSession(request, env);
    return {
      method: request.method,
      token: request.headers.get('X-CSRF-Token'),
      subject: sessionSubject(request),
    };
  });

  try {
    const token = storySessionCsrfToken();
    await expect(write({ headers: { 'X-CSRF-Token': token } })).resolves.toEqual({
      method: 'POST',
      token,
      subject: 'story-viewer',
    });
    await expect(write({ headers: { 'X-CSRF-Token': 'wrong' } })).rejects.toMatchObject({
      problem: { status: 403, code: 'forbidden' },
    });
    expect(getRequest().headers.get('X-CSRF-Token')).toBeNull();
  } finally {
    release();
  }
});
