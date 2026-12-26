import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { AuthShell } from '../../../frame';
import { MembershipReview } from '../../../organization-members-page';
import type { MembershipHistory } from '../../../organization-membership-return';
import { membershipProfile, saveMembershipCommand, newMembershipCommand } from '../../../organization-membership';
import { Route } from '../../../routes/organizations.members';
import { preparePrivateAuthStoryRequest } from '../../support/private-auth-request';

const organizationId = '20000000-0000-7000-8000-000000000002';
const viewerId = '10000000-0000-7000-8000-000000000001';
const firstMember = '00000000-0000-4000-8000-000000002103';
export const nextMember = '00000000-0000-4000-8000-000000002104';
const reservationId = '00000000-0000-4000-8000-000000002105';
export const firstName = 'Morgan Finch';
export const nextName = 'Casey Vale';
export const nextCursor = 'organization/story+next=';
const lastCursor = 'organization/story+last=';
const entry = `/organizations/members?organizationId=${organizationId}`;
const commandStorage = 'rezics.organization-membership.command';

type Observation = { addresses: (string | undefined)[]; reviews: string[]; writes: number };
const observations = new WeakMap<Element, Observation>();

const archive = '00000000-0000-4000-8000-000000002106';
const missing = '00000000-0000-4000-8000-000000002107';
const unnamed = '00000000-0000-4000-8000-000000002108';
function member(id: string, handle: string | null) {
  return {
    accountId: id,
    account: handle ? { id, kind: 'actor', displayName: firstName, handle } : null,
    role: 'member',
    actions: { changeRole: 'allowed', remove: 'allowed' },
  };
}
export const sameNameMembers = ['00000000-0000-4000-8a00-000000002200', '00000000-0000-4000-8b00-000000002200'];
const moreMembers = [
  'Elena Park',
  'Elena Park',
  'June Santos',
  'Arun Bose',
  'May Chen',
  'Noor Ali',
  'Micah Webb',
  'Alice Wood',
  'Bea Tran',
  'Mira Silva',
  'Ruth Hall',
  'Joel Lane',
  'Ren Ito',
  'Sam Cole',
].map((displayName, index) => {
  const id = sameNameMembers[index] ?? '00000000-0000-4000-8000-0000000022' + String(index).padStart(2, '0');
  return { ...member(id, null), account: { id, kind: 'actor', displayName, handle: null } };
});
const lastOwner = {
  accountId: viewerId,
  account: { id: viewerId, kind: 'actor', displayName: 'Ari Owner', handle: 'owner' },
  role: 'owner',
  actions: { changeRole: 'last-owner', remove: 'last-owner' },
};
const similarMembers = [
  lastOwner,
  member(firstMember, 'morgan'),
  member(archive, 'morgan-archive'),
  member(missing, null),
  { ...member(unnamed, null), actions: { changeRole: 'unavailable', remove: 'unavailable' } },
  member('00000000-0000-4000-8000-000000002109', 'morgan-international-editorial-board-and-community-coordination'),
  ...moreMembers,
];

type Scenario =
  | 'ordinary'
  | 'similar'
  | 'coOwner'
  | 'noLeave'
  | 'lost'
  | 'failedPrevious'
  | 'empty'
  | 'unavailable'
  | 'denied'
  | 'offline';
