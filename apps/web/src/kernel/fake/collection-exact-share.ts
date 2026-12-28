import { readingTarget, type PresentedReadingDestination } from '@rezics/operations/resource';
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
  sparseCursor: 'exact-share-hidden-page',
  laterPageCursor: 'exact-share-later-page',
  movedCursor: 'exact-share-moved-page',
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
export type SharedChapter = {
  id: string;
  readingWorkId?: string;
  subjectId: string;
  title: string;
  destination: Extract<PresentedReadingDestination, { state: 'available' }>;
};
export type CalendarCase = 'programme' | 'changed' | 'withdrawn' | 'interrupted' | 'revised' | 'last-minute' | 'twins';
type ShareState = {
  publication: { id: string; label: string } | undefined;
  chapters: readonly [SharedChapter, SharedChapter] | undefined;
  calendar: CalendarCase | undefined;
  calendarReads: number;
  changed: boolean;
  readings: readonly [string, string] | undefined;
  reads: PointRead[];
  contextReads: PointRead[];
  listCursors: (string | null)[];
  paginated: boolean | 'sparse';
  reordered: boolean;
  moved?: 'empty' | 'restart';
  disposition: Disposition;
  pendingDenial: Promise<void> | undefined;
  deniedListReads: number;
};
let active: ShareState | undefined;

