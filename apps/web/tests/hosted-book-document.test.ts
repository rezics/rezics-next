import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createKernelClient } from '@rezics/client';
import { documentParagraphs, fromPlainText, serializeDocument } from '@rezics/document';
import * as v from 'valibot';
import {
  bodySearch,
  hostedBookSearch,
  hostedBookVisitSchema,
  parseCanonicalChapterHref,
  parseHostedBookSearch,
} from '../src/books/reader/address';
import { chapterPrintHref, chapterPrintOffer } from '../src/books/reader/chapter-print-offer';
import { checkpointBody, checkpointCommandSchema, readHostedCheckpoint } from '../src/books/reader/checkpoint-api';
import { matchesCheckpointChapter } from '../src/books/reader/checkpoint-position';
import {
  desktopPublicChapterAdmission,
  desktopPublicChapterAdmissionPath,
} from '../src/books/reader/desktop-public-chapter-admission';
import { readHostedDiscovery } from '../src/books/reader/discovery';
import { createHostedCatalogueApi } from '../src/books/reader/native-api';
import { readHostedBook } from '../src/books/reader/native-mapper';
import { offlineBookOfferResponse } from '../src/books/reader/offline-offer.server';
import {
  createOfflineHostedBookSource,
  offlineBookHref,
  type OfflineHostedBookManifest,
} from '../src/books/reader/offline-source';
import { passageBookmarkChapterOf, readChapterPassageBookmarks } from '../src/books/reader/passage-bookmarks';
import { bookAddressWithinBounds, sameSelection } from '../src/books/reader/source';
import { observeHostedBookVisit } from '../src/books/reader/visit';
import { narrataPlayHref } from '../src/narrata/book';
import { parsePlaySearch } from '../src/narrata/play-route';
import { playReadingLinks } from '../src/narrata/reading-address';
import { parseSearch } from '../src/router-search';

const id = (n: number) => '00000000-0000-7000-8000-' + String(n).padStart(12, '0');
const catalogueId = id(1);
const release = id(2);
const occurrenceId = id(4);
const documentId = id(5);
const authorId = id(6);
const revisionId = id(7);
const subjectId = id(8);
const manuscript = fromPlainText('The sea was calm.\nThe boat came in before dawn.');
const bytes = Buffer.from(serializeDocument(manuscript));
const sha256 = createHash('sha256').update(bytes).digest('hex');
const publication = { kind: 'publication', catalogueId, revisionId: release, sourceRevisionId: id(3) };
const original = { catalogueId, documentId, revisionId, sha256 };
const post = { threadId: id(9), postId: documentId, revisionId, sha256 };
const chapter = {
  kind: 'chapter',
  availability: 'available',
  occurrenceId,
  parentId: null,
  position: 0,
  title: 'Arrival',
};
const pin = { bodyDocument: documentId, bodyRevision: revisionId, bodySha256: sha256 };
const exact = { targetDocumentId: documentId, targetRevisionId: revisionId, targetSha256: sha256 };
const address = {
  catalogueId,
  publicationRevisionId: release,
  occurrenceId,
  bodyLanguage: 'en',
  ...exact,
  documentPosition: { blockId: documentParagraphs(manuscript)[1]!.id, offset: 4 },
};
const search = parseHostedBookSearch({
  view: 'chapter',
  release,
  occurrence: occurrenceId,
  ...pin,
  bodyLanguage: 'en',
  language: 'fr',
  returnParent: id(10),
  returnCursor: 'branch/2',
  catalogueReturn: '1',
  catalogueCursor: 'chooser/3',
  subject: subjectId,
});
const signal = new AbortController().signal;

