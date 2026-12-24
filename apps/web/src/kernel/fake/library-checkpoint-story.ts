import { nativeBodyTarget } from '@rezics/reader/languages';
import { sameReadingTarget, type CheckpointAddress } from '../../books/reader/checkpoint-api';
import type { HostedCheckpointPage } from '../../library/hosted-checkpoint-source';
import type { FakeRoute } from '../fake-modules';
import { releaseStoryChapter, type ReleaseStoryEdition } from './hosted-book-release-story';
import { savedStoryChapter } from './book-catalogue-stress';
import { storyAccountId } from './identities';
import detail from '../recorded/library-progress-session.json';
import accounts from '../recorded/accounts.json';

export const chapterReaderId = accounts.accounts[0]!.id;
type Saved = HostedCheckpointPage['items'][number];
type Visit = {
  unavailable: boolean;
  subjectId: string;
  revision: number;
  checkpoint: Promise<Saved | null>;
};
let saved: Visit | undefined;

function begin(visit: Visit) {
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
export function prepareLibraryChapter(unavailable = false) {
  const subjectId = detail.progressSession.subjectId;
  const checkpoint = frenchChapter('earlier').then(({ publication, metadata }) => {
    return {
      subjectId,
      revision: '1',
      activityAt: '2026-11-12T10:30:00Z',
      address: {
        catalogueId: publication.catalogueId,
        publicationRevisionId: publication.revisionId,
        occurrenceId: metadata.occurrenceId,
        bodyLanguage: metadata.bodyLanguage,
        ...nativeBodyTarget(metadata.target),
        documentPosition: null,
      },
      metadata,
    };
  });
  return begin({ unavailable, subjectId, revision: 1, checkpoint });
}

export function prepareFirstChapterSave(subjectId: string) {
  return begin({ unavailable: false, subjectId, revision: 0, checkpoint: Promise.resolve(null) });
}

export function recoverLibraryChapters() {
  if (saved) saved.unavailable = false;
}

function current(request: Request) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token' && storyAccountId() === chapterReaderId
    ? saved
    : undefined;
}

async function resolveChapter(subjectId: string, address: CheckpointAddress, request: Request) {
  if (subjectId !== detail.progressSession.subjectId)
    return savedStoryChapter(subjectId, address.occurrenceId, request);
  const earlier = await frenchChapter('earlier');
  return address.publicationRevisionId === earlier.publication.revisionId ? earlier : frenchChapter('current');
}

const write: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const visit = current(request);
  if (!visit) return;
  const { subjectId, expectedRevision, ...address } = (await request.json()) as CheckpointAddress & {
    subjectId: string;
    expectedRevision: string | null;
  };
  if (subjectId !== visit.subjectId) return;
  const observed = visit.checkpoint;
  const prior = await observed;
  const clear = request.method === 'POST';
  const source = clear ? null : await resolveChapter(subjectId, address, request);
  if (current(request) !== visit || expectedRevision !== (prior?.revision ?? null) || observed !== visit.checkpoint)
    return { status: 409, code: 'conflict' };
  if (clear) {
    visit.revision++;
    visit.checkpoint = Promise.resolve(null);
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
  visit.checkpoint = Promise.resolve({ subjectId, revision, address, activityAt: new Date().toISOString(), metadata });
  return { status: 200, __responseBody: { subjectId, revision, address } };
};

export const routes: FakeRoute[] = [
  { method: 'PUT', path: '/v1/libraryHostedReading', story: write },
  { method: 'POST', path: '/v1/libraryHostedReading:clear', story: write },
  {
    method: 'GET',
    path: '/v1/libraryHostedReading/metadata',
    story: async ({ request }) => {
      const visit = current(request);
      if (!visit || new URL(request.url).searchParams.get('subjectId') !== visit.subjectId) return;
      const checkpoint = await visit.checkpoint;
      if (!checkpoint) return { status: 200, state: 'none', subjectId: visit.subjectId };
      const { activityAt: _, ...item } = checkpoint;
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
      const item = await visit?.checkpoint;
      return { status: 200, items: item ? [item] : [], nextCursor: null };
    },
  },
];
