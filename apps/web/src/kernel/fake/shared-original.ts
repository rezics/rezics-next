import { fromPlainText, serializeDocument } from '@rezics/document';
import { createIllustrativeBookDocument } from '../../books/reader/illustrative-source';
import type { FakeRoute } from '../fake-modules';

// Public snapshot of the Studio ShareOpening example. The unlisted book has no Subject.
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
export const sharedOriginal = {
  catalogueId: id(71),
  title: 'The Last Ferry',
  opening: 'The ferry stopped running in September. Every evening since, someone has lit the landing lamps.',
  chapter: 'A ticket for two',
  text: 'On the first night of frost, I found two new tickets tucked into the latch of the empty booth.',
};
const { catalogueId, title, opening, chapter, text } = sharedOriginal;
const openingRevision = id(101);
const release = { catalogueId, kind: 'publication', revisionId: id(103), sourceRevisionId: id(72) };
const licence = 'LicenseRef-rezics-terms';
const missing = { status: 404, code: 'not_found' };
let visit: { withdrawn: boolean } | undefined;

export function prepareSharedOriginal(withdrawn: boolean) {
  return () => {
    const current = { withdrawn };
    visit = current;
    return () => {
      if (visit === current) visit = undefined;
    };
  };
}

async function publicOpening() {
  const body = fromPlainText(opening, 'blocks', () => openingRevision);
  const bytes = new TextEncoder().encode(serializeDocument(body));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return {
    status: 200,
    catalogueId,
    documentId: catalogueId,
    revisionId: openingRevision,
    sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(''),
    title,
    body,
    licence,
    subjectIds: [],
  };
}

const read: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  if (!visit) return;
  if (visit.withdrawn || request.headers.has('authorization')) return missing;
  const path = match?.[1];
  if (path === 'opening') return publicOpening();
  const query = new URL(request.url).searchParams;
  const frozen = query.get('revisionId');
  if (query.get('kind') !== 'publication' || (frozen && frozen !== release.revisionId)) return missing;
  if (!path)
    return {
      status: 200,
      ...release,
      ...(query.get('includeTitle') === '1' && { title, headers: { 'rezics-manuscript-opening': openingRevision } }),
      ...(!frozen && query.get('includeEstimates') === '1' && { estimates: { chapterCount: 1 } }),
    };
  const revisionId = id(102);
  const document = await createIllustrativeBookDocument(fromPlainText(text, 'blocks'), revisionId);
  const target = { catalogueId, documentId: id(73), revisionId, sha256: document.sha256 };
  const occurrence = {
    kind: 'chapter',
    availability: 'available',
    occurrenceId: id(74),
    parentId: null,
    position: 0,
    title: chapter,
    target,
  };
  if (path === 'children' || path === 'outline')
    return { status: 200, ...release, items: [occurrence], nextCursor: null };
  if (
    query.has('targetPostId') ||
    (query.has('targetDocumentId') && query.get('targetDocumentId') !== target.documentId) ||
    (query.has('targetRevisionId') && query.get('targetRevisionId') !== revisionId) ||
    (query.has('targetSha256') && query.get('targetSha256') !== target.sha256)
  )
    return missing;
  const operation = match?.[2];
  if (operation === 'navigation') return { status: 200, ...release, items: [], nextCursor: null };
  if (operation === 'languages')
    return { status: 200, ...release, occurrenceId: occurrence.occurrenceId, items: [], nextCursor: null };
  if (operation === 'metadata') return { status: 200, ...release, occurrence };
  return {
    status: 200,
    ...release,
    occurrence,
    document: { ...document, authorId: id(1), licence },
    ...(operation === 'body' && { selectedLanguage: null }),
  };
};

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: new RegExp(
      `^/v1/hostedCatalogues/${catalogueId}(?:/(opening|children|outline|occurrences/${id(74)}(?:/(metadata|body|languages|navigation))?))?$`,
    ),
    story: read,
  },
];
