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
import { button, fill, waitFor } from '../../support/auth-story';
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

export const ChangeOperator = {
  render: () => <DeparturePage linked />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const handle = () => canvasElement.querySelector<HTMLInputElement>('#automated-handle');
    const confirmation = () => canvasElement.querySelector<HTMLInputElement>('#automated-confirm');
    const review = () => button(canvasElement, m.auth_automated_review())!.click();
    const input = await waitFor(handle);
    canvasElement.querySelector<HTMLElement>('[role="radio"]')!.click();
    fill(input, 'Atlas_Digest');
    review();
    (await waitFor(confirmation)).click();
    await waitFor(() => button(canvasElement, m.auth_automated_submit())?.disabled === false);
    button(canvasElement, m.auth_automated_change())!.click();
    const returned = await waitFor(handle);
    if (returned.value !== 'Atlas_Digest') throw new Error('The handle must keep its original spelling.');
    const [organization, personal] = canvasElement.querySelectorAll<HTMLElement>('[role="radio"]');
    if (organization?.getAttribute('aria-checked') !== 'true' || !personal)
      throw new Error('The selected organization must be retained.');
    personal.click();
    await waitFor(() => personal.getAttribute('aria-checked') === 'true');
    review();
    const corrected = await waitFor(confirmation);
    if (!canvasElement.textContent?.includes('@avery') || !canvasElement.textContent.includes('@atlas_digest'))
      throw new Error('The corrected review must pair the same handle with the personal operator.');
    if (corrected.checked || !button(canvasElement, m.auth_automated_submit())?.disabled)
      throw new Error('Changing the operator requires fresh confirmation.');
  },
};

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
