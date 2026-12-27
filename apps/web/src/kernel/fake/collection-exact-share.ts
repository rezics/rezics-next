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
    'As a child, I wanted to know where the prince went. This time I kept thinking about the fox waiting for him at four.',
    'After the last page, go back to the field of wheat. What does the fox get to keep when the prince leaves?',
  ].join('\n\n'),
};

const otherCurator = { id: '01a17a3a-20f5-72aa-9f14-f4cc56678190', handle: 'jonas', displayName: 'Jonas Lind' };
const namesake = {
  ...collectionRecording.collection,
  id: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7ba3',
  curatorAccountId: otherCurator.id,
  curator: otherCurator,
  description: 'Books I recommend each winter.',
  membershipKind: 'curated',
  memberCount: 1,
};

export const exactCollectionShare = {
  namesake,
  collection,
  original,
  duplicate,
  laterPageCursor: 'exact-share-later-page',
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
type ShareState = {
  reads: PointRead[];
  contextReads: PointRead[];
  listCursors: (string | null)[];
  paginated: boolean;
  reordered: boolean;
  disposition: Disposition;
  pendingDenial: Promise<void> | undefined;
};
let active: ShareState | undefined;

export function exactCollectionShareFixture({ paginated = false } = {}) {
  const state: ShareState = {
    reads: [],
    contextReads: [],
    listCursors: [],
    paginated,
    reordered: false,
    disposition: 'public',
    pendingDenial: undefined,
  };
  return {
    reads: state.reads,
    contextReads: state.contextReads,
    listCursors: state.listCursors,
    collectionVisible: () => state.disposition !== 'private',
    reorder() {
      state.reordered = true;
    },
    setDisposition(disposition: Exclude<Disposition, 'public'>, pendingDenial: Promise<void>) {
      state.disposition = disposition;
      state.pendingDenial = pendingDenial;
    },
    prepare() {
      state.reads.length = 0;
      state.contextReads.length = 0;
      state.listCursors.length = 0;
      state.reordered = false;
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

function admittedMembers({ disposition, reordered }: ShareState) {
  if (disposition === 'private') return null;
  if (disposition === 'withdrawn') return [original];
  return reordered ? [duplicate, original] : publicMembers;
}

function collectionRevision({ reordered }: ShareState) {
  return reordered ? revision + 1 : revision;
}

function occurrenceRead(request: Request, collectionId: string, memberId: string, status: number): PointRead {
  return {
    collectionId,
    memberId,
    credentials: request.credentials,
    hasAuthorization: request.headers.has('authorization'),
    status,
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/collections/${namesake.id}`,
    story: () => (active ? { status: 200, collection: namesake } : undefined),
  },
  {
    method: 'GET',
    path: `/v1/collections/${namesake.id}/members`,
    story: () => {
      if (!active) return;
      const other = collectionStoryMembers.find((member) => member.subjectId !== original.subjectId)!;
      return { status: 200, members: [other], next: null };
    },
  },
  {
    method: 'GET',
    path: `/v1/collections/${id}`,
    story: () => {
      if (!active) return;
      const members = admittedMembers(active);
      return members
        ? {
            status: 200,
            collection: { ...publicCollection, revision: collectionRevision(active), memberCount: members.length },
          }
        : missing;
    },
  },
  {
    method: 'GET',
    path: `/v1/collections/${id}/members`,
    story: ({ request }) => {
      if (!active) return;
      const cursor = new URL(request.url).searchParams.get('cursor');
      active.listCursors.push(cursor);
      const members = admittedMembers(active);
      if (!members) return missing;
      if (!active.paginated) return { status: 200, members, next: null };
      if (cursor === exactCollectionShare.laterPageCursor)
        return { status: 200, members: members.slice(1), next: null };
      return {
        status: 200,
        members: members.slice(0, 1),
        next: members.length > 1 ? exactCollectionShare.laterPageCursor : null,
      };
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
      active.reads.push(occurrenceRead(request, collectionId, memberId, member ? 200 : 404));
      if (!member) {
        await active.pendingDenial;
        return missing;
      }
      return { status: 200, collection: { ...collection, revision: collectionRevision(active) }, member, headers };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/collections/(${id}|${exactCollectionShare.restricted.id})/members/([^/]+)/context$`),
    story: async ({ request, match }) => {
      const collectionId = match?.[1];
      const memberId = match?.[2];
      if (!active || !collectionId || !memberId) return;
      const members = collectionId === id ? admittedMembers(active) : null;
      const available = members?.some(({ id: occurrenceId }) => occurrenceId === memberId);
      active.contextReads.push(occurrenceRead(request, collectionId, memberId, available ? 200 : 404));
      if (!members || !available) {
        await active.pendingDenial;
        return missing;
      }
      return {
        status: 200,
        collection: { ...collection, revision: collectionRevision(active) },
        anchorMemberId: memberId,
        members,
        headers,
      };
    },
  },
];
