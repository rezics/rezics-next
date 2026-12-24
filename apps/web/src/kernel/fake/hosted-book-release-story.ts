import { documentVersion } from '@rezics/document';
import { createIllustrativeBookBody } from '../../books/reader/illustrative-source';
import type { BookChapterAddress } from '../../books/reader/source';
import type { FakeRoute } from '../fake-modules';
import { catalogueStressId, harborBook } from '../fixtures/book-catalogue-stress';

const catalogueId = catalogueStressId(970_100);
const occurrenceId = catalogueStressId(970_101);
const threadId = catalogueStressId(970_102);
const postId = catalogueStressId(970_103);
const publicationTitle = harborBook.label;
export const releaseStoryChapterTitle = 'Les lanternes du port';

const editions = {
  earlier: {
    release: catalogueStressId(970_110),
    structure: catalogueStressId(970_111),
    revision: catalogueStressId(970_112),
    text: 'Dans la première édition, les lanternes du port brûlaient toute la nuit.',
  },
  current: {
    release: catalogueStressId(970_120),
    structure: catalogueStressId(970_121),
    revision: catalogueStressId(970_122),
    text: 'Dans la nouvelle édition, les lanternes ne brûlent qu’à marée haute.',
  },
};

export type ReleaseStoryEdition = keyof typeof editions;

async function makeChapter({ release, structure, revision, text }: (typeof editions)[ReleaseStoryEdition]) {
  const { exact, exactDocument } = await createIllustrativeBookBody(
    {
      version: documentVersion,
      profile: 'text',
      doc: {
        type: 'doc',
        content: [{ type: 'paragraph', attrs: { id: revision }, content: [{ type: 'text', text }] }],
      },
    },
    postId,
    revision,
  );
  const address: BookChapterAddress = {
    kind: 'chapter',
    publication: { id: catalogueId, structureRevisionId: structure, releaseRevisionId: release },
    selection: { occurrenceId, bodyLanguage: 'fr', body: exact },
  };
  const identity = { kind: 'publication', catalogueId, revisionId: release, sourceRevisionId: structure } as const;
  const occurrence = {
    occurrenceId,
    parentId: null,
    position: 0,
    kind: 'chapter',
    availability: 'available',
    title: releaseStoryChapterTitle,
    target: { threadId, ...exact },
    selectedLanguage: 'fr',
  } as const;
  return { address, identity, occurrence, text, exactDocument };
}

let chapters: Record<ReleaseStoryEdition, ReturnType<typeof makeChapter>> | undefined;
export function releaseStoryChapter(edition: ReleaseStoryEdition) {
  chapters ??= { earlier: makeChapter(editions.earlier), current: makeChapter(editions.current) };
  return chapters[edition];
}

let withdrawal: object | undefined;
export function prepareWithdrawnRelease() {
  const fixture = {};
  withdrawal = fixture;
  return () => {
    if (withdrawal === fixture) withdrawal = undefined;
  };
}

const read: NonNullable<FakeRoute['story']> = async ({ match, request }) => {
  const query = new URL(request.url).searchParams;
  if (query.get('kind') !== 'publication' || query.has('targetDocumentId')) return { status: 404, code: 'not_found' };
  const release = query.get('revisionId');
  const edition = release === editions.earlier.release ? 'earlier' : 'current';
  if (release !== null && release !== editions[edition].release) return { status: 404, code: 'not_found' };
  const { identity, occurrence, exactDocument } = await releaseStoryChapter(edition);
  const path = match?.[1];
  if (!path) return { status: 200, ...identity, title: publicationTitle };
  if (withdrawal && edition === 'earlier') return { status: 403, code: 'denied' };
  if (path === '/children' || path === '/outline') {
    return { status: 200, ...identity, items: [occurrence], nextCursor: null };
  }
  const operation = match?.[2];
  if (operation === 'navigation') return { status: 200, ...identity, items: [], nextCursor: null };

  const { postId, revisionId, sha256 } = occurrence.target;
  if (
    (query.has('targetPostId') && query.get('targetPostId') !== postId) ||
    (query.has('targetRevisionId') && query.get('targetRevisionId') !== revisionId) ||
    (query.has('targetSha256') && query.get('targetSha256') !== sha256) ||
    (query.has('language') && query.get('language') !== 'fr')
  )
    return { status: 404, code: 'not_found' };

  if (operation === 'metadata') return { status: 200, ...identity, occurrence };
  if (operation === 'languages')
    return {
      status: 200,
      ...identity,
      occurrenceId,
      items: [{ language: 'fr', title: occurrence.title, target: occurrence.target, isDefault: true }],
      nextCursor: null,
    };
  return { status: 200, ...identity, occurrence, document: exactDocument, selectedLanguage: 'fr' };
};

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: new RegExp(
      `^/v1/hostedCatalogues/${catalogueId}(/children|/outline|/occurrences/${occurrenceId}(?:/(metadata|body|languages|navigation))?)?$`,
    ),
    story: read,
  },
];
