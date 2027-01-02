import { nativeBodyTarget } from '@rezics/reader/languages';
import { sameReadingTarget, type CheckpointAddress } from '../../books/reader/checkpoint-api';
import type { HostedCheckpointPage } from '../../library/continue/hosted-checkpoint-source';
import type { FakeRoute } from '../fake-modules';
import {
  releaseStoryChapter,
  type ReleaseStoryEdition,
  prepareChapterComparison,
  savedAnchor,
  type ChapterChangeStory,
} from './hosted-book-release-story';
import {
  prepareAtlasEditions,
  prepareNumberedChapters,
  prepareSerialChapters,
  type SerialVisit,
  readStressCheckpoint,
  savedStoryChapter,
  stressCheckpointChapter,
} from './book-catalogue-stress';
import { storyAccountId } from './identities';
import {
  catalogueStressId,
  catalogueStressVolumeSubject,
  harborBook,
  mangaCatalogueStress,
  novelCatalogueStress,
} from '../fixtures/book-catalogue-stress';
import {
  editionChapter,
  originalWithdrawn,
  prepareReaderEditions,
  type ReaderEditionCase,
} from './book-alternate-editions';
import { atlasEditions, bookShort, bookSummary } from '../fixtures/book-showcase';
import { classicBook, classicSummary } from '../fixtures/classic-books';
import accounts from '../recorded/accounts.json';

export const chapterReaderId = accounts.accounts[0]!.id;
type Saved = HostedCheckpointPage['items'][number];
type FirstCheckpoint = 'updated' | 'slow';
type Visit = {
  firstCheckpoint?: FirstCheckpoint;
  unavailable: boolean;
  revision: number;
  chapters: Map<string, Promise<Saved | null>>;
  labelsUnavailable?: boolean;
  reviewing?: boolean;
};
let saved: (Visit & { clearedRevisions: Map<string, string> }) | undefined;

function begin(initial: Visit) {
  const visit = { ...initial, clearedRevisions: new Map<string, string>() };
  saved = visit;
  return () => {
    if (saved === visit) saved = undefined;
  };
}

async function frenchChapter(edition: ReleaseStoryEdition) {
  const { identity: publication, occurrence } = await releaseStoryChapter(edition);
  const { selectedLanguage, ...chapter } = occurrence;
  return { publication, metadata: { ...chapter, bodyLanguage: selectedLanguage } };
}

/** Use the reader's earlier French release even though a newer release is available. */
function earlierCheckpoint(canonical = false, blockId?: string): Promise<Saved> {
  return frenchChapter('earlier').then(({ publication, metadata }) => {
    return {
      subjectId: harborBook.id,
      revision: '1',
      activityAt: '2026-11-12T10:30:00Z',
      address: {
        catalogueId: publication.catalogueId,
        publicationRevisionId: publication.revisionId,
        occurrenceId: metadata.occurrenceId,
        ...(canonical ? {} : { bodyLanguage: metadata.bodyLanguage }),
        ...nativeBodyTarget(metadata.target),
        documentPosition: blockId ? { blockId, offset: 0 } : null,
      },
      metadata,
    };
  });
}

export function prepareChangedChapter(mode: ChapterChangeStory) {
  const close = prepareChapterComparison(mode);
  const dispose = begin({
    reviewing: true,
    unavailable: false,
    revision: 1,
    chapters: new Map([[harborBook.id, earlierCheckpoint(false, savedAnchor)]]),
  });
  return () => {
    dispose();
    close();
  };
}

export function prepareLibraryChapter(unavailable = false) {
  return begin({ unavailable, revision: 1, chapters: new Map([[harborBook.id, earlierCheckpoint()]]) });
}

export function prepareFirstChapterSave(...subjects: string[]) {
  return begin({
    unavailable: false,
    revision: 0,
    chapters: new Map(subjects.map((id) => [id, Promise.resolve(null)])),
  });
}

const chamber = classicBook('dream-of-the-red-chamber');
const volume = (n: number) => catalogueStressVolumeSubject(novelCatalogueStress, n);
const withheld = volume(3).id;
const missing = volume(4).id;

async function numberedCheckpoint(
  subjectId: string,
  index: number,
  chapter = 2,
  block?: number,
  request = new Request('https://story.test'),
): Promise<Saved> {
  const publicationChapter =
    subjectId === bookShort.id ? await editionChapter() : await savedStoryChapter(subjectId, chapter, request);
  if (!publicationChapter) throw new Error('Missing hosted chapter fixture');
  const { publication, metadata } = publicationChapter;
  return {
    subjectId,
    revision: '1',
    activityAt: new Date(Date.UTC(2026, 10, 15 - index, 10, 35)).toISOString(),
    address: {
      catalogueId: publication.catalogueId,
      publicationRevisionId: publication.revisionId,
      occurrenceId: metadata.occurrenceId,
      ...nativeBodyTarget(metadata.target),
      ...(metadata.bodyLanguage && { bodyLanguage: metadata.bodyLanguage }),
      documentPosition: block ? { blockId: metadata.target.revisionId + '-' + block, offset: 0 } : null,
    },
    metadata:
      subjectId === withheld
        ? { availability: 'unavailable', kind: 'unknown', occurrenceId: metadata.occurrenceId }
        : metadata,
  };
}

