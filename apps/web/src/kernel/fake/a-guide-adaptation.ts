import type { FakeRoute } from '../fake-modules';
import recorded from '../recorded/library-collection.json';
import { exactCollectionShare } from './collection-exact-share';

export const student = '01a17a3a-20f5-72aa-9f14-f4cc56678190';
const guide = {
  ...recorded.collection,
  id: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bc1',
  title: 'Reading the drawings',
  description: 'Read the opening twice. What changes when the narrator meets a child?',
  memberCount: 2,
  membershipKind: 'curated',
};
const destination = '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bc2';
export const guidePath = '/collections/' + guide.id;
const first = { ...exactCollectionShare.original, note: 'Trace the outline of the hat before reading on.' };
const second = { ...exactCollectionShare.duplicate, note: 'How does the narrator respond to the box?' };
const replacement = { ...second, note: 'Compare the box with the hat. Who can see inside each drawing?' };
const previous = '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7bc7';
export const previousPath = '/collections/' + previous;
type Scenario = 'previous' | 'changed' | 'withdrawn' | 'interrupted' | 'ready';
type Copy = { memberIds: string[]; notes?: { memberId: string; note: string }[] };
let visit:
  | { scenario: Scenario; revised: boolean; receipt?: string; created?: { title: string; copy: Copy } }
  | undefined;
export function prepareAdaptation(scenario: Scenario) {
  return () => {
    visit = { scenario, revised: scenario === 'previous' };
    return () => {
      visit = undefined;
    };
  };
}
const current = () =>
  visit?.revised ? [replacement, ...(visit.scenario === 'withdrawn' ? [] : [first])] : [first, second];
const source = () => ({ ...guide, revision: visit?.revised ? 2 : 1, memberCount: current().length });
const saved = () =>
  visit?.created && {
    ...guide,
    id: destination,
    title: visit.created.title,
    description: null,
    curatorAccountId: student,
    curator: { id: student, handle: 'jonas', displayName: 'Jonas Lind' },
    visibility: 'private',
    memberCount: visit.created.copy.memberIds.length,
    copiedFrom: { id: guide.id, title: guide.title },
  };
const base = '/v1' + guidePath;
const earlier = {
  ...guide,
  id: previous,
  title: 'My autumn seminar',
  description: null,
  visibility: 'private',
  curatorAccountId: student,
  curator: { id: student, handle: 'jonas', displayName: 'Jonas Lind' },
  copiedFrom: { id: guide.id, title: guide.title },
};
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1' + previousPath,
    story: ({ request }) => {
      if (visit?.scenario !== 'previous') return;
      return request.headers.has('authorization')
        ? { status: 200, collection: earlier }
        : { status: 404, code: 'not_found' };
    },
  },
  {
    method: 'GET',
    path: '/v1' + previousPath + '/members',
    story: ({ request }) => {
      if (visit?.scenario !== 'previous') return;
      if (!request.headers.has('authorization')) return { status: 404, code: 'not_found' };
      const members = ['Show my pencil sketch to Lina.', 'Compare my notes from the school visit.'].map(
        (note, index) => ({ ...first, id: previous.slice(0, -1) + (8 + index), note }),
      );
      return { status: 200, members, next: null };
    },
  },
  { method: 'GET', path: base, story: () => visit && { status: 200, collection: source() } },
  { method: 'GET', path: base + '/members', story: () => visit && { status: 200, members: current(), next: null } },
  {
    method: 'POST',
    path: base + '/copy-preview',
    story: async ({ request }) => {
      if (!visit) return;
      const body = (await request.json()) as Copy & { sourceRevision: number };
      if (body.notes || !request.headers.has('authorization')) return { status: 400, code: 'invalid_request' };
      const members = current()
        .filter((row) => body.memberIds.includes(row.id))
        .map(({ id, subjectId }) => ({ id, target: { family: 'subject', id: subjectId }, subjectId }));
      if (body.sourceRevision !== source().revision || members.length !== body.memberIds.length)
        return { status: 409, code: 'conflict' };
      return { status: 200, source: source(), members, previewSha256: 'a'.repeat(64) };
    },
  },
  {
    method: 'POST',
    path: '/v1/collections',
    story: async ({ request }) => {
      if (!visit) return;
      const body = (await request.json()) as {
        title: string;
        copy: Copy & { sourceCollectionId: string; sourceRevision: number };
      };
      if (body.copy?.sourceCollectionId !== guide.id) return;
      if (!visit.revised && (visit.scenario === 'changed' || visit.scenario === 'withdrawn')) visit.revised = true;
      if (body.copy.sourceRevision !== source().revision) return { status: 409, code: 'conflict' };
      const receipt = JSON.stringify([request.headers.get('idempotency-key'), body]);
      if (visit.receipt && visit.receipt !== receipt) return { status: 409, code: 'conflict' };
      visit.receipt = receipt;
      const interrupted = visit.scenario === 'interrupted' && !visit.created;
      visit.created ??= body;
      return interrupted ? { status: 503, code: 'unavailable' } : { status: 201, collection: saved() };
    },
  },
  {
    method: 'GET',
    path: '/v1/collections/' + destination,
    story: ({ request }) =>
      visit?.created &&
      (request.headers.has('authorization')
        ? { status: 200, collection: saved() }
        : { status: 404, code: 'not_found' }),
  },
  {
    method: 'GET',
    path: '/v1/collections/' + destination + '/members',
    story: ({ request }) => {
      if (!request.headers.has('authorization')) return { status: 404, code: 'not_found' };
      const copy = visit?.created?.copy;
      if (!copy) return;
      return {
        status: 200,
        next: null,
        members: copy.memberIds.map((id, i) => ({
          ...first,
          id: destination.slice(0, -1) + (i + 3),
          note: copy.notes?.find((note) => note.memberId === id)?.note ?? null,
        })),
      };
    },
  },
];
