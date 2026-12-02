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
  note: 'The second reading belongs to this occurrence.',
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

let active: PointRead[] | undefined;

export function exactCollectionShareFixture() {
  const reads: PointRead[] = [];
  return {
    reads,
    prepare() {
      reads.length = 0;
      active = reads;
      return () => {
        if (active === reads) active = undefined;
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

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/collections/${id}`,
    story: () => {
      if (active) return { status: 200, collection: publicCollection };
    },
  },
  {
    method: 'GET',
    path: `/v1/collections/${id}/members`,
    story: () => {
      if (active) return { status: 200, members: publicMembers, next: null };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/collections/(${id}|${exactCollectionShare.restricted.id})/members/([^/]+)$`),
    story: ({ request, match }) => {
      const collectionId = match?.[1];
      const memberId = match?.[2];
      if (!active || !collectionId || !memberId) return;
      const member =
        collectionId === id ? publicMembers.find(({ id: occurrenceId }) => occurrenceId === memberId) : undefined;
      active.push({
        collectionId,
        memberId,
        credentials: request.credentials,
        hasAuthorization: request.headers.has('authorization'),
        status: member ? 200 : 404,
      });
      if (!member) return { status: 404, code: 'not_found', headers };
      return { status: 200, collection, member, headers };
    },
  },
];
