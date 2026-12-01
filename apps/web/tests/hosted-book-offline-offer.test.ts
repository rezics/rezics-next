import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createKernelClient } from '@rezics/client';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { hostedBookHref } from '../src/books/reader/address';
import { createHostedCatalogueApi } from '../src/books/reader/native-api';
import { offlineBookOfferPath, offlineBookOfferResponse } from '../src/books/reader/offline-offer.server';

const id = (n: number) => `01800000-0000-7000-8000-${n.toString().padStart(12, '0')}`;
const catalogueId = id(1);
const release = id(2);
const structure = id(3);
const occurrenceId = id(4);
const postId = id(5);
const revisionId = id(6);
const authorId = id(7);
const bytes = Buffer.from(serializeDocument(fromPlainText('The paper lantern stood at the edge of the harbour.')));
const sha256 = createHash('sha256').update(bytes).digest('hex');
const chapterAddress = hostedBookHref(catalogueId, 'fr', {
  view: 'chapter',
  release,
  occurrence: occurrenceId,
  bodyPost: postId,
  bodyRevision: revisionId,
  bodySha256: sha256,
  bodyLanguage: 'en',
});
const config = JSON.stringify({ href: chapterAddress, authorId });
const title = {
  kind: 'publication',
  catalogueId,
  revisionId: release,
  sourceRevisionId: structure,
  title: 'The harbour production',
};
const body = {
  kind: 'publication',
  catalogueId,
  revisionId: release,
  sourceRevisionId: structure,
  selectedLanguage: 'en',
  occurrence: {
    occurrenceId,
    parentId: null,
    position: 0,
    kind: 'chapter',
    availability: 'available',
    title: 'The lantern',
    selectedLanguage: 'en',
    target: { threadId: id(8), postId, revisionId, sha256 },
  },
  document: { encoding: 'base64', canonicalBytes: bytes.toString('base64'), sha256, authorId, licence: 'CC0-1.0' },
};

function request(href = chapterAddress, method = 'GET') {
  return new Request(`https://web.test${offlineBookOfferPath}?${new URLSearchParams({ href })}`, {
    method,
    headers: { authorization: 'Bearer shall-not-be-forwarded', cookie: 'session=shall-not-be-forwarded' },
  });
}

function kernelFixture({
  catalogueValue = title,
  chapterValue = body,
  chapterStatus = 200,
}: { catalogueValue?: typeof title; chapterValue?: typeof body; chapterStatus?: number } = {}) {
  const calls: URL[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const nativeRequest = new Request(input, init);
      expect(nativeRequest.headers.has('authorization')).toBe(false);
      expect(nativeRequest.headers.has('cookie')).toBe(false);
      expect(nativeRequest.cache).toBe('no-store');
      expect(nativeRequest.redirect).toBe('manual');
      const url = new URL(nativeRequest.url);
      calls.push(url);
      return url.pathname.endsWith('/body')
        ? Response.json(chapterValue, { status: chapterStatus })
        : Response.json(catalogueValue);
    }) as typeof fetch,
  });
  return {
    calls,
    reader: (locale: string, signal: AbortSignal) => {
      expect(locale).toBe('fr');
      return createHostedCatalogueApi(client, null, signal);
    },
  };
}

test('only the configured exact chapter is offered, and HEAD never loads chapter bytes', async () => {
  const { calls, reader } = kernelFixture();
  const offer = await offlineBookOfferResponse(request(chapterAddress, 'HEAD'), config, reader);
  expect(offer.status).toBe(204);
  expect(offer.headers.get('cache-control')).toBe('private, no-store');
  expect(await offer.text()).toBe('');

  const other = chapterAddress.replace(occurrenceId, id(9));
  const duplicate = new URL(request().url);
  duplicate.searchParams.append('href', chapterAddress);
  const extra = new URL(request().url);
  extra.searchParams.append('prefetch', 'true');
  for (const [input, configured] of [
    [request(other, 'HEAD'), config],
    [request(), undefined],
    [request(), '{}'],
    [request(), JSON.stringify({ href: chapterAddress, authorId, all: true })],
    [request(other), JSON.stringify({ href: other, authorId: 'bad' })],
    [
      request(chapterAddress + '&subject=' + id(1)),
      JSON.stringify({ href: chapterAddress + '&subject=' + id(1), authorId }),
    ],
    [new Request(duplicate), config],
    [new Request(extra), config],
  ] as const) {
    const response = await offlineBookOfferResponse(input, configured, reader);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  }
  const post = await offlineBookOfferResponse(request(chapterAddress, 'POST'), config, reader);
  expect(post.status).toBe(405);
  expect(post.headers.get('allow')).toBe('GET, HEAD');
  expect(calls).toHaveLength(0);
});

test('GET loads the exact frozen title and full chapter body anonymously before issuing the verified manifest', async () => {
  const { calls, reader } = kernelFixture();
  const response = await offlineBookOfferResponse(request(), config, reader);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(await response.json()).toEqual({
    version: 1,
    permission: 'retain-offline',
    locale: 'fr',
    publicationTitle: title.title,
    resolution: body,
  });
  expect(calls.map(({ pathname, searchParams }) => [pathname, Object.fromEntries(searchParams)])).toEqual([
    [`/v1/hostedCatalogues/${catalogueId}`, { kind: 'publication', revisionId: release, includeTitle: '1' }],
    [
      `/v1/hostedCatalogues/${catalogueId}/occurrences/${occurrenceId}/body`,
      {
        kind: 'publication',
        revisionId: release,
        targetPostId: postId,
        targetRevisionId: revisionId,
        targetSha256: sha256,
        language: 'en',
      },
    ],
  ]);
});

