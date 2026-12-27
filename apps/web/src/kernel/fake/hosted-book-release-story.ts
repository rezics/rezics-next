import { documentVersion, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { createIllustrativeBookBody, createIllustrativeBookDocument } from '../../books/reader/illustrative-source';
import type { BookChapterAddress } from '../../books/reader/source';
import type { FakeRoute } from '../fake-modules';
import { catalogueStressId, harborBook } from '../fixtures/book-catalogue-stress';

const catalogueId = catalogueStressId(970_100);
const occurrenceId = catalogueStressId(970_101);
const threadId = catalogueStressId(970_102);
const postId = catalogueStressId(970_103);
const afterwordBase = 970_130;
const excerptBase = 970_150;
export const afterwordCatalogue = catalogueStressId(afterwordBase);
const openingRevision = catalogueStressId(970_136);
const afterwordTitle = 'The Lantern Ships · Archive notes';
let opening: { subjectIds: string[]; withdrawn: boolean } | undefined;

export function prepareAfterwordOpening(subjectIds: string[]) {
  const selection = { subjectIds, withdrawn: false };
  opening = selection;
  return {
    withdraw() {
      selection.withdrawn = true;
    },
    close() {
      if (opening === selection) opening = undefined;
    },
  };
}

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

function snapshot(revision: string, text: string): DocumentSnapshot {
  return {
    version: documentVersion,
    profile: 'text',
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { id: revision }, content: [{ type: 'text', text }] }],
    },
  };
}

/** Each manuscript has its own release and document, independent of the reprinted Post. */
async function manuscript(base: number, title: string, text: string, selectedLanguage: string) {
  const catalogueId = catalogueStressId(base);
  const revisionId = catalogueStressId(base + 2);
  const exactDocument = await createIllustrativeBookDocument(snapshot(revisionId, text), revisionId);
  const identity = {
    kind: 'publication',
    catalogueId,
    revisionId: catalogueStressId(base + 3),
    sourceRevisionId: catalogueStressId(base + 4),
  } as const;
  const occurrence = {
    occurrenceId: catalogueStressId(base + 1),
    parentId: null,
    position: 0,
    kind: 'chapter',
    availability: 'available',
    title,
    target: {
      catalogueId,
      documentId: catalogueStressId(base + 5),
      revisionId,
      sha256: exactDocument.sha256,
    },
    selectedLanguage,
  } as const;
  return { identity, occurrence, text, exactDocument };
}

export function afterwordManuscript() {
  return manuscript(
    afterwordBase,
    'Notes from the harbour archive',
    'Only the expanded edition includes these notes from the harbour archive.',
    'en',
  );
}

let excerpt: ReturnType<typeof manuscript> | undefined;
export function openingExcerpt() {
  return (excerpt ??= manuscript(
    excerptBase,
    'Les lanternes du port · Extrait liminaire',
    'Les lanternes ne brûlent qu’à marée haute.',
    'fr',
  ));
}

async function makeChapter({ release, structure, revision, text }: (typeof editions)[ReleaseStoryEdition]) {
  const { exact, exactDocument } = await createIllustrativeBookBody(snapshot(revision, text), postId, revision);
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

function publication(
  catalogue: string,
  chapter: string,
  source?: { title: string; read: typeof afterwordManuscript },
): FakeRoute {
  const archive = catalogue === afterwordCatalogue;
  return {
    method: 'GET',
    path: new RegExp(
      `^/v1/hostedCatalogues/${catalogue}(/children|/outline|/occurrences/${chapter}(?:/(metadata|body|languages|navigation))?)?$`,
    ),
    story: async ({ match, request }) => {
      if (archive && opening?.withdrawn) return { status: 404, code: 'not_found' };
      const query = new URL(request.url).searchParams;
      if (query.get('kind') !== 'publication' || query.has(source ? 'targetPostId' : 'targetDocumentId'))
        return { status: 404, code: 'not_found' };
      const release = query.get('revisionId');
      const edition = release === editions.earlier.release ? 'earlier' : 'current';
      const { identity, occurrence, exactDocument } = await (source ? source.read() : releaseStoryChapter(edition));
      if (release !== null && release !== identity.revisionId) return { status: 404, code: 'not_found' };
      const path = match?.[1];
      if (!path)
        return {
          status: 200,
          ...identity,
          title: source?.title ?? harborBook.label,
          ...(archive &&
            opening &&
            query.get('includeTitle') === '1' && {
              headers: { 'rezics-manuscript-opening': openingRevision },
            }),
          ...(archive && !release && query.get('includeEstimates') === '1'
            ? { estimates: { chapterCount: 1, characterCount: 62, wordCount: 11 } }
            : {}),
        };
      if (withdrawal && edition === 'earlier') return { status: 403, code: 'denied' };
      if (path === '/children' || path === '/outline') {
        return { status: 200, ...identity, items: [occurrence], nextCursor: null };
      }
      const operation = match?.[2];
      if (operation === 'navigation') return { status: 200, ...identity, items: [], nextCursor: null };

      const { target, selectedLanguage } = occurrence;
      if (
        ('postId' in target && query.has('targetPostId') && query.get('targetPostId') !== target.postId) ||
        ('documentId' in target &&
          query.has('targetDocumentId') &&
          query.get('targetDocumentId') !== target.documentId) ||
        (query.has('targetRevisionId') && query.get('targetRevisionId') !== target.revisionId) ||
        (query.has('targetSha256') && query.get('targetSha256') !== target.sha256) ||
        (query.has('language') && query.get('language') !== selectedLanguage)
      )
        return { status: 404, code: 'not_found' };

      if (operation === 'metadata') return { status: 200, ...identity, occurrence };
      if (operation === 'languages')
        return {
          status: 200,
          ...identity,
          occurrenceId: chapter,
          items: [{ language: selectedLanguage, title: occurrence.title, target: occurrence.target, isDefault: true }],
          nextCursor: null,
        };
      return { status: 200, ...identity, occurrence, document: exactDocument, selectedLanguage };
    },
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/hostedCatalogues/${afterwordCatalogue}/opening`,
    story: async () => {
      if (!opening) return;
      if (opening.withdrawn) return { status: 404, code: 'not_found' };
      const { subjectIds } = opening;
      const body = snapshot(
        openingRevision,
        'The harbour archive supplied this short afterword for the expanded edition. The first printing appeared without it.',
      );
      const bytes = new TextEncoder().encode(serializeDocument(body));
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      return {
        status: 200,
        catalogueId: afterwordCatalogue,
        documentId: afterwordCatalogue,
        revisionId: openingRevision,
        sha256: Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join(''),
        title: afterwordTitle,
        body,
        licence: 'CC-BY-4.0',
        subjectIds,
      };
    },
  },
  publication(catalogueId, occurrenceId),
  publication(afterwordCatalogue, catalogueStressId(afterwordBase + 1), {
    title: afterwordTitle,
    read: afterwordManuscript,
  }),
  publication(catalogueStressId(excerptBase), catalogueStressId(excerptBase + 1), {
    title: 'The Lantern Ships · Expanded edition',
    read: openingExcerpt,
  }),
];
