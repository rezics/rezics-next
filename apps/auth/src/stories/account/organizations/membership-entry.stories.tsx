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
import { membershipProfile } from '../../../organization-membership';
import { m } from '../../../paraglide/messages.js';
import { Route } from '../../../routes/organizations.members';
import { authLocale, button, reviewParameters, waitFor } from '../../support/auth-story';
import { preparePrivateAuthStoryRequest } from '../../support/private-auth-request';

const organizationId = '00000000-0000-4000-8000-000000002101';
const viewerId = '00000000-0000-4000-8000-000000002102';
const firstMember = '00000000-0000-4000-8000-000000002103';
const nextMember = '00000000-0000-4000-8000-000000002104';
const reservationId = '00000000-0000-4000-8000-000000002105';
const firstName = 'Morgan Finch';
const nextName = 'Casey Vale';
const nextCursor = 'organization/story+next=';
const entry = `/organizations/members?organizationId=${organizationId}`;
const commandStorage = 'rezics.organization-membership.command';

type Observation = { addresses: (string | undefined)[]; reviews: string[]; writes: number };
const observations = new WeakMap<Element, Observation>();

function installRoster(role: 'owner' | 'member', observation: Observation) {
  const profile = membershipProfile();
  if (!profile) throw new Error('The organization management client must be installed.');
  const origin = window.location.origin;
  const releaseRequest = preparePrivateAuthStoryRequest(entry);
  const previousCommand = window.sessionStorage.getItem(commandStorage);
  window.sessionStorage.removeItem(commandStorage);

  const previous = globalThis.fetch;
  const handle = async (...[input, init]: Parameters<typeof fetch>) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (url.origin !== origin) return previous(input, init);
    if (url.pathname === '/session' && method === 'GET') {
      return Response.json({ account_id: viewerId, client_id: profile.client_id, scope: profile.scope });
    }
    if (url.pathname.startsWith('/account-operations/') && method === 'POST') {
      observation.writes++;
      return new Response(null, { status: 403 });
    }
    if (!url.pathname.startsWith('/account-management/organizations/') || method !== 'POST')
      return previous(input, init);

    const request = new Request(input instanceof Request ? input : url, init);
    const payload = (await request.json()) as { organizationId?: string; memberAccountId?: string; cursor?: string };
    if (payload.organizationId !== organizationId) return new Response(null, { status: 403 });
    if (url.pathname === '/account-management/organizations/page') {
      if (payload.cursor !== undefined && payload.cursor !== nextCursor) return new Response(null, { status: 400 });
      observation.addresses.push(payload.cursor);
      const next = payload.cursor === nextCursor;
      const id = next ? nextMember : firstMember;
      const action = role === 'owner' ? 'allowed' : 'unavailable';
      return Response.json({
        organizationId,
        viewer: { accountId: viewerId, role, leave: role === 'owner' ? 'last-owner' : 'allowed' },
        members: {
          state: 'ready',
          items: [
            {
              accountId: id,
              account: { id, kind: 'actor', displayName: next ? nextName : firstName, handle: null },
              role: 'member',
              actions: { changeRole: action, remove: action },
            },
          ],
          next: next ? null : nextCursor,
        },
      });
    }
    if (url.pathname === '/account-management/organizations/member' && role === 'owner') {
      const target = payload.memberAccountId;
      if (target !== firstMember && target !== nextMember) return new Response(null, { status: 404 });
      observation.reviews.push(target);
      return Response.json({ organizationId, memberAccountId: target, membership: { role: 'member', reservationId } });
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

function RosterEntry({ role }: { role: 'owner' | 'member' }) {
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
      component: Route.options.component!,
    });
    return createRouter({
      history: createMemoryHistory({ initialEntries: [entry] }),
      routeTree: root.addChildren([members]),
    });
  });
  useLayoutEffect(() => {
    const element = frame.current!;
    const observation: Observation = { addresses: [], reviews: [], writes: 0 };
    const release = installRoster(role, observation);
    observations.set(element, observation);
    setMounted(true);
    return () => {
      release();
      observations.delete(element);
    };
  }, [role]);
  return (
    <div ref={frame} data-organization-roster-fixture>
      {mounted ? <RouterProvider router={router} /> : null}
    </div>
  );
}

export default {
  title: 'Account/Organizations/Membership Page',
  id: 'pages-account-organization-membership-entry',
  parameters: { ...reviewParameters, docs: { story: { inline: false } } },
  decorators: [authLocale],
};

type Interaction = { canvasElement: HTMLElement };

function observed(canvas: HTMLElement): Observation {
  const element = canvas.querySelector('[data-organization-roster-fixture]');
  const observation = element && observations.get(element);
  if (!observation) throw new Error('Organization membership fixture did not mount.');
  return observation;
}

export const OwnerRoster = {
  render: () => <RosterEntry role="owner" />,
  play: async ({ canvasElement }: Interaction) => {
    await waitFor(() => canvasElement.textContent?.includes(firstName));
    await waitFor(() => button(canvasElement, m.auth_members_change_role())?.disabled === false);
  },
};

export const RestrictedRoster = {
  render: () => <RosterEntry role="member" />,
  play: async ({ canvasElement }: Interaction) => {
    await waitFor(() => canvasElement.textContent?.includes(firstName));
    if (button(canvasElement, m.auth_members_change_role()) || button(canvasElement, m.auth_members_remove()))
      throw new Error('A member must not receive owner controls.');
  },
};

export const ReviewSelectedMember = {
  tags: ['!dev'],
  render: () => <RosterEntry role="owner" />,
  play: async ({ canvasElement }: Interaction) => {
    const forward = await waitFor(() => button(canvasElement, m.auth_inventory_next()));
    forward.click();
    await waitFor(
      () => canvasElement.textContent?.includes(nextName) && !canvasElement.textContent.includes(firstName),
    );
    const change = await waitFor(() => button(canvasElement, m.auth_members_change_role()));
    change.click();
    const confirmation = await waitFor(() => canvasElement.querySelector('#membership-confirmation'));
    const submit = await waitFor(() => button(canvasElement, m.auth_members_submit()));
    const observation = observed(canvasElement);
    if (
      confirmation.textContent !== m.auth_members_confirm_heading() ||
      !submit.disabled ||
      observation.addresses.length !== 2 ||
      observation.addresses[1] !== nextCursor ||
      observation.reviews.length !== 1 ||
      observation.reviews[0] !== nextMember ||
      observation.writes !== 0
    )
      throw new Error('Review must bind the exact page and member before any write can be sent.');
  },
};
