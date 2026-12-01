import { expect, test } from 'bun:test';
import { createKernelClient, SESSION_HEADER } from '@rezics/client';
import { hostedBookHref } from '../src/books/reader/address';
import {
  desktopPublicChapterAdmission,
  desktopPublicChapterAdmissionPath,
} from '../src/books/reader/desktop-public-chapter-admission';
import { createHostedCatalogueApi } from '../src/books/reader/native-api';

const catalogueId = '01800000-0000-7000-8000-000000000001';
const release = '01800000-0000-7000-8000-000000000002';
const sourceRevisionId = '01800000-0000-7000-8000-000000000003';
const occurrenceId = '01800000-0000-7000-8000-000000000004';
const bodyPost = '01800000-0000-7000-8000-000000000005';
const bodyRevision = '01800000-0000-7000-8000-000000000006';
const threadId = '01800000-0000-7000-8000-000000000007';
const newerRelease = '01800000-0000-7000-8000-000000000008';
const bodySha256 = 'a'.repeat(64);
const locale = 'fr';
const exact = hostedBookHref(catalogueId, locale, {
  view: 'chapter',
  release,
  occurrence: occurrenceId,
  bodyPost,
  bodyRevision,
  bodySha256,
  bodyLanguage: 'zh-Hant',
});
const cataloguePath = `/v1/hostedCatalogues/${catalogueId}`;
const metadataPath = `${cataloguePath}/occurrences/${occurrenceId}/metadata`;

const catalogue = { kind: 'publication', catalogueId, revisionId: release, sourceRevisionId };
const slot = { occurrenceId, parentId: null, position: 0, kind: 'chapter' };
const chapter = {
  ...slot,
  availability: 'available',
  title: 'The lantern',
  selectedLanguage: 'zh-Hant',
  target: { threadId, postId: bodyPost, revisionId: bodyRevision, sha256: bodySha256 },
};

function admissionRequest(href = exact, method = 'HEAD') {
  return new Request(`https://web.test${desktopPublicChapterAdmissionPath}?${new URLSearchParams({ href })}`, {
    method,
    headers: { authorization: 'Bearer ignored', cookie: 'session=ignored', [SESSION_HEADER]: 'ignored' },
  });
}

function kernelFixture(readMetadata: () => Response, currentRelease = release) {
  const requests: Request[] = [];
  const locales: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      const url = new URL(request.url);
      if (url.pathname === metadataPath) return readMetadata();
      if (url.pathname === cataloguePath)
        return Response.json({ ...catalogue, revisionId: url.searchParams.get('revisionId') ?? currentRelease });
      throw new Error('Unexpected Kernel operation');
    },
  });
  return {
    requests,
    locales,
    respond: (request = admissionRequest()) =>
      desktopPublicChapterAdmission(request, (locale, signal) => {
        locales.push(locale);
        return createHostedCatalogueApi(client, null, signal);
      }),
  };
}

function expectAdmission(response: Response, status: number, href: string | null = null) {
  expect(response.status).toBe(status);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('x-rezics-public-book-chapter')).toBe(href);
  expect(response.headers.get('location')).toBeNull();
  expect(response.body).toBeNull();
}

test('Desktop admits the exact frozen chapter anonymously without reading bytes', async () => {
  const fixture = kernelFixture(() => Response.json({ ...catalogue, occurrence: chapter }), newerRelease);
  expectAdmission(await fixture.respond(), 204, exact);
  expect(fixture.locales).toEqual([locale]);
  expect(fixture.requests.map(({ url }) => new URL(url).pathname)).toEqual([
    cataloguePath,
    cataloguePath,
    metadataPath,
  ]);
  for (const request of fixture.requests) {
    expect(request.method).toBe('GET');
    expect(request.cache).toBe('no-store');
    expect(request.redirect).toBe('manual');
    expect(request.headers.get('authorization')).toBeNull();
    expect(request.headers.get('cookie')).toBeNull();
    expect(request.headers.get(SESSION_HEADER)).toBeNull();
  }
  expect(new URL(fixture.requests[1]!.url).searchParams.get('revisionId')).toBe(release);
  expect(Object.fromEntries(new URL(fixture.requests[2]!.url).searchParams)).toEqual({
    kind: 'publication',
    revisionId: release,
    language: 'zh-Hant',
    targetPostId: bodyPost,
    targetRevisionId: bodyRevision,
    targetSha256: bodySha256,
  });
});

test('Desktop accepts an exact omitted language through native default selection', async () => {
  const href = exact.replace('&bodyLanguage=zh-Hant', '');
  const fixture = kernelFixture(() => Response.json({ ...catalogue, occurrence: chapter }));
  expectAdmission(await fixture.respond(admissionRequest(href)), 204, href);
  expect(fixture.requests).toHaveLength(2);
  expect(new URL(fixture.requests[1]!.url).searchParams.has('language')).toBe(false);
});

test('Desktop rejects malformed, duplicate and extra address data before a Kernel read', async () => {
  const fixture = kernelFixture(() => Response.json({ ...catalogue, occurrence: chapter }));
  const wrongMethod = await fixture.respond(admissionRequest(exact, 'GET'));
  expectAdmission(wrongMethod, 405);
  expect(wrongMethod.headers.get('allow')).toBe('HEAD');
  for (const href of [
    `https://web.test${exact}`,
    `/${exact}`,
    `${exact}#chapter-start`,
    `${exact}&returnCursor=private`,
    `${exact}&release=${release}`,
    exact.replace('view=chapter', 'view=contents'),
    exact.replace(`&bodyRevision=${bodyRevision}`, ''),
    exact.replace('bodyLanguage=zh-Hant', 'bodyLanguage=zh-hant'),
    exact.replace(`view=chapter&release=${release}`, `release=${release}&view=chapter`),
    exact.replace(`/${locale}/books/`, `/${locale}/other/`),
  ]) {
    expectAdmission(await fixture.respond(admissionRequest(href)), 404);
  }
  const duplicate = new URL(admissionRequest().url);
  duplicate.searchParams.append('href', exact);
  expectAdmission(await fixture.respond(new Request(duplicate, { method: 'HEAD' })), 404);
  expect(fixture.locales).toEqual([]);
  expect(fixture.requests).toEqual([]);
});

test('Desktop marks definitive withdrawal and leaves changed or unavailable reads retryable', async () => {
  for (const response of [
    Response.json({ code: 'not_found' }, { status: 404 }),
    Response.json({ ...catalogue, occurrence: { ...slot, availability: 'unavailable' } }),
  ]) {
    expectAdmission(await kernelFixture(() => response).respond(), 404, exact);
  }
  for (const response of [
    Response.json({ code: 'dependency_unavailable' }, { status: 503 }),
    Response.json({ code: 'conflict' }, { status: 412 }),
    Response.json({ ...catalogue, sourceRevisionId: newerRelease, occurrence: chapter }),
    Response.json({ ...catalogue, occurrence: { ...chapter, selectedLanguage: 'en' } }),
    Response.json({ ...catalogue, occurrence: { ...chapter, target: { ...chapter.target, sha256: 'b'.repeat(64) } } }),
  ]) {
    expectAdmission(await kernelFixture(() => response).respond(), 503);
  }
  expectAdmission(await desktopPublicChapterAdmission(admissionRequest(), () => undefined), 503);
});