function fixture() {
  let target: unknown = original;
  const calls: URL[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const url = new URL(new Request(input, init).url);
      calls.push(url);
      const occurrence = { ...chapter, target, selectedLanguage: 'en' };
      const path = url.pathname;
      if (path.endsWith('/libraryHostedReading/metadata'))
        return Response.json({
          state: 'saved',
          revision: '1',
          subjectId,
          address,
          metadata: { ...chapter, target, bodyLanguage: 'en' },
        });
      if (path.includes('/subjects/'))
        return Response.json({ subjectId, items: [{ ...publication, threadId: null }], nextCursor: null });
      if (path.endsWith('/metadata')) return Response.json({ ...publication, occurrence });
      if (path.endsWith('/body'))
        return Response.json({
          ...publication,
          occurrence,
          selectedLanguage: 'en',
          document: {
            encoding: 'base64',
            canonicalBytes: bytes.toString('base64'),
            sha256,
            authorId,
            licence: 'CC0-1.0',
            ...(target === original ? { subjectIds: [id(14)] } : {}),
          },
        });
      if (path.endsWith('/navigation')) return Response.json({ ...publication, items: [], nextCursor: null });
      if (path.endsWith('/children')) return Response.json({ ...publication, items: [occurrence], nextCursor: null });
      if (path.endsWith('/languages'))
        return Response.json({
          ...publication,
          occurrenceId,
          items: [{ language: 'en', title: chapter.title, target, isDefault: true }],
          nextCursor: null,
        });
      if (path.endsWith('/hostedCatalogues/' + catalogueId)) return Response.json({ ...publication, title: 'Harbour' });
      throw new Error('Unexpected reader call ' + path);
    },
  });
  const api = createHostedCatalogueApi(client, null, signal);
  const visit = () => observeHostedBookVisit(api, { catalogueId, locale: 'en', search }, { kind: 'anonymous' }, 'Book');
  const open = async () => {
    const result = await visit();
    if (result.state !== 'ready' || result.address.kind !== 'chapter') throw new Error('Expected a released chapter');
    return {
      request: { address: result.address, locale: 'en', limit: 40, ancestorLimit: 24 } as const,
      chapterTitle: result.selectedChapterTitle,
      contents: result.contentsReturn,
    };
  };
  return {
    api,
    calls,
    client,
    open,
    visit,
    replace: (value: unknown) => {
      target = value;
    },
  };
}

test('a document opens from a threadless catalogue and keeps its exact address through playback and resume', async () => {
  const { api, calls, client, open } = fixture();
  expect(await readHostedDiscovery(client, null, subjectId, undefined, signal)).toMatchObject({
    state: 'ready',
    value: { items: [{ catalogueId, threadId: null }] },
  });
  const { request, chapterTitle, contents } = await open();
  expect(chapterTitle).toBe(chapter.title);
  expect(calls.some(({ pathname }) => pathname.endsWith('/body'))).toBe(false);
  const images: unknown[] = [];
  const result = await readHostedBook(
    api,
    request,
    'Harbour',
    signal,
    undefined,
    undefined,
    async (_document, source) => {
      images.push(source);
    },
  );
  if (result.state !== 'ready' || result.page.kind !== 'chapter') throw new Error('Expected the admitted document');
  expect(serializeDocument(result.page.body.document)).toBe(bytes.toString());
  expect(result.page.manuscript).toEqual({ licence: 'CC0-1.0', subjectIds: [id(14)] });
  expect(images).toEqual([{ ...original, publicationId: release, occurrenceId, language: 'en' }]);
  const reads = calls.filter(({ pathname }) => /\/(metadata|body)$/.test(pathname));
  expect(reads).toHaveLength(2);
  for (const { searchParams } of reads)
    expect(Object.fromEntries(searchParams)).toEqual({
      kind: 'publication',
      revisionId: release,
      language: 'en',
      ...exact,
    });

  const href = narrataPlayHref(catalogueId, release, 'en', {
    ...hostedBookSearch(request.address, contents),
    subject: subjectId,
    catalogueReturn: '1',
    catalogueCursor: 'chooser/3',
  });
  const links = playReadingLinks(
    catalogueId,
    'en',
    parsePlaySearch(parseSearch(new URL(href, 'https://web.test').search)),
  );
  if (!links.chapter) throw new Error('Expected a chapter return');
  expect(parseHostedBookSearch(parseSearch(new URL(links.chapter, 'https://web.test').search))).toEqual(search);
  expect(parseSearch(new URL(links.contents, 'https://web.test').search)).toMatchObject({
    ...pin,
    view: 'contents',
    parent: id(10),
    cursor: 'branch/2',
    catalogueCursor: 'chooser/3',
  });

  const saved = await readHostedCheckpoint(client, 'viewer', subjectId, signal);
  if (saved.state !== 'ready' || saved.value.state !== 'saved') throw new Error('Expected the saved document');
  expect(saved.value.address).toEqual(address);
  expect(saved.value.resume).toEqual({
    availability: 'available',
    title: chapter.title,
    position: chapter.position,
    targetDocumentId: documentId,
  });
  expect(bodySearch(checkpointBody(saved.value.address))).toEqual(pin);
  expect(matchesCheckpointChapter(saved.value.address, result.page)).toBe(true);
  const passage = { id: id(11), name: 'Opening', address };
  const { targetDocumentId, ...rest } = address;
  const other = { ...passage, id: id(12), address: { ...rest, targetPostId: targetDocumentId } };
  expect(matchesCheckpointChapter(other.address, result.page)).toBe(false);
  expect(
    readChapterPassageBookmarks({ state: 'ready', rows: [other, passage] }, passageBookmarkChapterOf(result.page)!),
  ).toEqual([passage]);
});

