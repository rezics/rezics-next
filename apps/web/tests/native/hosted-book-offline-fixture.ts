import { hostedBookHref } from '../../src/books/reader/address';
import { createHostedCatalogueApi } from '../../src/books/reader/native-api';
import { createOfflineHostedBookSource, type OfflineHostedBookManifest } from '../../src/books/reader/offline-source';
import { createPrepublishedReaderControl } from './hosted-book-journey-fixture.ts';
import type { NativeWebStack } from './stack.ts';

const originalChapterText =
  'At dusk I placed a paper lantern beside the headland path and watched the first boat turn home.';
const chapterTitle = 'The headland lantern';

/** Explicitly offer this original CC0 text for local retention in the isolated app acceptance fixture. */
export async function createHostedBookOfflineFixture(stack: NativeWebStack) {
  const book = await createPrepublishedReaderControl(stack, originalChapterText, {
    publicationTitle: 'Headland offline Book',
    chapterTitle,
    chapterLicence: 'CC0-1.0',
  });
  const catalogue = createHostedCatalogueApi(book.anonymous, null, new AbortController().signal);
  const selection = { kind: 'publication', revisionId: book.publicationRevisionId } as const;
  const [publication, resolved] = await Promise.all([
    catalogue.catalogue(book.catalogueId, { ...selection, includeTitle: '1' }),
    catalogue.resolve(book.catalogueId, book.occurrenceId, selection),
  ]);

  if (
    publication.state !== 'ready' ||
    publication.value.kind !== 'publication' ||
    publication.value.catalogueId !== book.catalogueId ||
    publication.value.revisionId !== book.publicationRevisionId ||
    publication.value.sourceRevisionId !== book.structureRevisionId ||
    !publication.value.title?.trim() ||
    resolved.state !== 'ready'
  )
    throw new Error('The original offline fixture did not publish an exact anonymously readable chapter');
  const resolution = resolved.value;
  const document = resolution.document;
  const occurrence = resolution.occurrence;
  if (
    resolution.kind !== 'publication' ||
    resolution.catalogueId !== book.catalogueId ||
    resolution.revisionId !== book.publicationRevisionId ||
    resolution.sourceRevisionId !== book.structureRevisionId ||
    occurrence.kind !== 'chapter' ||
    occurrence.availability !== 'available' ||
    occurrence.occurrenceId !== book.occurrenceId ||
    occurrence.title !== chapterTitle ||
    occurrence.target.threadId !== book.chapter.threadId ||
    occurrence.target.postId !== book.chapter.postId ||
    occurrence.target.revisionId !== book.chapter.revisionId ||
    occurrence.target.sha256 !== book.chapter.sha256 ||
    document?.sha256 !== book.chapter.sha256 ||
    document.authorId !== book.authorAccountId ||
    document.licence !== 'CC0-1.0'
  )
    throw new Error('The served chapter differs from the original authored CC0 bytes or exact publication');

  // This fixture owns the original text and explicitly grants offline retention of this one verified public result.
  const manifest: OfflineHostedBookManifest = {
    version: 1,
    permission: 'retain-offline',
    locale: 'en',
    publicationTitle: publication.value.title,
    resolution: {
      ...resolution,
      kind: resolution.kind,
      sourceRevisionId: resolution.sourceRevisionId,
      occurrence: { ...occurrence, kind: occurrence.kind, availability: occurrence.availability },
      document: { ...document, licence: document.licence },
    },
  };
  const download = await createOfflineHostedBookSource(manifest);
  if (!download) throw new Error('The exact authorized CC0 fixture failed the mounted offline-source contract');
  const { bodyLanguage } = download.address.selection;
  const href = hostedBookHref(book.catalogueId, 'en', {
    view: 'chapter',
    release: book.publicationRevisionId,
    occurrence: book.occurrenceId,
    bodyPost: book.chapter.postId,
    bodyRevision: book.chapter.revisionId,
    bodySha256: book.chapter.sha256,
    ...(bodyLanguage ? { bodyLanguage } : {}),
  });
  download.retire();
  return { href, chapterTitle, chapterText: originalChapterText, manifest };
}
