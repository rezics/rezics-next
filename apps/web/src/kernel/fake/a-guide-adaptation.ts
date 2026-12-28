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
const scheduled = (row: typeof first) => ({ ...row, note: '[readalong 2027-01-12] Chapter 2\n' + row.note });
export const preparationPath = guidePath + '/members/' + second.id;
type ReturnScenario = 'prepared' | 'hidden' | 'month' | 'access' | 'empty' | 'later' | 'lost' | 'revised' | 'private';
type Scenario = ReturnScenario | 'preparation' | 'previous' | 'changed' | 'withdrawn' | 'interrupted' | 'ready';
type Copy = { memberIds: string[]; notes?: { memberId: string; note: string }[] };
let visit:
  | {
      scenario: Scenario;
      revised: boolean;
      receipt?: string;
      compareReads?: number;
      created?: { title: string; copy: Copy };
    }
  | undefined;
export function prepareAdaptation(scenario: Scenario) {
  return () => {
    visit = { scenario, revised: scenario === 'previous' };
    return () => {
      visit = undefined;
    };
  };
}
export const returnsToPlan = (scenario: Scenario) =>
  !['preparation', 'changed', 'withdrawn', 'interrupted', 'ready'].includes(scenario);
const extra = {
  ...first,
  id: '01a17a3b-6e78-73b5-9efd-f4cc070cc9eb',
  note: 'Which drawing would you give the narrator today?',
};
const savedQuestions = [
  'Show my pencil sketch to Lina.',
  'What does Lina see inside my box?',
  'Ask about the final journey.',
];
const current = () => {
  if (visit?.scenario === 'preparation') return [scheduled(first), scheduled(second)];
  if (visit?.scenario === 'prepared' || visit?.scenario === 'hidden')
    return [scheduled(replacement), extra, scheduled(first)];
  return visit?.scenario === 'empty'
    ? []
    : visit && returnsToPlan(visit.scenario) && visit.scenario !== 'previous'
      ? visit.revised
        ? [first, extra]
        : [replacement, extra, first]
      : visit?.revised
        ? [replacement, ...(visit.scenario === 'withdrawn' ? [] : [first])]
        : [first, second];
};
const source = () => ({
  ...guide,
  revision:
    visit?.scenario === 'preparation'
      ? 3
      : visit && returnsToPlan(visit.scenario) && visit.scenario !== 'previous'
        ? visit.revised
          ? 9
          : 8
        : visit?.revised
          ? 2
          : 1,
  memberCount: current().length,
});
function compare(request: Request, copy?: Copy) {
  const query = new URL(request.url).searchParams;
  const link = { id: guide.id, title: guide.title, canReview: true };
  if (visit?.scenario === 'private') return;
  if (!visit || !query.has('reviewCopy')) return link;
  visit.compareReads = (visit.compareReads ?? 0) + 1;
  if (visit.scenario === 'hidden' && visit.compareReads >= 3) return;
  if (visit.scenario === 'access' && visit.compareReads === 1) return;
  const ids = copy?.memberIds ?? [first.id, second.id, exactCollectionShare.absentId];
  const page = current();
  const more = visit.scenario === 'later' && !query.has('reviewCursor');
  const readings = ids.map((id, index) => ({
    current: page.find((item) => item.id === id) ?? null,
    personalNote: copy ? (copy.notes?.find((note) => note.memberId === id)?.note ?? null) : savedQuestions[index],
    position: index + 1,
    inPlan: true,
    noteChanged: !copy && id === second.id && !visit?.revised,
  }));
  const rank = (item: (typeof readings)[number]) =>
    item.current ? page.findIndex((row) => row.id === item.current?.id) : page.length;
  readings.sort((a, b) => rank(a) - rank(b));
  return {
    ...link,
    review: {
      copiedRevision: copy ? source().revision : 3,
      currentRevision: source().revision,
      readings,
      others: more ? [] : page.filter((row) => !ids.includes(row.id)),
      next: more ? 'guide-page-two' : null,
    },
  };
}
const saved = (request?: Request) =>
  visit?.created && {
    ...guide,
    id: destination,
    title: visit.created.title,
    description: null,
    curatorAccountId: student,
    curator: { id: student, handle: 'jonas', displayName: 'Jonas Lind' },
    visibility: 'private',
    memberCount: visit.created.copy.memberIds.length,
    ...(request ? { copiedFrom: compare(request, visit.created.copy) } : {}),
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
    path: '/v1' + preparationPath,
    story: () =>
      visit?.scenario === 'preparation' ? { status: 200, collection: source(), member: scheduled(second) } : undefined,
  },
  {
    method: 'GET',
    path: '/v1' + previousPath,
    story: ({ request }) => {
      if (!visit || !returnsToPlan(visit.scenario)) return;
      return request.headers.has('authorization')
        ? {
            status: 200,
            collection:
              visit.scenario === 'previous'
                ? earlier
                : {
                    ...earlier,
                    revision: 5,
                    memberCount: 3,
                    copiedFrom: compare(request),
                  },
          }
        : { status: 404, code: 'not_found' };
    },
  },
  {
    method: 'GET',
    path: '/v1' + previousPath + '/members',
    story: ({ request }) => {
      if (!visit || !returnsToPlan(visit.scenario)) return;
      if (!request.headers.has('authorization')) return { status: 404, code: 'not_found' };
      const members = (
        visit.scenario === 'previous'
          ? ['Show my pencil sketch to Lina.', 'Compare my notes from the school visit.']
          : savedQuestions
      ).map((note, index) => ({ ...first, id: previous.slice(0, -1) + (8 + index).toString(16), note }));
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
      if (
        !visit.revised &&
        (visit.scenario === 'changed' || visit.scenario === 'withdrawn' || visit.scenario === 'revised')
      )
        visit.revised = true;
      if (body.copy.sourceRevision !== source().revision) return { status: 409, code: 'conflict' };
      const receipt = JSON.stringify([request.headers.get('idempotency-key'), body]);
      if (visit.receipt && visit.receipt !== receipt) return { status: 409, code: 'conflict' };
      visit.receipt = receipt;
      const interrupted = (visit.scenario === 'interrupted' || visit.scenario === 'lost') && !visit.created;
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
        ? { status: 200, collection: saved(request) }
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