export function exactCollectionShareFixture({
  paginated = false,
  publication,
  chapters,
  calendar,
  readings,
}: {
  calendar?: CalendarCase;
  publication?: ShareState['publication'];
  chapters?: ShareState['chapters'];
  paginated?: boolean | 'sparse';
  readings?: readonly [string, string];
} = {}) {
  const state: ShareState = {
    calendar,
    publication,
    chapters,
    calendarReads: 0,
    changed: false,
    readings,
    reads: [],
    contextReads: [],
    listCursors: [],
    paginated,
    reordered: false,
    disposition: 'public',
    pendingDenial: undefined,
    deniedListReads: 0,
  };
  return {
    reads: state.reads,
    contextReads: state.contextReads,
    listCursors: state.listCursors,
    collectionVisible: () => state.disposition !== 'private',
    deniedListReads: () => state.deniedListReads,
    reorder() {
      state.reordered = true;
    },
    moveLaterEntry(result: 'empty' | 'restart') {
      state.moved = result;
    },
    setDisposition(disposition: Exclude<Disposition, 'public'>, pendingDenial: Promise<void>) {
      state.disposition = disposition;
      state.pendingDenial = pendingDenial;
    },
    prepare() {
      state.calendarReads = 0;
      state.changed = false;
      state.reads.length = 0;
      state.contextReads.length = 0;
      state.listCursors.length = 0;
      state.reordered = false;
      delete state.moved;
      state.disposition = 'public';
      state.pendingDenial = undefined;
      state.deniedListReads = 0;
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

// One full ordinary page before the next chapter. Calendar pages seek by date instead.
function programme(readings: readonly [string, string], changed: boolean) {
  const sessions = Array.from({ length: 114 }, (_, index) => {
    const id = '01a17a3b-6e78-73b5-9efd-f4cc07' + String(index).padStart(6, '0');
    const day = index < 100 ? '2026-01-01' : '2027-02-' + String(index - 99).padStart(2, '0');
    return {
      ...original,
      id,
      note:
        index < 100
          ? 'Archive · Reading ' + (index + 1)
          : '[readalong ' + day + '] Chapter ' + (index - 96) + '\nWhere does the traveller go next?',
    };
  });
  sessions.push({ ...original, note: '[readalong 2027-01-12] Chapter 3\nWhich planet?' });
  sessions.push({ ...duplicate, note: changed ? readings[1].replace('2027-01-12', '2027-01-08') : readings[1] });
  return sessions;
}

function admittedMembers({ disposition, reordered, readings, calendar, changed, publication, chapters }: ShareState) {
  if (disposition === 'private') return null;
  if (chapters && readings) {
    const rows = chapters.map(({ id, subjectId, title, destination }, index) => ({
      ...original,
      id,
      subjectId,
      destination,
      note: readings[index]!,
      target: { family: 'subject', id: subjectId },
      facts: {},
      subject: {
        ...original.subject,
        id: subjectId,
        type: 'schema:Chapter',
        types: ['schema:Chapter'],
        label: { value: title, language: destination.language ?? 'en' },
        cover: null,
      },
    }));
    if (disposition === 'withdrawn') return rows.slice(0, 1);
    return reordered ? rows.toReversed() : rows;
  }
  if (publication && readings) {
    return publicMembers.map((member, index) => ({
      ...member,
      note: readings[index]!,
      id: '01a17a3b-6e78-73b5-9efd-f4cc070cc9f' + index,
      subjectId: publication.id,
      target: { family: 'subject', id: publication.id },
      facts: {},
      subject: {
        ...member.subject,
        id: publication.id,
        type: 'bf:Instance',
        types: ['bf:Instance'],
        label: { value: publication.label, language: 'en' },
        cover: null,
      },
    }));
  }
  if (calendar === 'twins' && readings) {
    const sessions = programme(readings, false);
    sessions.push({
      ...original,
      id: exactCollectionShare.absentId,
      note: '[readalong 2027-01-12] Chapter 2\nWhat changed on the second reading?',
    });
    return sessions;
  }
  if (calendar === 'revised' && readings) {
    const sessions = programme(readings, true).filter((row) => row.id !== original.id);
    sessions.push({
      ...original,
      id: exactCollectionShare.absentId,
      note: '[readalong 2027-01-14] Interlude\nWhose voice is this?',
    });
    return sessions;
  }
  if (calendar && readings)
    return programme(readings, changed).filter((row) => disposition !== 'withdrawn' || row.id !== duplicate.id);
  const rows = readings ? publicMembers.map((row, index) => ({ ...row, note: readings[index]! })) : publicMembers;
  if (disposition === 'withdrawn') return rows.slice(0, 1);
  return reordered ? rows.toReversed() : rows;
}

function sharedSummary({ reordered, moved, readings, changed }: ShareState) {
  return {
    ...collection,
    title: readings ? 'Winter reading club' : title,
    revision: reordered || moved || changed ? revision + 1 : revision,
  };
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
    story: async () => {
      if (!active) return;
      const members = admittedMembers(active);
      if (!members) {
        active.deniedListReads++;
        await active.pendingDenial;
      }
      return members
        ? {
            status: 200,
            collection: {
              ...publicCollection,
              ...sharedSummary(active),
              ...(active.readings
                ? {
                    description: active.chapters
                      ? 'Bring your edition to compare notes with the group.'
                      : active.publication
                        ? 'Read the expanded edition together.'
                        : 'We’re reading The Little Prince together, one chapter at a time.',
                  }
                : {}),
              memberCount: members.length,
            },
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
      if (active.calendar === 'last-minute' && active.calendarReads >= 2) active.changed = true;
      const members = admittedMembers(active);
      if (!members) return missing;
      const query = new URL(request.url).searchParams;
      const start = query.get('readingFrom');
      if (start) {
        active.calendarReads++;
        if (
          (active.calendar === 'interrupted' && active.calendarReads === 1) ||
          (active.calendar === 'twins' && active.calendarReads === 2)
        )
          return { status: 503, code: 'dependency_unavailable', headers };
        if (active.calendar === 'changed' && cursor && !active.changed) {
          active.changed = true;
          return { status: 409, code: 'stale_cursor', headers };
        }
        const dated = members
          .flatMap((row) => {
            const target = readingTarget(row.note);
            return target && target.day >= start ? [{ row, day: target.day }] : [];
          })
          .sort((a, b) => a.day.localeCompare(b.day));
        const offset = cursor ? Number(cursor.split(':')[1]) : 0;
        const end = offset + Number(query.get('limit'));
        if (active.calendar === 'withdrawn') active.disposition = 'withdrawn';
        return {
          status: 200,
          members: dated.slice(offset, end).map((item) => item.row),
          next: end < dated.length ? 'dates:' + end : null,
          headers,
        };
      }
      if (active.calendar)
        return cursor
          ? { status: 200, members: members.slice(100), next: null, headers }
          : { status: 200, members: members.slice(0, 100), next: exactCollectionShare.laterPageCursor, headers };
      if (!active.paginated) return { status: 200, members, next: null };
      if (active.paginated === 'sparse') {
        const { sparseCursor, laterPageCursor, movedCursor } = exactCollectionShare;
        if (!cursor) return { status: 200, members: members.slice(0, 1), next: sparseCursor };
        if (cursor === sparseCursor)
          return { status: 200, members: [], next: active.moved === 'restart' ? movedCursor : laterPageCursor };
        if (cursor === laterPageCursor && active.moved === 'restart') return { status: 409, code: 'stale_cursor' };
        if (cursor === laterPageCursor && active.moved === 'empty')
          return { status: 200, members: [], next: movedCursor };
        if (cursor === movedCursor) return { status: 200, members: members.slice(1), next: null };
      }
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
      const target = readingTarget(member.note);
      const readingWorkId =
        target && !target.passage ? active.chapters?.find((chapter) => chapter.id === memberId)?.readingWorkId : undefined;
      return {
        status: 200,
        collection: sharedSummary(active),
        member,
        ...(readingWorkId ? { readingWorkId } : {}),
        headers,
      };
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
        collection: sharedSummary(active),
        anchorMemberId: memberId,
        // More than four undisclosed positions separate the occurrences.
        members: active.calendar
          ? members.slice(
              Math.max(0, members.findIndex((row) => row.id === memberId) - 4),
              members.findIndex((row) => row.id === memberId) + 5,
            )
          : active.paginated === 'sparse'
            ? members.filter((member) => member.id === memberId)
            : members,
        headers,
      };
    },
  },
];
