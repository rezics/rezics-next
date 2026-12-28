import { readingNote } from '@rezics/operations/resource';
import type { ReadingScheduleEntry } from '../../community/reading-schedule';
import type { ThreadPoll } from '../../threads/community-poll-request';
import type { FakeRoute } from '../fake-modules';
import { exactCollectionShare, exactCollectionShareFixture } from './collection-exact-share';
import { storyAccountId } from './identities';

const id = (suffix: number) => `01a1a800-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
export const readingClubPollId = id(50);
const prince = { id: id(113), label: 'The Little Prince · bilingual edition' };
const odyssey = { id: id(115), label: 'The Odyssey · annotated edition' };
type Club = { schedule: ReadingScheduleEntry[]; viewer: string; poll: ThreadPoll };
let active: Club | undefined;

export function readingClub() {
  return active?.viewer === storyAccountId() ? active : undefined;
}

export function prepareReadingClub() {
  const { collection, original, duplicate } = exactCollectionShare;
  const release = exactCollectionShareFixture({
    readings: [
      readingNote({
        day: '2027-01-05',
        chapter: 'Chapter 20',
        prompt: 'What changes in the rose garden?',
        challenge: { minimum: 2, members: [original.id, duplicate.id] },
      }),
      readingNote({
        day: '2027-01-12',
        chapter: 'Chapter 21',
        prompt: 'Why does the fox want to meet at the same hour?',
      }),
    ],
  }).prepare();
  const state: Club = {
    viewer: storyAccountId(),
    schedule: [
      {
        id: id(112),
        date: '2027-01-05',
        reading: 'Meet in the rose garden at the end of chapter 20.',
        edition: prince,
        guide: { collectionId: collection.id, memberId: original.id },
        discussionThreadId: id(12),
      },
      {
        id: id(114),
        date: '2027-01-12',
        reading: 'Compare the two translations of the fox’s farewell.',
        edition: prince,
        guide: { collectionId: collection.id, memberId: duplicate.id },
        pollThreadId: readingClubPollId,
      },
      { id: id(116), date: '2027-01-19', reading: 'Read the invocation and the opening scene.', edition: odyssey },
    ],
    poll: {
      question: 'Which book should we read next?',
      state: 'open',
      closesAt: null,
      options: [prince, odyssey].map(({ id: subjectId, label }, index) => ({
        id: id(120 + index),
        count: index ? 7 : 5,
        target: { kind: 'subject', subjectId, title: label, cover: null },
      })),
      own: { revision: 0, optionId: null, hasSelection: false },
      actions: { vote: true, close: false },
    },
  };
  active = state;
  return () => {
    if (active === state) active = undefined;
    release();
  };
}

const path = `/v1/threads/${readingClubPollId}/poll`;
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path,
    story: ({ request }) => {
      const club = readingClub();
      if (club && request.headers.has('authorization')) return { status: 200, poll: club.poll };
    },
  },
  {
    method: 'PUT',
    path: path + '/ballot',
    story: async ({ request }) => {
      const poll = readingClub()?.poll;
      if (!poll?.own || !request.headers.has('authorization')) return;
      const { optionId, expectedRevision } = (await request.json()) as {
        optionId: string | null;
        expectedRevision: number;
      };
      if (poll.own.revision !== expectedRevision) return { status: 412 };
      if (optionId !== null && !poll.options.some((option) => option.id === optionId)) return { status: 404 };
      for (const choice of poll.options)
        choice.count += Number(choice.id === optionId) - Number(choice.id === poll.own.optionId);
      poll.own = { optionId, hasSelection: !!optionId, revision: expectedRevision + 1 };
      return { status: 204 };
    },
  },
];