/** Start with the same saved chapter as the classic opening, then read back this visit's changes. */
export function prepareClassicCheckpoint(locale: string) {
  const request = new Request('https://story.test', { headers: { 'accept-language': locale } });
  const initial = numberedCheckpoint(chamber.id, 0, stressCheckpointChapter, undefined, request);
  return begin({ unavailable: false, revision: 1, chapters: new Map([[chamber.id, initial]]) });
}

/** The same chapter title opens the bunko edition and closes the serial. */
export function prepareEditionChapters(serialSaved = true) {
  const release = prepareAtlasEditions();
  const [serial, bunko] = atlasEditions;
  const dispose = begin({
    unavailable: false,
    revision: 1,
    chapters: new Map([
      [bunko.id, numberedCheckpoint(bunko.id, 0, 1, 3)],
      [serial.id, serialSaved ? numberedCheckpoint(serial.id, 1) : Promise.resolve(null)],
    ]),
  });
  return () => {
    dispose();
    release();
  };
}

export function prepareEditionTrial(mode: ReaderEditionCase) {
  const release = prepareReaderEditions(mode);
  const dispose = begin({
    unavailable: false,
    revision: 1,
    chapters: new Map([[bookShort.id, numberedCheckpoint(bookShort.id, 0)]]),
  });
  return () => {
    dispose();
    release();
  };
}

export function prepareReadingShelf(
  labelsUnavailable = false,
  size: 'short' | 'paged' = 'paged',
  firstCheckpoint?: FirstCheckpoint,
) {
  const release = prepareNumberedChapters();
  const ids =
    size === 'short'
      ? [volume(1).id, chamber.id, harborBook.id]
      : [
          mangaCatalogueStress.id,
          volume(1).id,
          chamber.id,
          harborBook.id,
          withheld,
          missing,
          ...Array.from({ length: 17 }, (_, i) => volume(i + 5).id),
        ];
  const chapters = new Map(
    ids.map((id, index) => [
      id,
      id === harborBook.id
        ? earlierCheckpoint(size === 'short')
        : numberedCheckpoint(id, index, 2, id === volume(1).id && firstCheckpoint !== 'updated' ? 7 : undefined),
    ]),
  );
  const dispose = begin({
    unavailable: false,
    revision: 1,
    chapters,
    labelsUnavailable,
    ...(firstCheckpoint && { firstCheckpoint }),
  });
  return () => {
    dispose();
    release();
  };
}

export function prepareSerialShelf(mode: SerialVisit) {
  const release = prepareSerialChapters(mode);
  const subject = volume(1).id;
  const close = begin({
    unavailable: false,
    revision: 1,
    chapters: new Map([
      [subject, numberedCheckpoint(subject, 0, 4, 3)],
      [harborBook.id, earlierCheckpoint()],
      [withheld, numberedCheckpoint(withheld, 4)],
      ...(mode === 'backlog' || mode === 'prequel' || mode === 'expired'
        ? Array.from({ length: 19 }, (_, index) => {
            const id = volume(5 + index).id;
            return [id, numberedCheckpoint(id, index + 5, 9)] as const;
          })
        : []),
    ]),
  });
  return () => {
    close();
    release();
  };
}

export function recoverLibraryChapters() {
  if (saved) saved.unavailable = false;
}

function current(request: Request) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token' && storyAccountId() === chapterReaderId
    ? saved
    : undefined;
}

function currentCheckpoint(item: Saved): Saved {
  if (item.subjectId !== bookShort.id || !originalWithdrawn(item.address.catalogueId)) return item;
  return {
    ...item,
    metadata: { availability: 'unavailable', kind: 'unknown', occurrenceId: item.address.occurrenceId },
  };
}

async function resolveChapter(subjectId: string, address: CheckpointAddress, request: Request) {
  if (subjectId === bookShort.id) return editionChapter(address.occurrenceId);
  if (subjectId !== harborBook.id)
    return savedStoryChapter(subjectId, address.occurrenceId, request, address.publicationRevisionId);
  const earlier = await frenchChapter('earlier');
  return address.publicationRevisionId === earlier.publication.revisionId ? earlier : frenchChapter('current');
}

