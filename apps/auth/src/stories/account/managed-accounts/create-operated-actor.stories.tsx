import { useState } from 'react';
import { CreationFixture, operatorLink, confirm } from './creation-fixture';
import {
  Link,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { Route } from '../../../routes/automated.new';
import { button, waitFor } from '../../support/auth-story';
import { m } from '../../../paraglide/messages.js';

export default {
  title: 'Account/Managed Accounts/Create Operated Actor',
  id: 'pages-account-create-operated-actor',
};
export const Entry = {
  render: () => <CreationFixture mode="entry" />,
};

export const Review = { render: () => <CreationFixture mode="review" /> };
export const AuthenticationNeeded = { render: () => <CreationFixture mode="authentication-needed" /> };
export const Refused = { render: () => <CreationFixture mode="refused" /> };
export const Unavailable = { render: () => <CreationFixture mode="offline" /> };
export const Result = {
  render: () => <CreationFixture mode="result" />,
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => confirm(canvasElement),
};
export const PublishingKey = {
  render: () => <CreationFixture mode="result" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await confirm(canvasElement);
    const trigger = await waitFor(() => button(canvasElement, m.auth_publisher_title()));
    trigger.click();
    await waitFor(() => document.getElementById('publisher-key'));
  },
};
export const LostResponse = {
  render: () => <CreationFixture mode="lost" />,
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => confirm(canvasElement),
};
export const FromManagedOrganization = { render: () => <DeparturePage linked /> };

function DeparturePage({ linked = false }: { linked?: boolean }) {
  const [router] = useState(() => {
    const root = createRootRoute();
    const Page = Route.options.component!;
    const create = createRoute({
      getParentRoute: () => root,
      path: '/automated/new',
      component: () => (
        <>
          <Page />
          {!linked && (
            <Link to="/security" data-story-depart>
              {m.auth_security_heading()}
            </Link>
          )}
        </>
      ),
    });
    const destination = createRoute({
      getParentRoute: () => root,
      path: '/security',
      component: () => <h1>{m.auth_security_heading()}</h1>,
    });
    return createRouter({
      history: createMemoryHistory({ initialEntries: [linked ? operatorLink : '/automated/new'] }),
      routeTree: root.addChildren([create, destination]),
    });
  });
  return (
    <CreationFixture mode={linked ? 'entry' : 'review'}>
      <RouterProvider router={router} />
    </CreationFixture>
  );
}

export const DepartureChoice = {
  render: () => <DeparturePage />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const confirmation = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#automated-confirm'));
    confirmation.click();
    const link = canvasElement.querySelector<HTMLAnchorElement>('[data-story-depart]')!;
    link.focus();
    link.click();
    const stay = await waitFor(() => canvasElement.querySelector<HTMLButtonElement>('dialog[open] [data-stay]'));
    if (stay !== canvasElement.ownerDocument.activeElement) throw new Error('Departure must focus Stay');
  },
};