test('an opening, foreign target or mixed pin cannot select a chapter or fall back to another source', async () => {
  const { api, client, open, visit, replace } = fixture();
  const { request } = await open();
  const { selection } = request.address;
  const opening = { ...selection, body: { documentId: catalogueId, revisionId, sha256 } };
  expect(bookAddressWithinBounds({ ...request.address, selection: opening })).toBe(false);
  expect(sameSelection(selection, { ...selection, body: { postId: documentId, revisionId, sha256 } })).toBe(false);
  const openingReturn = parsePlaySearch({ ...search, bodyDocument: catalogueId });
  expect(playReadingLinks(catalogueId, 'en', openingReturn).chapter).toBeNull();
  expect(() => parsePlaySearch({ ...search, bodyPost: documentId })).toThrow();
  expect(() => parseHostedBookSearch({ ...search, bodyRevision: undefined })).toThrow();
  expect(
    v.is(hostedBookVisitSchema, { locale: 'en', catalogueId, search: { ...search, bodyDocument: catalogueId } }),
  ).toBe(false);
  const save = { kind: 'save', subjectId, address, expectedRevision: '0' };
  expect(v.is(checkpointCommandSchema, save)).toBe(true);
  expect(v.is(checkpointCommandSchema, { ...save, expectedRevision: null })).toBe(false);
  expect(v.is(checkpointCommandSchema, { ...save, address: { ...address, targetPostId: documentId } })).toBe(false);

  replace(post);
  expect(await visit()).toEqual({ state: 'changed' });
  expect(await readHostedBook(api, request, 'Harbour', signal)).toEqual({ state: 'unavailable' });
  expect(await readHostedCheckpoint(client, 'viewer', subjectId, signal)).toEqual({ state: 'unavailable' });
  const query = { kind: 'publication', revisionId: release } as const;
  for (const target of [
    { ...post, ...original },
    { ...original, catalogueId: id(12) },
    { ...original, documentId: catalogueId },
  ]) {
    replace(target);
    expect(await visit()).toEqual({ state: 'unavailable' });
    expect(await api.children(catalogueId, query)).toEqual({ state: 'unavailable' });
    expect(await api.languages!(catalogueId, occurrenceId, query)).toEqual({ state: 'unavailable' });
    expect(await readHostedCheckpoint(client, 'viewer', subjectId, signal)).toEqual({ state: 'unavailable' });
  }
});

test('offline and print offers use the canonical document pin and refuse an equivalent-looking Post', async () => {
  const { api, open, replace, calls } = fixture();
  const { request } = await open();
  const href = offlineBookHref(request.address, 'en');
  expect(href).toBe(
    `/en/books/${catalogueId}/read?view=chapter&release=${release}&occurrence=${occurrenceId}` +
      `&bodyDocument=${documentId}&bodyRevision=${revisionId}&bodySha256=${sha256}&bodyLanguage=en`,
  );
  const admission = await desktopPublicChapterAdmission(
    new Request('https://web.test' + desktopPublicChapterAdmissionPath + '?' + new URLSearchParams({ href }), {
      method: 'HEAD',
    }),
    () => api,
  );
  expect(admission.status).toBe(204);
  expect(calls.some(({ pathname }) => pathname.endsWith('/body'))).toBe(false);
  expect(parseCanonicalChapterHref(href + '&bodyPost=' + documentId)).toBeUndefined();
  expect(parseCanonicalChapterHref(href + '&subject=' + subjectId)).toBeUndefined();
  const print = JSON.stringify({ href, authorId, publicationTitle: 'Harbour', byline: 'M' });
  expect(chapterPrintOffer(print)?.selection).toEqual(request.address.selection);
  const other = { ...request.address.selection, body: { postId: documentId, revisionId, sha256 } };
  expect(chapterPrintHref(print, { ...request.address, selection: other }, 'en')).toBeUndefined();
  const download = () =>
    offlineBookOfferResponse(
      new Request('https://web.test/api/book-offline-offer?' + new URLSearchParams({ href })),
      JSON.stringify({ href, authorId }),
      () => api,
    );
  const response = await download();
  expect(response.status).toBe(200);
  const manifest = (await response.json()) as OfflineHostedBookManifest;
  const offline = await createOfflineHostedBookSource(manifest);
  expect(offline?.address).toEqual({
    kind: 'chapter',
    publication: request.address.publication,
    selection: request.address.selection,
  });
  offline?.retire();
  const wrongBook = { ...original, catalogueId: id(12) };
  const invalid = {
    ...manifest,
    resolution: { ...manifest.resolution, occurrence: { ...manifest.resolution.occurrence, target: wrongBook } },
  };
  expect(await createOfflineHostedBookSource(invalid)).toBeNull();
  replace(post);
  expect((await download()).status).toBe(404);
});