const write: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const visit = current(request);
  if (!visit) return;
  const { subjectId, expectedRevision, ...address } = (await request.json()) as CheckpointAddress & {
    subjectId: string;
    expectedRevision: string;
  };
  const observed = visit.chapters.get(subjectId);
  if (!observed) return;
  const prior = await observed;
  const clear = request.method === 'POST';
  const source = clear ? null : await resolveChapter(subjectId, address, request);
  if (
    current(request) !== visit ||
    (clear && !prior) ||
    expectedRevision !== (prior?.revision ?? visit.clearedRevisions.get(subjectId) ?? '0') ||
    observed !== visit.chapters.get(subjectId)
  )
    return { status: 409, code: 'conflict' };
  if (clear) {
    visit.clearedRevisions.set(subjectId, String(++visit.revision));
    visit.chapters.set(subjectId, Promise.resolve(null));
    return { status: 200, subjectId, cleared: true };
  }
  if (
    !source ||
    source.publication.catalogueId !== address.catalogueId ||
    source.publication.revisionId !== address.publicationRevisionId ||
    source.metadata.occurrenceId !== address.occurrenceId ||
    (address.bodyLanguage !== undefined && address.bodyLanguage !== source.metadata.bodyLanguage) ||
    !sameReadingTarget(nativeBodyTarget(source.metadata.target), address)
  )
    return { status: 404, code: 'not_found' };
  const { metadata } = source;
  const revision = String(++visit.revision);
  visit.clearedRevisions.delete(subjectId);
  visit.chapters.set(
    subjectId,
    Promise.resolve({ subjectId, revision, address, activityAt: new Date().toISOString(), metadata }),
  );
  return { status: 200, __responseBody: { subjectId, revision, address } };
};

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/libraryPassageBookmarks',
    story: async ({ request }) => {
      const visit = current(request);
      if (!visit?.reviewing) return;
      const saved = await visit.chapters.get(harborBook.id);
      const query = new URL(request.url).searchParams;
      if (!saved || query.get('catalogueId') !== saved.address.catalogueId) return;
      const rows =
        query.get('publicationRevisionId') === saved.address.publicationRevisionId
          ? [
              {
                id: catalogueStressId(970_195),
                name: 'Before the lights',
                address: { ...saved.address, documentPosition: { blockId: 'lamp', offset: 0 } },
              },
            ]
          : [];
      return { status: 200, state: 'ready', rows };
    },
  },
  {
    method: 'GET',
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      const visit = current(request);
      const ids = new URL(request.url).searchParams.get('ids')?.split(',');
      if (!visit || !ids?.length || !ids.every((id) => visit.chapters.has(id))) return;
      if (visit.labelsUnavailable) return { status: 503, code: 'unavailable' };
      const language = request.headers.get('accept-language')?.split(',')[0] ?? 'en';
      const previews = ids
        .filter((id) => id !== missing && id !== withheld)
        .map((original) => ({
          original,
          summary: original === chamber.id ? classicSummary(original, language) : bookSummary(original, language),
          typeLabel: '',
          artwork: [],
        }));
      return { status: 200, previews: previews.reverse() };
    },
  },
  { method: 'PUT', path: '/v1/libraryHostedReading', story: write },
  { method: 'POST', path: '/v1/libraryHostedReading:clear', story: write },
  {
    method: 'GET',
    path: '/v1/libraryHostedReading/metadata',
    story: async ({ request }) => {
      const visit = current(request);
      const subjectId = new URL(request.url).searchParams.get('subjectId');
      if (!visit || !subjectId || !visit.chapters.has(subjectId)) return readStressCheckpoint(request);
      if (subjectId === volume(1).id && visit.firstCheckpoint) {
        const mode = visit.firstCheckpoint;
        delete visit.firstCheckpoint;
        if (mode === 'slow') await new Promise((resolve) => setTimeout(resolve, 4500));
        else {
          // A second device saves a passage after the first device has loaded the chapter-only row.
          const revision = String(++visit.revision);
          visit.chapters.set(
            subjectId,
            numberedCheckpoint(subjectId, 0, 2, 7).then((item) => ({ ...item, revision })),
          );
        }
      }
      const checkpoint = await visit.chapters.get(subjectId);
      if (!checkpoint)
        return { status: 200, state: 'none', subjectId, revision: visit.clearedRevisions.get(subjectId) ?? '0' };
      const { activityAt: _, ...item } = currentCheckpoint(checkpoint);
      return { status: 200, __responseBody: { state: 'saved', ...item } };
    },
  },
  {
    method: 'GET',
    path: '/v1/libraryHostedReading/checkpoints',
    story: async ({ request }) => {
      if (request.headers.get('authorization') !== 'Bearer recorded-story-token') return;
      const visit = current(request);
      if (visit?.unavailable) return { status: 503, code: 'unavailable' };
      if (!visit) return { status: 200, items: [], nextCursor: null };
      const query = new URL(request.url).searchParams;
      const cursor = query.get('cursor');
      const limit = Number(query.get('limit') ?? 20);
      const start = cursor ? Number(cursor.slice('saved-after-'.length)) : 0;
      if (
        cursor &&
        (cursor !== 'saved-after-' + start || !Number.isSafeInteger(start) || start < limit || start % limit !== 0)
      )
        return { status: 409, code: 'stale' };
      const rows = (await Promise.all(visit.chapters.values()))
        .filter((item): item is Saved => item !== null)
        // The fixture increments a single revision across all writes, like the native activity sequence.
        .sort((a, b) => Number(b.revision) - Number(a.revision) || b.activityAt.localeCompare(a.activityAt));
      return {
        status: 200,
        items: rows.slice(start, start + limit).map(currentCheckpoint),
        nextCursor: rows.length > start + limit ? `saved-after-${start + limit}` : null,
      };
    },
  },
];
