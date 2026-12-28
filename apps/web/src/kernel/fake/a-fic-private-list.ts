import type { FakeRoute } from '../fake-modules';
import recorded from '../recorded/library-collection.json';
import { ficSocial, ficPlacementResource } from './a-fic-community';
import { storyAccountId } from './identities';
import { withdrawClubAccess } from './realm-home-interface';

type Scenario = 'ready' | 'receipt' | 'audience' | 'empty' | 'revoked';
const id = (n: number) => '01a1a801-0000-7000-8000-' + String(51000 + n).padStart(12, '0');
const denied = { status: 404, code: 'not_found' };
const conflict = { status: 409, code: 'conflict' };
function occurrence(n: number, postId: string) {
  return {
    id: id(n),
    target: { family: 'post', id: postId },
    subjectId: null,
    note: null,
    addedAt: '2026-11-29T16:30:00.000Z',
  };
}
type Occurrence = ReturnType<typeof occurrence>;

function create(n: number, owner: string) {
  const members = [occurrence(n + 10, ficSocial.request)];
  return {
    collection: {
      ...recorded.collection,
      id: id(n),
      title: 'Weekend reading',
      description: null,
      visibility: 'private',
      membershipKind: 'curated',
      curatorAccountId: owner,
      memberCount: members.length,
    },
    members,
    receipts: new Map<string, { command: string; member: Occurrence }>(),
  };
}

let active: { owner: string; scenario: Scenario; lists: ReturnType<typeof create>[] } | undefined;
export function prepareFicLists(scenario: Scenario) {
  const owner = storyAccountId();
  const fixture = { owner, scenario, lists: scenario === 'empty' ? [] : [create(1, owner), create(2, owner)] };
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

function find(request: Request, collectionId: string) {
  if (!active || active.owner !== storyAccountId() || !request.headers.has('authorization')) return;
  return active.lists.find((row) => row.collection.id === collectionId);
}

const base = '^/v1/collections/([^/]+)';
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/collections',
    story: ({ request }) => {
      if (!active || !request.headers.has('authorization')) return;
      const q = new URL(request.url).searchParams;
      if (q.get('curatorAccountId') !== active.owner || q.get('ownerManagement') !== 'true') return;
      const title = q.get('title')?.toLowerCase();
      if (active.scenario === 'receipt' && !q.get('cursor') && !title)
        return { status: 200, collections: [recorded.collection], next: 'more-lists' };
      return {
        status: 200,
        next: null,
        collections: active.lists
          .map((row) => row.collection)
          .filter((row) => row.title.toLowerCase().startsWith(title ?? '')),
      };
    },
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (!active) return;
      const { resources } = (await request.clone().json()) as { resources: { type: string; id: string }[] };
      const row = resources[0];
      if (resources.length !== 1 || row?.type !== 'library.collection' || !find(request, row.id)) return;
      if (active.scenario === 'revoked') withdrawClubAccess();
      const viewerActions = [{ action: 'collection:update', operations: ['collection_member.create'] }];
      return { status: 200, resources: [{ ...row, viewerActions }] };
    },
  },
  {
    method: 'GET',
    path: new RegExp(base + '$'),
    story: ({ request, match }) => {
      const list = find(request, match![1]!);
      if (list) return { status: 200, collection: list.collection };
      if (active?.lists.some((row) => row.collection.id === match![1])) return denied;
    },
  },
  {
    method: 'GET',
    path: new RegExp(base + '/members$'),
    story: ({ request, match }) => {
      const list = find(request, match![1]!);
      if (!list) return;
      const members = list.members.map((row) => {
        const resource = ficPlacementResource(request, row.target.id);
        return { ...row, target: resource ? row.target : null, resource: resource ?? null };
      });
      return { status: 200, members, next: null };
    },
  },
  {
    method: 'POST',
    path: new RegExp(base + '/members$'),
    story: async ({ request, match }) => {
      const list = find(request, match![1]!);
      if (!list || !active) return;
      const key = request.headers.get('idempotency-key');
      const body = (await request.json()) as {
        target: { family: string; id: string };
        expectedVisibility: string;
        after?: null;
      };
      if (
        !key ||
        Object.keys(body).some((key) => !['target', 'expectedVisibility', 'after'].includes(key)) ||
        request.headers.has('if-match') ||
        body.target.family !== 'post' ||
        !ficPlacementResource(request, body.target.id)
      )
        return denied;
      const command = JSON.stringify(body);
      const replay = list.receipts.get(key);
      if (replay) return replay.command === command ? { status: 201, member: replay.member } : conflict;
      if (active.scenario === 'audience') {
        list.collection.visibility = 'public';
        active.scenario = 'ready';
      }
      if (body.expectedVisibility !== 'private' || list.collection.visibility !== 'private') return conflict;
      const member = occurrence(100 * (active.lists.indexOf(list) + 1) + list.members.length, body.target.id);
      if (body.after === null) list.members.unshift(member);
      else list.members.push(member);
      list.collection.revision++;
      list.collection.memberCount++;
      list.receipts.set(key, { command, member });
      if (active.scenario === 'receipt') {
        active.scenario = 'ready';
        return { status: 503, code: 'unavailable' };
      }
      return { status: 201, member };
    },
  },
];
