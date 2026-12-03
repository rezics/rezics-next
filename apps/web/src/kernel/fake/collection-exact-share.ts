import type { FakeRoute } from '../fake-modules';
import collectionRecording from '../recorded/library-collection.json';
import subjectRecording from '../recorded/subject.json';
import { collectionStoryMembers, collectionStoryPaths } from './collection-stories';

const { id, title, revision } = collectionRecording.collection;
const collection = { id, title, revision };
const original = collectionStoryMembers.find((member) => member.subjectId === subjectRecording.subject.id)!;
const duplicate = {
  ...original,
  id: '01a17a3b-6e78-73b5-9efd-f4cc070cc9e6',
  note: [
    'The second reading belongs to this occurrence. On a return to this story, listen for the change in the fox’s advice.',
    'After the final scene, go back to the first meeting and compare what the narrator understands each time.',
  ].join('\n\n'),
};

export const exactCollectionShare = {
  collection,
  original,
  duplicate,
  absentId: '01a17a3b-6e78-73b5-9efd-f4cc070cc9e7',
  restricted: { id: collectionStoryPaths.readerPrivate, title: 'A private shelf' },
};

type PointRead = {
  collectionId: string;
  memberId: string;
  credentials: RequestCredentials;
  hasAuthorization: boolean;
  status: number;
};

type Disposition = 'public' | 'withdrawn' | 'private';
type ShareState = { reads: PointRead[]; disposition: Disposition; pendingDenial: Promise<void> | undefined };
let active: ShareState | undefined;

export function exactCollectionShareFixture() {
  const state: ShareState = { reads: [], disposition: 'public', pendingDenial: undefined };
  return {
    reads: state.reads,
    setDisposition(disposition: Exclude<Disposition, 'public'>, pendingDenial: Promise<void>) {
      state.disposition = disposition;
      state.pendingDenial = pendingDenial;
    },
    prepare() {
      state.reads.length = 0;
      state.disposition = 'public';
      state.pendingDenial = undefined;
      active = state;
      return () => {
        if (active === state) active = undefined;
      };
    },
  };
}

const publicMembers = [original, duplicate];
const publicCollection = {
  ...collectionRecording.collection,
  membershipKind: 'curated',
  memberCount: publicMembers.length,
};
const headers = { 'cache-control': 'private, no-store' };
const missing = { status: 404, code: 'not_found', headers };

function admittedMembers({ disposition }: ShareState) {
  if (disposition === 'private') return null;
  return disposition === 'withdrawn' ? [original] : publicMembers;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/collections/${id}`,
    story: () => {
      if (!active) return;
      const members = admittedMembers(active);
      return members ? { status: 200, collection: { ...publicCollection, memberCount: members.length } } : missing;
    },
  },
  {
    method: 'GET',
    path: `/v1/collections/${id}/members`,
    story: () => {
      if (!active) return;
      const members = admittedMembers(active);
      return members ? { status: 200, members, next: null } : missing;
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/collections/(${id}|${exactCollectionShare.restricted.id})/members/([^/]+)$`),
    story: async ({ request, match }) => {
      const collectionId = match?.[1];
      const memberId = match?.[2];
      if (!active || !collectionId || !memberId) return;
      const member =
        collectionId === id
          ? admittedMembers(active)?.find(({ id: occurrenceId }) => occurrenceId === memberId)
          : undefined;
      active.reads.push({
        collectionId,
        memberId,
        credentials: request.credentials,
        hasAuthorization: request.headers.has('authorization'),
        status: member ? 200 : 404,
      });
      if (!member) {
        await active.pendingDenial;
        return missing;
      }
      return { status: 200, collection, member, headers };
    },
  },
];