test('native withdrawal, other authors or licences, and changed selection or bytes withhold the offer', async () => {
  for (const fixture of [
    { chapterStatus: 403 },
    { catalogueValue: { ...title, sourceRevisionId: id(9) } },
    { chapterValue: { ...body, catalogueId: id(9) } },
    { chapterValue: { ...body, selectedLanguage: 'fr' } },
    { chapterValue: { ...body, occurrence: { ...body.occurrence, occurrenceId: id(9) } } },
    { chapterValue: { ...body, document: { ...body.document, authorId: id(9) } } },
    { chapterValue: { ...body, document: { ...body.document, licence: 'CC-BY-4.0' } } },
    { chapterValue: { ...body, document: { ...body.document, canonicalBytes: btoa('tampered text') } } },
  ]) {
    const response = await offlineBookOfferResponse(request(), config, kernelFixture(fixture).reader);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.text()).toBe('');
  }
});

test('two exact offers read only the requested chapter and match its own author and CC0 licence', async () => {
  const secondBytes = Buffer.from(serializeDocument(fromPlainText('The second boat passed under the stone bridge.')));
  const secondDigest = createHash('sha256').update(secondBytes).digest('hex');
  const secondTitle = {
    ...title,
    catalogueId: id(11),
    revisionId: id(12),
    sourceRevisionId: id(13),
    title: 'The stone bridge',
  };
  const secondBody = {
    ...body,
    catalogueId: secondTitle.catalogueId,
    revisionId: secondTitle.revisionId,
    sourceRevisionId: secondTitle.sourceRevisionId,
    occurrence: {
      ...body.occurrence,
      occurrenceId: id(14),
      target: { threadId: id(15), postId: id(16), revisionId: id(17), sha256: secondDigest },
    },
    document: {
      ...body.document,
      canonicalBytes: secondBytes.toString('base64'),
      sha256: secondDigest,
      authorId: id(18),
    },
  };
  const secondAddress = hostedBookHref(secondTitle.catalogueId, 'fr', {
    view: 'chapter',
    release: secondTitle.revisionId,
    occurrence: secondBody.occurrence.occurrenceId,
    bodyPost: secondBody.occurrence.target.postId,
    bodyRevision: secondBody.occurrence.target.revisionId,
    bodySha256: secondDigest,
    bodyLanguage: 'en',
  });
  const twoOffers = JSON.stringify([
    { href: chapterAddress, authorId },
    { href: secondAddress, authorId: secondBody.document.authorId },
  ]);

  for (const [href, catalogueValue, chapterValue] of [
    [chapterAddress, title, body],
    [secondAddress, secondTitle, secondBody],
  ] as const) {
    const { calls, reader } = kernelFixture({ catalogueValue, chapterValue });
    const head = await offlineBookOfferResponse(request(href, 'HEAD'), twoOffers, reader);
    expect(head.status).toBe(204);
    expect(calls).toHaveLength(0);
    const downloaded = await offlineBookOfferResponse(request(href), twoOffers, reader);
    expect(downloaded.status).toBe(200);
    expect(await downloaded.json()).toMatchObject({ resolution: chapterValue, publicationTitle: catalogueValue.title });
    expect(calls.map((url) => url.pathname)).toEqual([
      `/v1/hostedCatalogues/${catalogueValue.catalogueId}`,
      `/v1/hostedCatalogues/${catalogueValue.catalogueId}/occurrences/${chapterValue.occurrence.occurrenceId}/body`,
    ]);
  }

  for (const fixture of [
    { chapterValue: { ...secondBody, document: { ...secondBody.document, authorId } } },
    { chapterValue: { ...secondBody, document: { ...secondBody.document, licence: 'CC-BY-4.0' } } },
    { chapterValue: secondBody, chapterStatus: 403 },
  ]) {
    const { reader } = kernelFixture({ catalogueValue: secondTitle, ...fixture });
    expect((await offlineBookOfferResponse(request(secondAddress), twoOffers, reader)).status).toBe(404);
  }
});

test('malformed offer pairs are refused before reading Content', async () => {
  const first = { href: chapterAddress, authorId };
  const second = { href: chapterAddress.replace(occurrenceId, id(9)), authorId: id(10) };
  const { calls, reader } = kernelFixture();
  for (const offers of [
    [],
    [first],
    [first, second, { ...second, href: chapterAddress.replace(occurrenceId, id(11)) }],
    [first, { ...first, authorId: second.authorId }],
    [first, { ...second, all: true }],
    [first, { ...second, href: second.href + '&subject=' + id(1) }],
    [first, { ...second, authorId: 'bad' }],
  ]) {
    expect((await offlineBookOfferResponse(request(), JSON.stringify(offers), reader)).status).toBe(404);
  }
  expect(calls).toHaveLength(0);
});
