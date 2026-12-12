import { expect, test } from 'bun:test';
import { fromPlainText, serializeDocument } from '@rezics/document';
import type { HostedCatalogueApi, HostedMetadata } from '../books/reader/native-api';
import { narrataEditions, type NarrataEdition } from './book';
import { nativeNarrataContent } from './native-content.server';

const id = (suffix: number) => `00000000-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
const edition: NarrataEdition = {
  catalogueId: id(1),
  release: id(2),
  workId: 'harbor-lights',
  publicationId: 'a'.repeat(64),
  artifactId: 'artifact:' + 'b'.repeat(64),
  fullGraph: true,
  chapters: { quay: id(4) },
  labels: { title: { en: 'Harbor Lights', 'zh-Hans': '港湾灯火' } },
};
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

function fixture(source: 'post' | 'document' = 'post') {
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
    read: nativeNarrataContent(api, edition, sourceRevision, 'zh-Hant', 'zh-Hans'),
    setRow(value: HostedMetadata) {
      row = value;
    },
    setBody(value: HostedMetadata) {
      replacement = value;
    },
    bodyChecks: () => bodyChecks,
  };
}

test('Narrata content uses the authorized native publication, language and exact revision', async () => {
  const chapter = fixture();
  expect(await chapter.read.allChaptersAvailable()).toBe(true);
  expect(await chapter.read.item('body', 'quay')).toMatchObject({ status: 'document', revision: id(7), document });
  const title = await chapter.read.item('label', 'chapter.quay');
  expect(title).toMatchObject({ status: 'ok', payload: { text: '码头' } });
  if (title.status !== 'ok' || !title.href) throw new Error('Missing authorized chapter link');
  const href = new URL(title.href, 'https://example.test');
  expect(href.pathname).toBe(`/zh-Hant/books/${edition.catalogueId}/read`);
  expect(href.searchParams.get('bodyPost')).toBe(id(6));
  expect(href.searchParams.has('bodyDocument')).toBe(false);
  expect(href.searchParams.get('bodyRevision')).toBe(id(7));
  expect(href.searchParams.get('bodyLanguage')).toBe('zh-Hans');
  expect(await chapter.read.item('label', 'title')).toMatchObject({ status: 'ok', payload: { text: '港湾灯火' } });
  expect(chapter.bodyChecks()).toBe(1);
});

test('Narrata pins original documents to the bound publication and refuses source substitution', async () => {
  const chapter = fixture('document');
  const target = { catalogueId: edition.catalogueId, documentId: id(6), revisionId: id(7), sha256 };
  const original = { ...metadata, occurrence: { ...metadata.occurrence, target } };
  chapter.setRow(original);
  expect(await chapter.read.allChaptersAvailable()).toBe(true);
  const label = await chapter.read.item('label', 'chapter.quay');
  if (label.status !== 'ok' || !label.href) throw new Error('Missing document link');
  const href = new URL(label.href, 'https://example.test');
  expect(href.searchParams.get('bodyDocument')).toBe(id(6));
  expect(href.searchParams.has('bodyPost')).toBe(false);
  expect(href.searchParams.get('bodyRevision')).toBe(id(7));
  expect(href.searchParams.get('bodySha256')).toBe(sha256);
  expect(await chapter.read.item('body', 'quay')).toMatchObject({ status: 'document', document });

  chapter.setBody(metadata);
  expect(await chapter.read.item('body', 'quay')).toEqual({ status: 'unavailable' });
  chapter.setRow({ ...metadata, occurrence: { ...metadata.occurrence, target: { ...target, catalogueId: id(9) } } });
  expect(await chapter.read.allChaptersAvailable()).toBe(false);
  expect(await chapter.read.item('label', 'chapter.quay')).toEqual({ status: 'unavailable' });
  expect(chapter.bodyChecks()).toBe(2);
});

test('Narrata refuses withheld or changed native chapter coordinates', async () => {
  const chapter = fixture();
  chapter.setRow({ ...metadata, sourceRevisionId: id(9) });
  expect(await chapter.read.allChaptersAvailable()).toBe(false);
  expect(await chapter.read.item('label', 'chapter.quay')).toEqual({ status: 'unavailable' });
  expect(await chapter.read.item('body', 'quay')).toEqual({ status: 'unavailable' });
  expect(await chapter.read.item('label', 'chapter.unlisted')).toEqual({ status: 'unavailable' });
  expect(chapter.bodyChecks()).toBe(0);
});

test('one saved artifact always resolves to one exact native publication in its work', () => {
  const update = { ...edition, release: id(9), artifactId: 'artifact:' + 'c'.repeat(64) };
  expect(narrataEditions(JSON.stringify([edition, update]))).toEqual([edition, update]);
  expect(narrataEditions(JSON.stringify([edition, { ...update, artifactId: edition.artifactId }]))).toEqual([]);
  expect(narrataEditions(JSON.stringify([edition, { ...update, catalogueId: id(10) }]))).toEqual([]);
});