type Role = 'owner' | 'member';
function installRoster(role: Role, observation: Observation, scenario: Scenario) {
  const similar = scenario === 'similar';
  const coOwner = scenario === 'coOwner';
  const action = role === 'owner' ? 'allowed' : 'unavailable';
  function row(id: string, displayName: string, handle: string) {
    return {
      accountId: id,
      account: { id, kind: 'actor', displayName, handle },
      role: coOwner ? 'owner' : 'member',
      actions: { changeRole: action, remove: action },
    };
  }
  const first = [...(role === 'owner' && !coOwner ? [lastOwner] : []), row(firstMember, firstName, 'morgan')];
  const items = similar ? similarMembers : scenario === 'empty' ? [] : first;
  const middle = [row(nextMember, nextName, 'casey')];
  const last = [row('00000000-0000-4000-8000-000000002110', 'Yuna Park', 'yuna')];
  const pages = new Map([
    [undefined, { items, next: nextCursor }],
    [nextCursor, { items: middle, next: lastCursor }],
    [lastCursor, { items: last, next: null }],
  ]);
  const profile = membershipProfile();
  if (!profile) throw new Error('The organization management client must be installed.');
  const origin = window.location.origin;
  const releaseRequest = preparePrivateAuthStoryRequest(entry);
  const previousCommand = window.sessionStorage.getItem(commandStorage);
  window.sessionStorage.removeItem(commandStorage);

  if (scenario === 'lost') {
    saveMembershipCommand({
      ...newMembershipCommand(viewerId, {
        kind: 'membership',
        organizationId,
        memberAccountId: firstMember,
        role: 'owner',
        reservationId,
      }),
      unresolved: true,
      reference: 'story-membership',
    });
  }
  const previous = globalThis.fetch;
  const handle = async (...[input, init]: Parameters<typeof fetch>) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (url.origin !== origin) return previous(input, init);
    if (url.pathname === '/session' && method === 'GET') {
      return Response.json({ account_id: viewerId, client_id: profile.client_id, scope: profile.scope });
    }
    if (url.pathname === '/signin') return Response.json({ error: 'invalid_credentials' }, { status: 401 });
    if (url.pathname.startsWith('/account-operations/') && method === 'POST') {
      observation.writes++;
      return Response.json({ error: 'account_operation_denied', effect_status: 'not_applied' }, { status: 403 });
    }
    if (!url.pathname.startsWith('/account-management/organizations/') || method !== 'POST')
      return previous(input, init);

    const request = new Request(input instanceof Request ? input : url, init);
    const payload = (await request.json()) as { organizationId?: string; memberAccountId?: string; cursor?: string };
    if (payload.organizationId !== organizationId) return new Response(null, { status: 403 });
    if (url.pathname === '/account-management/organizations/page') {
      const page = pages.get(payload.cursor);
      if (!page) return Response.json({ error: 'invalid_cursor' }, { status: 400 });
      observation.addresses.push(payload.cursor);
      if (scenario === 'denied') return Response.json({ error: 'denied' }, { status: 403 });
      if (scenario === 'offline') return Response.json({ error: 'unavailable' }, { status: 503 });
      if (
        scenario === 'failedPrevious' &&
        payload.cursor === undefined &&
        observation.addresses.at(-2) === nextCursor
      ) {
        await new Promise((resolve) => setTimeout(resolve, 800));
        if (observation.addresses.length === 3) return Response.json({ error: 'conflict' }, { status: 409 });
      }
      return Response.json({
        organizationId,
        organization: { handle: 'north-pier', displayName: 'North Pier Press' },
        viewer: {
          accountId: viewerId,
          handle: role === 'owner' ? 'owner' : 'reader',
          role,
          leave: scenario === 'noLeave' ? 'unavailable' : role === 'owner' && !coOwner ? 'last-owner' : 'allowed',
        },
        members:
          (scenario === 'noLeave' || scenario === 'unavailable') && observation.addresses.length === 1
            ? { state: 'unavailable' }
            : { state: 'ready', ...page },
      });
    }
    if (url.pathname === '/account-management/organizations/member') {
      const target = payload.memberAccountId ?? '';
      const available =
        role === 'member'
          ? target === viewerId
          : [...items, ...middle, ...last].some(
              (row) => row.accountId === target && row.actions.changeRole === 'allowed',
            );
      if (!available) return new Response(null, { status: 404 });
      observation.reviews.push(target);
      return Response.json({
        organizationId,
        memberAccountId: target,
        membership: { role: coOwner ? 'owner' : 'member', reservationId },
      });
    }
    return new Response(null, { status: 403 });
  };
  const receive = Object.assign(handle, { preconnect: previous.preconnect });
  globalThis.fetch = receive;
  return () => {
    if (globalThis.fetch === receive) globalThis.fetch = previous;
    if (previousCommand === null) window.sessionStorage.removeItem(commandStorage);
    else window.sessionStorage.setItem(commandStorage, previousCommand);
    releaseRequest();
  };
}

export function RosterEntry({
  role,
  scenario = 'ordinary',
  history,
}: {
  role: Role;
  scenario?: Scenario;
  history?: MembershipHistory;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [router] = useState(() => {
    const root = createRootRoute({
      component: () => (
        <AuthShell>
          <Outlet />
        </AuthShell>
      ),
    });
    const members = createRoute({
      getParentRoute: () => root,
      path: '/organizations/members',
      validateSearch: Route.options.validateSearch!,
      component: history
        ? () => <MembershipReview organizationId={organizationId} initialHistory={history} />
        : Route.options.component!,
    });
    return createRouter({
      history: createMemoryHistory({ initialEntries: [entry] }),
      routeTree: root.addChildren([members]),
    });
  });
  useLayoutEffect(() => {
    const element = frame.current!;
    const observation: Observation = { addresses: [], reviews: [], writes: 0 };
    const release = installRoster(role, observation, scenario);
    observations.set(element, observation);
    setMounted(true);
    return () => {
      release();
      observations.delete(element);
    };
  }, [role, scenario]);
  return (
    <div ref={frame} data-organization-roster-fixture>
      {mounted ? <RouterProvider router={router} /> : null}
    </div>
  );
}

export function observed(canvas: HTMLElement): Observation {
  const element = canvas.querySelector('[data-organization-roster-fixture]');
  const observation = element && observations.get(element);
  if (!observation) throw new Error('Organization membership fixture did not mount.');
  return observation;
}
