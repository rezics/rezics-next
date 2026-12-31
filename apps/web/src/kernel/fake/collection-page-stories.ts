import { curatedCollectionFields } from '../fixtures/collection-subject';
import type { CollectionDesignation, CollectionDesignationChange } from '@rezics/client/collection-designation';
import { gameId, gameIntroduction, gameSummary } from '../fixtures/game-showcase';
import {
  collectionIntroductionPatch,
  type CollectionIntroduction,
} from '../../library/collections/collection-introduction';
import { collectionCapabilities } from '../../library/collections/collection-capabilities';
import { isCatalogueTarget, isCollectionTarget, type ResourceSummary } from '@rezics/operations/resource';
import recordedThread from '../recorded/thread.json';
import recordedPosts from '../recorded/thread-posts.json';
import { readingShiftMembers, readingShiftPage } from './reading-shift';
import { storyFollowPoint } from './follow-point';
import { createSubjectCollectionFixture } from './collection-subject-choice';
import { documentText, fromPlainText } from '@rezics/document';
import type { KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules.ts';
import collection from '../recorded/library-collection.json';
import {
  collectionStoryMembers,
  collectionStoryPaths,
  readingTitle,
  readingDescription,
  readingSequence,
} from './collection-stories';
import collections from '../recorded/library-collections.json';
import subject from '../recorded/subject.json';
import type { CollectionPresentationData } from '../../library/collections/collection-presentation';

export type CollectionStoryMode =
  | 'many'
  | 'none'
  | 'first-guide'
  | 'one'
  | 'private'
  | 'settings'
  | 'hidden'
  | 'unlisted'
  | 'public'
  | 'public-reader'
  | 'existing-follow'
  | 'empty'
  | 'one-page'
  | 'distance'
  | 'many-pages'
  | 'shift-dates'
  | 'shift-conflict'
  | 'notes-duplicates'
  | 'order-seminar'
  | 'unlisted-seminar'
  | 'reading-replies'
  | 'video-series'
  | 'mixed-playlist'
  | 'mixed-album'
  | 'transfer-review'
  | 'transfer-destination-unavailable'
  | 'long-notes-sparse'
  | 'deep-page'
  | 'final-page'
  | 'preparing'
  | 'stale'
  | 'failed-create'
  | 'pending-create'
  | 'pending-save'
  | 'failed-save'
  | 'conflict-save'
  | 'presentation'
  | 'boundary-later'
  | 'boundary-pending'
  | 'boundary-unknown'
  | 'boundary-refresh-failed'
  | 'expired-undo';

/** Contract-shaped member notes derived from structural documents; native notes remain strings. */
export const collectionLongNotesSparse = {
  identity: '雪国 Snow Country — 川端康成 Yasunari Kawabata, a long attached identity that stays with this occurrence',
  notes: [
    documentText(
      fromPlainText(
        [
          '雪国の長い読書メモ — Kawabata kept this occurrence on the shelf after the winter train.',
          'The rooms stay quiet, and this note is the structural document for the first occurrence only.',
          'この出現は主題と別の識別子を持ち、重複しても一つに畳み込まれない。',
        ].join('\n'),
      ),
    ),
    documentText(
      fromPlainText(
        [
          '同じ雪国の第二の出現 — a second occurrence keeps its own long mixed-script document.',
          'Continuation stays offered when this page shows no newly visible identity.',
          '空の続きも打ち切りではない。',
        ].join('\n'),
      ),
    ),
  ],
  occurrenceIds: ['01a17a3b-6e78-73b5-9efd-f4cc070cc9e3', '01a17a3b-6e78-73b5-9efd-f4cc070cc9e4'] as const,
  withheldOccurrenceId: '01a17a3b-6e78-73b5-9efd-f4cc070cc9e5',
  withheldSubjectId: '01a17a3b-6c01-77c8-94fd-810a3ae73368',
  next: 'sparse-next',
  emptyCursor: 'sparse-empty',
} as const;

export const collectionStoryDestinationId = '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bd0';
export const collectionStoryAnchorId = '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bd1';
let destinationMembersUnavailable = false;
let destinationRevision = 3;
type StoryMember =
  | (typeof collectionStoryMembers)[number]
  | {
      id: string;
      target: { family: 'post'; id: string };
      resource: ResourceSummary;
      subject: null;
      subjectId: null;
      addedAt: string;
      note: string | null;
    };
let destinationMembers: StoryMember[] = [];

let designation: CollectionDesignation['designation'] = null;
let designationRevision: string | null = null;
let designationBasis = 0;
let mode: CollectionStoryMode = 'many';
let finishPendingCreate: (() => void) | undefined;
const clone = <T>(value: T): T => structuredClone(value);
const members = clone(collectionStoryMembers);
function memberCover(cover: typeof subject.summary.cover): NonNullable<CollectionPresentationData['cover']> {
  return {
    ...cover,
    variants: cover.variants.flatMap((variant) =>
      variant.format === 'avif' || variant.format === 'webp' ? [{ format: variant.format, width: variant.width }] : [],
    ),
  };
}
const importedCover = memberCover(subject.summary.cover);
const baseCollection: Omit<typeof collection.collection, keyof CollectionPresentationData> &
  CollectionPresentationData &
  ReturnType<typeof curatedCollectionFields> = {
  ...clone(collection.collection),
  ...curatedCollectionFields(),
  presentationKindSource: 'mixed',
};
let editedCollection: typeof baseCollection &
  CollectionPresentationData & { coverMediaId?: string | null; introduction?: CollectionIntroduction } =
  clone(baseCollection);
let editedMembers: StoryMember[] = clone(members);
const removed = new Map<
  string,
  { member: StoryMember; index: number; deletionId: string; revision: number; deadline: number }
>();
let following = new Set<string>();
const receipts = new Map<string, KernelRecording>();
let finishPendingSave: (() => void) | undefined;
const itemIds = members.map((member) => member.id);
let editorNavigation = false;
let createdGuide = false;
let interruptNote = false;
let interruptMove = false;
let refusedMoveKey: string | null = null;
let shiftWrites = 0;

export function interruptNextGuideNote() {
  interruptNote = true;
}

export function interruptNextSeminarMove() {
  interruptMove = true;
}

let boundaryReadFails = false;

/** The owner editor scenarios exercise the member command handlers below. */
export function collectionStoryEditorOperations(id: string) {
  if (mode === 'distance' && id === baseCollection.id) return ['collection_member.update'];
  if (!editorNavigation || id !== baseCollection.id) return [];
  return [
    'collection_member.update',
    'collection_member.delete',
    'collection_member.restore',
    'collection_member.batch_remove',
    'collection_member.transfer',
  ];
}

export function setCollectionStoryMode(next: CollectionStoryMode, editor = false): void {
  mode = next;
  designation = null;
  designationRevision = null;
  designationBasis = 0;
  editorNavigation = editor;
  createdGuide = false;
  interruptNote = false;
  interruptMove = next === 'boundary-unknown';
  refusedMoveKey = null;
  destinationRevision = 3;
  destinationMembers = [];
  destinationMembersUnavailable = false;
  editedCollection = clone(baseCollection);
  editedMembers = clone(members);
  if (next === 'shift-dates' || next === 'shift-conflict') {
    shiftWrites = 0;
    editedMembers = readingShiftMembers();
    editedCollection.title = 'Winter reading club';
    editedCollection.description = 'A close reading of Snow Country.';
    editedCollection.memberCount = editedMembers.length;
  }
  if (next === 'settings') {
    editedCollection.visibility = 'private';
    editedMembers[0]!.note = 'Return to the train scene before our next meeting.';
  }
  boundaryReadFails = false;
  if (next === 'empty' || next === 'first-guide') {
    editedMembers = [];
    editedCollection.memberCount = 0;
  }
  if (next === 'one-page') {
    editedMembers = editedMembers.slice(0, 1);
    editedCollection.memberCount = 1;
  }
  if (next === 'video-series') {
    editedMembers = [930, 934].map((number, index) => {
      const id = gameId(number);
      const { label } = gameSummary(id);
      return {
        ...clone(members[index]!),
        target: { family: 'subject', id },
        subjectId: id,
        subject: { id, type: 'rezics:VideoWork', types: ['rezics:VideoWork'], label, creativeWork: true, cover: null },
        facts: {},
      };
    });
    editedCollection.title = 'Harbour Lights on film';
    editedCollection.description = 'Two short films about the last ferry and the new lighthouse keeper.';
    editedCollection.introduction = {
      description: fromPlainText(
        'Start with the launch trailer for a view across the bay. Then follow Iona through her first night on duty, from lighting the lamp to deciphering the keeper’s log.',
      ),
      about: { ...gameIntroduction.en!, language: 'en' },
    };
    editedCollection.memberCount = editedMembers.length;
    editedCollection.capabilities = ['playlist', 'series'];
  }
  if (next === 'reading-replies' || next === 'mixed-playlist' || next === 'mixed-album') {
    const reply = recordedPosts.posts[1]!;
    const target = { family: 'post', id: reply.id } as const;
    const resource = {
      ...target,
      threadId: reply.threadId,
      title: recordedThread.thread.title,
      post: { authorId: reply.authorId, createdAt: reply.createdAt, isReply: true },
    };
    const occurrence = { target, resource, subject: null, subjectId: null, addedAt: members[0]!.addedAt };
    editedMembers = [
      clone(members[2]!),
      {
        ...occurrence,
        id: '01a17a3b-6e78-73b5-9efd-f4cc070cc9ea',
        note: 'Start here before you read the first chapter.',
      },
      clone(members[0]!),
      {
        ...occurrence,
        id: '01a17a3b-6e78-73b5-9efd-f4cc070cc9eb',
        note: 'Read the same reply again after you finish. Did your interpretation change?',
      },
    ];
    editedCollection.title = 'A second look';
    editedCollection.description = 'Read the books with our discussion alongside them.';
    if (next !== 'reading-replies') {
      const id = '01a17a3b-6e78-73b5-9efd-f4cc070cc9ac';
      const recording = {
        ...clone(members[0]!),
        target: { family: 'subject', id },
        subjectId: id,
        subject: {
          creativeWork: true,
          id,
          type: 'schema:MusicRecording',
          types: ['schema:MusicRecording'],
          label: { value: 'Along the shore', language: 'en' },
          cover: null,
        },
        facts: {},
      };
      editedMembers = [
        recording,
        { ...editedMembers[1]!, note: 'A conversation about the second verse.' },
        { ...recording, id: members[2]!.id, note: 'Listen for the change of tempo after the chorus.' },
      ];
      editedCollection.title = 'Listen again';
      editedCollection.description = 'One song, heard twice. Read the discussion between listens.';
      editedCollection.capabilities = ['playlist', 'album', 'series'];
      designation = {
        purpose: 'series',
        issuer: { kind: 'agent', id: baseCollection.curatorAccountId, label: 'Harbour Sessions' },
      };
      if (next === 'mixed-album') {
        const composition = '01a17a3b-6e78-73b5-9efd-f4cc070cc9ad';
        editedMembers.push({
          ...recording,
          id: members[3]!.id,
          target: { family: 'subject', id: composition },
          subjectId: composition,
          subject: {
            ...recording.subject,
            id: composition,
            type: 'schema:MusicComposition',
            types: ['schema:MusicComposition'],
            label: { value: 'Leaving the harbour', language: 'en' },
          },
        });
        editedCollection.title = 'Harbour sketches';
        editedCollection.description = 'Two recordings, a discussion and an unfinished score.';
        editedCollection.capabilities = ['album'];
        designation.purpose = 'album';
      }
      designationRevision = crypto.randomUUID();
      designationBasis = editedCollection.revision;
    }
    editedCollection.memberCount = editedMembers.length;
  }
  if (next === 'notes-duplicates' || next.startsWith('boundary-') || next.startsWith('transfer-')) {
    editedMembers.splice(1, 0, {
      ...clone(members[0]!),
      id: '01a17a3b-6e78-73b5-9efd-f4cc070cc9e1',
      note: editor ? 'Return to the train scene after reading Kokoro.' : 'A second occurrence with its own note.',
    });
    editedCollection.memberCount = 5;
  }
  if (next.startsWith('transfer-')) {
    destinationMembers = members.slice(1, 3).map((member, index) => ({
      ...clone(member),
      id: index === 0 ? collectionStoryAnchorId : '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bd2',
    }));
  }
  if (next === 'order-seminar' || next === 'unlisted-seminar') {
    // The two matching works occur 17 times, all beyond the first full manual window.
    editedMembers = Array.from({ length: 300 }, (_, index) => ({
      ...clone(members[index > 100 && index <= 117 ? index % 2 : 2 + (index % 2)]!),
      id: '01a17a3b-6e78-73b5-9efd-f4cc08' + String(index).padStart(6, '0'),
      note: 'Seminar ' + (index + 1),
    }));
    editedCollection.visibility = next === 'unlisted-seminar' ? 'unlisted' : 'private';
    editedCollection.title = 'Seminar readings';
    editedCollection.description = 'A reading and discussion for each meeting.';
    editedCollection.memberCount = editedMembers.length;
  }
  if (next === 'long-notes-sparse') {
    editedMembers = sparseVisibleMembers();
    editedCollection.memberCount = 3;
    editedCollection.visibility = 'private';
  }
  if (next.startsWith('boundary-')) {
    editedMembers.unshift({ ...clone(members[3]!), id: '01a17a3b-6e78-73b5-9efd-f4cc070cc9e2' });
    editedCollection.memberCount = editedMembers.length;
  }
  if (next === 'private' || next === 'unlisted' || next === 'public') editedCollection.visibility = next;
  if (next === 'distance') {
    editedMembers = readingSequence();
    editedCollection.memberCount = editedMembers.length;
    editedCollection.title = readingTitle;
    editedCollection.description = readingDescription;
    editedCollection.presentationKind = 'schema:Book';
  }
  if (next === 'presentation') {
    editedCollection.description = 'Books I reread every few years, in the order I would hand them to a friend.';
    editedCollection.presentationKind = 'schema:Book';
    editedCollection.presentationKindSource = 'owner';
    editedCollection.coverMediaId = subject.summary.cover.media;
    editedCollection.cover = clone(importedCover);
    editedCollection.coverSource = 'owner';
  }
  removed.clear();
  following = new Set(next === 'existing-follow' ? [baseCollection.id] : []);
  receipts.clear();
}

export function completePendingCollectionCreate(): void {
  finishPendingCreate?.();
  finishPendingCreate = undefined;
}

export function completePendingCollectionSave(): void {
  finishPendingSave?.();
  finishPendingSave = undefined;
}

// The Likes record reader requires a native-shaped owner ID.
export const settingsCurator = baseCollection.curatorAccountId;
function curatorId() {
  return mode === 'settings' ? settingsCurator : 'story-viewer';
}

function collectionResponse(request?: Request) {
  const value = clone(editedCollection);
  value.curatorAccountId = curatorId();
  if (mode === 'distance' && !value.coverMediaId) {
    const first = editedMembers.find((member) => member.subject?.cover)?.subject?.cover;
    if (first) {
      value.cover = memberCover(first);
      value.coverSource = 'member';
    }
  }
  if (mode === 'public-reader' || mode === 'existing-follow') {
    value.visibility = 'public';
    value.curatorAccountId = '01a17a3a-20f5-72aa-9f14-f4cc56678199';
    delete value.coverMediaId;
  }
  if (request && !request.headers.has('authorization')) delete value.coverMediaId;
  return {
    status: 200,
    collection: {
      ...value,
      ...(mode === 'settings' &&
      request?.headers.has('authorization') &&
      new URL(request.url).searchParams.get('ownerManagement') === 'true'
        ? {
            allowedVisibilityActions: ['private', 'unlisted', 'public'].filter((option) => option !== value.visibility),
          }
        : {}),
      presentationKind: value.presentationKind ?? null,
      presentationKindSource: value.presentationKind ? 'owner' : 'mixed',
      coverSource: value.cover ? (value.coverSource ?? 'owner') : value.memberCount === 0 ? 'none' : 'pending',
    },
  };
}

/** Settings and the routed editor read the same mutable collection for this visit. */
export function settingsCollection() {
  if (mode !== 'settings') return;
  const value = collectionResponse().collection;
  return {
    ...value,
    allowedVisibilityActions: ['private', 'unlisted', 'public'].filter((option) => option !== value.visibility),
  };
}

function listResponse(request: Request) {
  const url = new URL(request.url);
  const cursor = url.searchParams.get('cursor');
  const members = editedMembers;
  if (mode === 'order-seminar' || mode === 'unlisted-seminar') {
    if (url.searchParams.has('filter')) {
      const winter = { statement: { property: 'schema:keywords', in: ['00000000-0000-4000-8000-000000000123'] } };
      if (url.searchParams.get('filter') !== JSON.stringify(winter)) return { status: 200, members: [], next: null };
      const matches = collectionStoryMembers
        .slice(0, 2)
        .map(({ subjectId, subject }) => ({ kind: 'dynamic', subjectId, subject }));
      return { status: 200, members: matches, next: null };
    }
    const start = cursor === 'autumn' ? 200 : cursor === 'summer' ? 100 : 0;
    return {
      status: 200,
      members: members.slice(start, start + 100),
      next: start === 0 ? 'summer' : start === 100 ? 'autumn' : null,
    };
  }
  if (mode === 'shift-dates' || mode === 'shift-conflict') return readingShiftPage(members, url.searchParams);
  // The last work is available only to the owner. An editor read must never supply the visitor list.
  if (mode === 'settings' && !request.headers.has('authorization'))
    return { status: 200, members: members.filter((member) => member.id !== itemIds[3]), next: null };
  if (mode.startsWith('boundary-')) {
    if (boundaryReadFails) {
      boundaryReadFails = false;
      return { status: 503, code: 'unavailable' };
    }
    return {
      status: 200,
      members: cursor ? members.slice(1, 4) : members.slice(0, 1),
      next: cursor ? 'page-three' : 'page-two',
    };
  }
  if (mode === 'unlisted' && !request.headers.has('authorization')) return { status: 200, members: [], next: null };
  if (mode === 'preparing')
    return {
      status: 503,
      type: 'https://rezics.com/problems/unavailable',
      code: 'unavailable',
    };
  if (mode === 'stale' && cursor)
    return {
      status: 409,
      type: 'https://rezics.com/problems/stale_cursor',
      code: 'stale_cursor',
    };
  if (mode === 'deep-page' && !cursor) return { status: 200, members: members.slice(0, 1), next: 'page-two' };
  if (mode === 'deep-page' && cursor === 'page-two')
    return { status: 200, members: members.slice(1, 3), next: 'page-three' };
  if (mode === 'final-page') return { status: 200, members: members.slice(-1), next: null };
  if (mode === 'empty') return { status: 200, members: [], next: null };
  if (mode === 'one-page') return { status: 200, members: members.slice(0, 1), next: null };
  if (mode === 'distance' || mode === 'many-pages') {
    const limit = mode === 'distance' ? 4 : 2;
    return {
      status: 200,
      members: cursor ? members.slice(limit) : members.slice(0, limit),
      next: !cursor && members.length > limit ? 'next-page' : null,
    };
  }
  if (mode === 'long-notes-sparse') {
    if (!cursor)
      return {
        status: 200,
        members: [...members, sparseWithheldMember()],
        next: collectionLongNotesSparse.next,
      };
    return {
      status: 200,
      members: [],
      next: cursor === collectionLongNotesSparse.next ? collectionLongNotesSparse.emptyCursor : null,
    };
  }
  return { status: 200, members, next: null };
}

function sparseVisibleMembers(): typeof collectionStoryMembers {
  const source = clone(members[0]!);
  const label = {
    ...source.subject.label,
    value: editorNavigation ? '雪国 Snow Country — 川端康成 Yasunari Kawabata' : collectionLongNotesSparse.identity,
  };
  const notes = editorNavigation
    ? [
        'Start with the train ride. How does the reflection in the window change what you notice about the landscape?',
        'After Kokoro, return to the last chapter. Compare the way each narrator describes the people he leaves behind.',
      ]
    : collectionLongNotesSparse.notes;
  return collectionLongNotesSparse.occurrenceIds.map((id, index) => ({
    ...source,
    id,
    note: notes[index]!,
    subject: { ...source.subject, label },
  }));
}

function sparseWithheldMember() {
  return {
    id: collectionLongNotesSparse.withheldOccurrenceId,
    target: null,
    subjectId: null,
    note: null,
    addedAt: members[0]!.addedAt,
    subject: null,
  };
}

function destinationCollection() {
  return {
    ...clone(baseCollection),
    id: collectionStoryDestinationId,
    curatorAccountId: curatorId(),
    title: 'Weekend reading',
    visibility: 'private',
    revision: destinationRevision,
    memberCount: destinationMembers.length,
  };
}

function currentDesignation(request: Request) {
  if ((mode !== 'mixed-playlist' && mode !== 'mixed-album') || editedCollection.visibility !== 'public')
    return { status: 404 };
  return {
    status: 200,
    targetRevision: editedCollection.revision,
    revision: designationRevision,
    designation: designationBasis === editedCollection.revision ? designation : null,
    canManage: request.headers.has('authorization'),
    purposes: [
      'collection',
      ...editedCollection.capabilities.filter((key) => key === 'playlist' || key === 'series' || key === 'album'),
      ...(editedCollection.capabilities.some((key) => key === 'reading' || key === 'series') ? ['order'] : []),
    ],
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/collections/' + baseCollection.id + '/designation',
    story: ({ request }) => currentDesignation(request),
  },
  {
    method: 'PUT',
    path: '/v1/collections/' + baseCollection.id + '/designation',
    story: async ({ request }) => {
      if (!currentDesignation(request).canManage) return { status: 403 };
      const body = (await request.json()) as CollectionDesignationChange;
      if (body.targetRevision !== editedCollection.revision || body.revision !== designationRevision)
        return { status: 412 };
      designation =
        body.purpose === null
          ? null
          : {
              purpose: body.purpose,
              issuer: { kind: 'agent', id: baseCollection.curatorAccountId, label: 'Harbour Sessions' },
            };
      designationRevision = crypto.randomUUID();
      designationBasis = editedCollection.revision;
      return currentDesignation(request);
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/collections/${collectionStoryDestinationId}(/members)?$`),
    story: ({ request, match }) => {
      if (!request.headers.has('authorization')) return { status: 404, code: 'not_found' };
      if (!match?.[1]) return { status: 200, collection: destinationCollection() };
      // A committed transfer can be observed independently from a failed destination member read.
      if (destinationMembersUnavailable) {
        destinationMembersUnavailable = false;
        return { status: 503, code: 'dependency_unavailable' };
      }
      return { status: 200, members: clone(destinationMembers), next: null };
    },
  },
  {
    method: 'POST',
    path: new RegExp(
      `^/v1/collections/${baseCollection.id}/members(?::(?:batchRemove|move)|/\\$(?:batchRemove|move))$`,
    ),
    story: ({ request }) => writeBatchStory(request),
  },
  {
    method: 'GET',
    path: '/v1/collections',
    story: ({ request }) => {
      if (mode === 'first-guide' && new URL(request.url).searchParams.get('curatorAccountId') === curatorId()) {
        const params = new URL(request.url).searchParams;
        const entries = [
          ...(params.get('cursor') === 'winter-reading' ? [destinationCollection()] : []),
          ...(createdGuide ? [collectionResponse(request).collection] : []),
        ];
        return { status: 200, collections: entries, next: null };
      }
      if (editorNavigation && new URL(request.url).searchParams.get('curatorAccountId') === curatorId())
        return {
          status: 200,
          collections: [collectionResponse(request).collection, destinationCollection()],
          next: null,
        };
      if (new URL(request.url).searchParams.has('curatorAccountId')) return undefined;
      if (mode === 'none') return { status: 200, collections: [], next: null };
      if (mode === 'one')
        return {
          status: 200,
          collections: collections.collections.slice(0, 1),
          next: null,
        };
      return clone(collections);
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/collections/${baseCollection.id}$`),
    story: ({ request }) =>
      mode === 'hidden' || (editedCollection.visibility === 'private' && !request.headers.has('authorization'))
        ? {
            status: 404,
            type: 'https://rezics.com/problems/not_found',
            code: 'not_found',
          }
        : collectionResponse(request),
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/collections/${baseCollection.id}/members$`),
    story: ({ request }) =>
      mode === 'hidden' || (editedCollection.visibility === 'private' && !request.headers.has('authorization'))
        ? { status: 404, code: 'not_found' }
        : listResponse(request),
  },
  {
    method: 'GET',
    path: '/v1/subjects:suggest',
    story: ({ request }) => {
      if (mode !== 'distance' && mode !== 'first-guide') return;
      const q = new URL(request.url).searchParams.get('q')?.trim().toLowerCase();
      if (!q) return;
      return {
        status: 200,
        as_of: baseCollection.updatedAt,
        subjects: members
          .filter(({ subject }) => subject.label.value.toLowerCase().includes(q))
          .map(({ subject, facts }) => ({
            id: subject.id,
            type: subject.type,
            labels: { en: subject.label.value },
            summary: subject,
            facts: { 'schema:datePublished': facts['schema:datePublished'] ?? [] },
          })),
      };
    },
  },
  {
    method: 'POST',
    path: new RegExp(`^/v1/collections/${baseCollection.id}/members$`),
    story: ({ request }) => (mode === 'distance' || mode === 'first-guide' ? writeStory(request) : undefined),
  },
  ...[baseCollection.id, collectionStoryPaths.readerPublicMany].flatMap((id) =>
    ['GET', 'PUT', 'DELETE', 'PATCH'].map((method): FakeRoute => ({
      method,
      path: `/v1/follows/${id}`,
      story: ({ request }) => {
        if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
        if (method === 'PUT') following.add(id);
        if (method === 'DELETE') following.delete(id);
        return storyFollowPoint(
          following,
          request,
          {
            targetId: id,
            targetType: 'collection',
            state: following.has(id) ? 'following' : 'unfollowed',
            reason: 'explicit',
            updatedAt: baseCollection.updatedAt,
          },
          mode === 'existing-follow' ? 'public' : 'private',
        );
      },
    })),
  ),
  {
    method: 'POST',
    path: '/v1/collections',
    story: async ({ request }) => {
      if (mode === 'first-guide' || mode === 'one') {
        const { title, description, visibility, presentationKind, capabilities } = (await request.json()) as Record<
          string,
          unknown
        >;
        if (
          !request.headers.has('authorization') ||
          typeof title !== 'string' ||
          !title.trim() ||
          (visibility !== 'private' && visibility !== 'unlisted' && visibility !== 'public')
        )
          return { status: 400, code: 'invalid_request' };
        editedMembers = [];
        editedCollection.memberCount = 0;
        editedCollection.title = title;
        editedCollection.description = typeof description === 'string' ? description : '';
        editedCollection.visibility = visibility;
        editedCollection.capabilities = collectionCapabilities(capabilities ?? []);
        editedCollection.presentationKind = typeof presentationKind === 'string' ? presentationKind : null;
        createdGuide = true;
        return { status: 201, collection: { id: baseCollection.id } };
      }
      const created = await createSubjectCollectionFixture(request);
      if (created) return created;
      if (mode === 'pending-create')
        await new Promise<void>((resolve) => {
          finishPendingCreate = resolve;
        });
      return mode === 'failed-create'
        ? {
            status: 503,
            type: 'https://rezics.com/problems/unavailable',
            code: 'unavailable',
          }
        : { status: 201, collection: { id: baseCollection.id } };
    },
  },
  {
    method: 'PATCH',
    path: new RegExp(`^/v1/collections/${baseCollection.id}$`),
    story: ({ request }) => writeStory(request),
  },
  {
    method: 'POST',
    path: new RegExp(`^/v1/collections/${baseCollection.id}/members/[^/]+(?::move|/\\$move)$`),
    story: ({ request }) => writeStory(request),
  },
  {
    method: 'PATCH',
    path: new RegExp(`^/v1/collections/${baseCollection.id}/members/[^/]+$`),
    story: ({ request }) => writeStory(request),
  },
  {
    method: 'DELETE',
    path: new RegExp(`^/v1/collections/${baseCollection.id}/members/[^/]+$`),
    story: ({ request }) => writeStory(request),
  },
  {
    method: 'POST',
    path: new RegExp(`^/v1/collections/${baseCollection.id}/members/[^/]+(?::restore|/\\$restore)$`),
    story: ({ request }) => writeStory(request),
  },
];

/** Stateful replay of the delivered atomic commands; all validation precedes fixture mutation. */
async function writeBatchStory(request: Request): Promise<KernelRecording> {
  if (!request.headers.has('authorization')) return { status: 403, code: 'forbidden' };
  if (mode === 'failed-save') return { status: 503, code: 'unavailable' };
  if (mode === 'conflict-save') return { status: 409, code: 'conflict' };
  const key = request.headers.get('idempotency-key');
  if (!key) return { status: 400, code: 'invalid_request' };
  const replay = receipts.get(key);
  if (replay) return clone(replay);
  const body = (await request.json()) as {
    revision: number;
    memberIds: string[];
    destinationCollectionId?: string;
    destinationRevision?: number;
    after?: string | null;
  };
  if (
    !Array.isArray(body.memberIds) ||
    !body.memberIds.length ||
    body.memberIds.length > 100 ||
    new Set(body.memberIds).size !== body.memberIds.length
  )
    return { status: 400, code: 'invalid_request' };
  if (body.revision !== editedCollection.revision) return { status: 409, code: 'conflict' };
  const selected = editedMembers.filter((member) => body.memberIds.includes(member.id));
  if (selected.length !== body.memberIds.length) return { status: 404, code: 'not_found' };
  const moving = /(?::move|\/\$move)$/.test(new URL(request.url).pathname);
  const anchorIndex = body.after === null ? -1 : destinationMembers.findIndex((member) => member.id === body.after);
  if (
    moving &&
    (body.destinationCollectionId !== collectionStoryDestinationId ||
      body.destinationRevision !== destinationRevision ||
      (body.after !== null && anchorIndex < 0))
  )
    return { status: 409, code: 'conflict' };
  const revision = editedCollection.revision + 1;
  const episodes = moving
    ? []
    : selected.map((member) => {
        const episode = {
          member: clone(member),
          index: editedMembers.indexOf(member),
          deletionId: crypto.randomUUID(),
          revision,
          deadline: Date.now() + 720 * 60 * 60 * 1000,
        };
        removed.set(member.id, episode);
        return { memberId: member.id, deletionId: episode.deletionId, revision };
      });
  editedMembers = editedMembers.filter((member) => !body.memberIds.includes(member.id));
  editedCollection.revision = revision;
  editedCollection.memberCount -= selected.length;
  let response: KernelRecording;
  if (moving) {
    destinationMembers = [
      ...destinationMembers.slice(0, anchorIndex + 1),
      ...clone(selected),
      ...destinationMembers.slice(anchorIndex + 1),
    ];
    destinationRevision += 1;
    destinationMembersUnavailable = mode === 'transfer-destination-unavailable';
    response = {
      status: 200,
      source: collectionResponse(request).collection,
      destination: destinationCollection(),
      members: clone(selected),
    };
  } else response = { status: 200, collection: collectionResponse(request).collection, removed: episodes };
  receipts.set(key, clone(response));
  return response;
}

/** Stateful replay of the existing individual commands. */
async function writeStory(request: Request) {
  const observedCollection = editedCollection;
  if (!request.headers.has('authorization')) return { status: 403, code: 'forbidden' };
  if (mode === 'pending-save' || (mode === 'boundary-pending' && request.method === 'POST'))
    await new Promise<void>((resolve) => {
      finishPendingSave = resolve;
    });
  if (observedCollection !== editedCollection) return { status: 503, code: 'unavailable' };
  if (mode === 'failed-save') return { status: 503, code: 'unavailable' };
  if (mode === 'conflict-save' && editedCollection.revision === baseCollection.revision) {
    editedMembers[0]!.note = 'Read the opening aloud before our next meeting.';
    editedCollection.revision += 1;
    return { status: 409, code: 'conflict' };
  }
  const key = request.headers.get('idempotency-key');
  if (!key) return { status: 400, code: 'invalid_request' };
  // Deny admission once before looking up the receipt for the lost reply.
  if (key === refusedMoveKey) {
    refusedMoveKey = null;
    return { status: 403, code: 'forbidden' };
  }
  const replay = receipts.get(key);
  if (replay) return clone(replay);
  const body = request.method === 'DELETE' ? {} : ((await request.json()) as Record<string, unknown>);
  const path = new URL(request.url).pathname;
  const match = /\/members\/([^/:]+)(?::(?:move|restore)|\/\$(?:move|restore))?$/.exec(path);
  let response: KernelRecording;
  if ((mode === 'distance' || mode === 'first-guide') && request.method === 'POST' && !match) {
    if (body.expectedVisibility !== editedCollection.visibility) return { status: 409, code: 'conflict' };
    const { target } = body;
    const book =
      isCollectionTarget(target) && isCatalogueTarget(target) && members.find((row) => row.subjectId === target.id);
    if (!book) return { status: 400, code: 'invalid_request' };
    const row = { ...clone(book), id: crypto.randomUUID(), note: typeof body.note === 'string' ? body.note : null };
    editedMembers.push(row);
    editedCollection.memberCount = editedMembers.length;
    editedCollection.revision++;
    response = { status: 201, member: clone(row) };
  } else if (!match) {
    if (body.revision !== editedCollection.revision) return { status: 409, code: 'conflict' };
    const selectedCover = editedMembers.find((member) => member.subject?.cover?.media === body.coverMediaId)?.subject
      ?.cover;
    if (body.coverMediaId != null && !selectedCover && body.coverMediaId !== editedCollection.coverMediaId)
      return { status: 400, code: 'invalid_request' };
    if (mode === 'settings' && new URL(request.url).searchParams.get('ownerManagement') === 'true') {
      if (!settingsCollection()?.allowedVisibilityActions.includes(String(body.visibility)))
        return { status: 400, code: 'invalid_request' };
    } else {
      if (typeof body.title !== 'string' || !body.title.trim()) return { status: 400, code: 'invalid_request' };
      if (body.introduction !== undefined) {
        const patch = collectionIntroductionPatch(body.introduction);
        if (!patch) return { status: 400, code: 'invalid_request' };
        const previous = editedCollection.introduction ?? { description: null, about: null };
        const updated = { ...previous, ...patch };
        if ('about' in patch) delete updated.aboutUnavailable;
        if (updated.description || updated.about || updated.aboutUnavailable) editedCollection.introduction = updated;
        else delete editedCollection.introduction;
      }
      editedCollection.title = body.title;
      editedCollection.description = typeof body.description === 'string' ? body.description : '';
    }
    if (body.visibility === 'private' || body.visibility === 'unlisted' || body.visibility === 'public')
      editedCollection.visibility = body.visibility;
    if (body.capabilities !== undefined) editedCollection.capabilities = collectionCapabilities(body.capabilities);
    if (body.presentationKind === null || typeof body.presentationKind === 'string')
      editedCollection.presentationKind = body.presentationKind;
    if (body.coverMediaId === null) {
      editedCollection.coverMediaId = null;
      delete editedCollection.cover;
    } else if (selectedCover) {
      editedCollection.coverMediaId = selectedCover.media;
      editedCollection.cover = memberCover(selectedCover);
      editedCollection.coverSource = 'owner';
    }
    editedCollection.revision += 1;
    response = collectionResponse(request);
  } else if (path.endsWith(':restore') || path.endsWith('/$restore')) {
    const saved = removed.get(match[1]!);
    if (!saved || saved.deletionId !== body.deletionId) return { status: 404, code: 'not_found' };
    if (mode === 'expired-undo' || Date.now() >= saved.deadline) return { status: 409, code: 'member_restore_expired' };
    if (body.revision !== saved.revision) return { status: 409, code: 'member_restore_stale' };
    editedMembers.splice(Math.min(saved.index, editedMembers.length), 0, clone(saved.member));
    removed.delete(saved.member.id);
    editedCollection.memberCount += 1;
    editedCollection.revision += 1;
    response = { status: 200, member: clone(saved.member) };
  } else {
    const member = editedMembers.find((value) => value.id === match[1]);
    if (!member) return { status: 404, code: 'not_found' };
    // A structural change elsewhere invalidates the third conditional note write.
    if (mode === 'shift-conflict' && request.method === 'PATCH' && ++shiftWrites === 3) editedCollection.revision++;
    if (request.method === 'DELETE') {
      if (Number(new URL(request.url).searchParams.get('revision')) !== editedCollection.revision)
        return { status: 409, code: 'conflict' };
      const deletionId = crypto.randomUUID();
      editedCollection.revision += 1;
      removed.set(member.id, {
        member: clone(member),
        index: editedMembers.indexOf(member),
        deletionId,
        revision: editedCollection.revision,
        deadline: Date.now() + 720 * 60 * 60 * 1000,
      });
      editedMembers = editedMembers.filter((value) => value.id !== member.id);
      editedCollection.memberCount -= 1;
      response = {
        status: 204,
        headers: {
          'Library-Collection-Member-Deletion-Id': deletionId,
          'Library-Collection-Member-Deletion-Revision': String(editedCollection.revision),
        },
      };
    } else if (request.headers.get('if-match') !== `"${editedCollection.revision}"`) {
      return { status: 409, code: 'conflict' };
    } else if (request.method === 'PATCH') {
      member.note = typeof body.note === 'string' ? body.note : null;
      response = { status: 200, member: clone(member) };
    } else {
      const rest = editedMembers.filter((value) => value.id !== member.id);
      const index =
        body.after === undefined
          ? rest.length
          : body.after === null
            ? 0
            : rest.findIndex((value) => value.id === body.after) + 1;
      if (body.after !== undefined && body.after !== null && index === 0) return { status: 404, code: 'not_found' };
      rest.splice(index, 0, member);
      editedMembers = rest;
      editedCollection.revision += 1;
      response = {
        status: 200,
        member: clone(member),
        headers: { 'Library-Collection-Revision': String(editedCollection.revision) },
      };
    }
  }
  receipts.set(key, clone(response));
  if (mode === 'first-guide' && interruptNote && request.method === 'PATCH' && match) {
    interruptNote = false;
    return { status: 503, code: 'unavailable' };
  }
  if (request.method === 'POST' && /(?::move|\/\$move)$/.test(path)) {
    if (interruptMove) {
      interruptMove = false;
      refusedMoveKey = key;
      return { status: 503, code: 'unavailable' };
    }
    if (mode === 'boundary-refresh-failed') boundaryReadFails = true;
  }
  return response;
}

export const collectionStoryMemberIds = itemIds;
