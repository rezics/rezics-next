import { expect, test } from 'bun:test';
import { checkPublicSubjectPin, pinnedSubjectUrl, subjectPinAt } from '../src/public-subject-pin';

const webOrigin = 'https://rezics.com';
const id = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const locale = 'zh-Hant';
const pin = { id, locale };
const overview = `/${locale}/subjects/${id}`;

test('uses the exact Subject and language from an overview and reopens its ID-only Web route', () => {
  expect(subjectPinAt(`${webOrigin}${overview}/心`, webOrigin)).toEqual(pin);
  expect(pinnedSubjectUrl(webOrigin, pin)).toBe(`${webOrigin}${overview}`);
  expect(subjectPinAt(pinnedSubjectUrl(webOrigin, pin), webOrigin)).toEqual(pin);
});

test.each([
  `${webOrigin}/subjects/${id}/work`,
  `${webOrigin}/${locale}/zones/${id}/subjects/${id}/work`,
  `${webOrigin}${overview}/work?realm=private`,
  `${webOrigin}${overview}/work?board=${id}`,
  `${webOrigin}${overview}/work?view=relations`,
  `${webOrigin}${overview}/work?`,
  `${webOrigin}${overview}/work#section`,
  `${webOrigin}${overview}/work#`,
  `${webOrigin}${overview}/work/relations`,
  `${webOrigin}/${locale}/subjects/${id.toUpperCase()}/work`,
  `https://foreign.test${overview}/work`,
])('refuses a pin candidate outside the exact Web overview %s', (url) => {
  expect(subjectPinAt(url, webOrigin)).toBeUndefined();
});

test('checks public classification via anonymous HEAD and requires an exact uncached response', async () => {
  const replies: Array<{
    status: number;
    result: Awaited<ReturnType<typeof checkPublicSubjectPin>>;
    unmarked?: boolean;
    subject?: string;
    locale?: string;
    cache?: string;
    location?: string;
  }> = [
    { status: 204, result: 'public' },
    { status: 404, result: 'concealed' },
    { status: 404, unmarked: true, result: 'unavailable' },
    { status: 204, subject: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02', result: 'unavailable' },
    { status: 204, locale: 'ja', result: 'unavailable' },
    { status: 204, cache: 'private, max-age=60', result: 'unavailable' },
    { status: 302, location: '/canary', result: 'unavailable' },
  ];
  const requests: Array<{ method: string; path: string; cookie: string | null; authorization: string | null }> = [];
  let canaryVisits = 0;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === '/canary') {
        canaryVisits++;
        return new Response(null, { status: 204 });
      }
      const reply = replies[requests.length];
      requests.push({
        method: request.method,
        path,
        cookie: request.headers.get('cookie'),
        authorization: request.headers.get('authorization'),
      });
      if (!reply) return new Response(null, { status: 500 });
      const headers = new Headers({ 'cache-control': reply.cache ?? 'private, no-store' });
      if (!reply.unmarked) {
        headers.set('x-rezics-public-subject', reply.subject ?? id);
        headers.set('x-rezics-public-locale', reply.locale ?? locale);
      }
      if (reply.location) headers.set('location', reply.location);
      return new Response(null, { status: reply.status, headers });
    },
  });
  try {
    const { signal } = new AbortController();
    for (const { result } of replies) {
      expect(await checkPublicSubjectPin(server.url.origin, pin, signal)).toBe(result);
    }
    expect(requests).toEqual(
      replies.map(() => ({
        method: 'HEAD',
        path: `/_desktop/public-subject/${locale}/${id}`,
        cookie: null,
        authorization: null,
      })),
    );
    expect(canaryVisits).toBe(0);
  } finally {
    await server.stop(true);
  }
});
