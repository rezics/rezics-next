import { expect, test } from 'bun:test';
import { fromPlainText, serializeDocument } from '@rezics/document';
import type { HostedCatalogueApi, HostedMetadata } from '../books/reader/native-api';
import { nativeNarrataContent } from './native-content.server';

const id = (suffix: number) => `00000000-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
const edition = { catalogueId: id(1), release: id(2) };
const sourceRevision = id(3);
const document = fromPlainText('A lantern lights the pier.');
const bytes = new TextEncoder().encode(serializeDocument(document));
const sha256 = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
const metadata = {
  catalogueId: edition.catalogueId,
  revisionId: edition.release,
  sourceRevisionId: sourceRevision,
  kind: 'publication',
  occurrence: {
    kind: 'chapter',
    availability: 'available',
    occurrenceId: id(4),
    parentId: null,
    position: 0,
    selectedLanguage: 'zh-Hans',
    title: '码头',
    target: { threadId: id(5), postId: id(6), revisionId: id(7), sha256 },
  },
} satisfies HostedMetadata;

function fixture(source: 'post' | 'document' = 'post', failure?: 'unavailable' | 'changed' | 'not-found') {
  let row: HostedMetadata = metadata;
  let replacement: HostedMetadata | undefined;
  let bodyChecks = 0;
  const missing = async () => ({ state: 'not-found' as const });
  const api: HostedCatalogueApi = {
    catalogue: missing,
    children: missing,
    navigate: missing,
    partPath: missing,
    resolve: missing,
    metadata: async () => ({ state: 'ready', value: row }),
    body: async (catalogueId, occurrenceId, query) => {
      expect(catalogueId).toBe(edition.catalogueId);
      expect(occurrenceId).toBe(id(4));
      expect(query).toEqual({
        kind: 'publication',
        revisionId: edition.release,
        language: 'zh-Hans',
        ...(source === 'document' ? { targetDocumentId: id(6) } : { targetPostId: id(6) }),
        targetRevisionId: id(7),
        targetSha256: sha256,
      });
      bodyChecks++;
      if (failure) return { state: failure };
      return {
        state: 'ready',
        value: {
          ...(replacement ?? row),
          selectedLanguage: 'zh-Hans',
          document: {
            encoding: 'base64',
            canonicalBytes: Buffer.from(bytes).toString('base64'),
            sha256,
            authorId: id(8),
            licence: 'CC0-1.0',
          },
        },
      };
    },
  };
  return {
    read: nativeNarrataContent(api, edition, sourceRevision, 'zh-Hant'),
    setRow(value: HostedMetadata) {
      row = value;
    },
    setBody(value: HostedMetadata) {
      replacement = value;
    },
    bodyChecks: () => bodyChecks,
  };
}

test('a failed body read can be retried at the current step while a withdrawn body stays hidden', async () => {
  for (const state of ['unavailable', 'changed'] as const) {
    await expect(fixture('post', state).read.chapter(id(4))).rejects.toThrow('unavailable');
  }
  expect(await fixture('post', 'not-found').read.chapter(id(4))).toBeNull();
});

test('Narrata content uses the authorized native publication, language and exact revision', async () => {
  const chapter = fixture();
  const result = await chapter.read.chapter(id(4), { language: 'zh-Hans', preferredLanguages: [] });
  expect(result).toMatchObject({ document, title: '码头', language: 'zh-Hans' });
  if (!result) throw new Error('Missing authorized chapter link');
  const href = new URL(result.href, 'https://example.test');
  expect(href.pathname).toBe(`/zh-Hant/books/${edition.catalogueId}/read`);
  expect(href.searchParams.get('bodyPost')).toBe(id(6));
  expect(href.searchParams.has('bodyDocument')).toBe(false);
  expect(href.searchParams.get('bodyRevision')).toBe(id(7));
  expect(href.searchParams.get('bodyLanguage')).toBe('zh-Hans');
  expect(chapter.bodyChecks()).toBe(1);
});

test('Narrata pins original documents to the bound publication and refuses source substitution', async () => {
  const chapter = fixture('document');
  const target = { catalogueId: edition.catalogueId, documentId: id(6), revisionId: id(7), sha256 };
  const original = { ...metadata, occurrence: { ...metadata.occurrence, target } };
  chapter.setRow(original);
  const result = await chapter.read.chapter(id(4));
  expect(result?.document).toEqual(document);
  if (!result) throw new Error('Missing document link');
  const href = new URL(result.href, 'https://example.test');
  expect(href.searchParams.get('bodyDocument')).toBe(id(6));
  expect(href.searchParams.has('bodyPost')).toBe(false);
  expect(href.searchParams.get('bodyRevision')).toBe(id(7));
  expect(href.searchParams.get('bodySha256')).toBe(sha256);

  chapter.setBody(metadata);
  expect(await chapter.read.chapter(id(4))).toBeNull();
  chapter.setRow({ ...metadata, occurrence: { ...metadata.occurrence, target: { ...target, catalogueId: id(9) } } });
  expect(await chapter.read.chapter(id(4))).toBeNull();
  expect(chapter.bodyChecks()).toBe(2);
});

test('a different release, source structure or occurrence withholds the chapter before any body read', async () => {
  const chapter = fixture();
  for (const row of [
    { ...metadata, sourceRevisionId: id(9) },
    { ...metadata, revisionId: id(9) },
    { ...metadata, occurrence: { ...metadata.occurrence, occurrenceId: id(9) } },
  ]) {
    chapter.setRow(row);
    expect(await chapter.read.chapter(id(4))).toBeNull();
  }
  expect(chapter.bodyChecks()).toBe(0);
});
