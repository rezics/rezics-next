import { operatorOpeningFragment } from '@rezics/auth-contract';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { observeLocaleComponent } from '../../../locale-observation';
import { AuthShell } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
import { Route } from '../../../routes/automated.open';
import { button, fill, waitFor } from '../../support/auth-story';
import {
  installOpeningFixture,
  managedSelection,
  openingIdentity,
  type OpeningMode,
  type OpeningObservation,
} from './opening-fixture';

const observations = new WeakMap<Element, OpeningObservation>();

function OpeningEntry({ mode = 'open' }: { mode?: OpeningMode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [installed, setInstalled] = useState(false);
  const [router] = useState(() => {
    const root = createRootRoute({
      component: () => (
        <AuthShell>
          <Outlet />
        </AuthShell>
      ),
    });
    const opening = createRoute({
      getParentRoute: () => root,
      path: '/automated/open',
      component: observeLocaleComponent(Route.options.component!),
    });
    const home = createRoute({
      getParentRoute: () => root,
      path: '/',
      component: () => <h1>{m.auth_home_heading()}</h1>,
    });
    const fragment =
      mode === 'ordinary' ? operatorOpeningFragment(managedSelection.subject, managedSelection.operator) : '';
    return createRouter({
      history: createMemoryHistory({ initialEntries: ['/automated/open' + fragment] }),
      routeTree: root.addChildren([opening, home]),
    });
  });
  useLayoutEffect(() => {
    const element = frame.current!;
    const observation: OpeningObservation = {
      sessionReads: 0,
      reviewedSelection: [],
      approvedSelection: [],
      issuanceRequests: 0,
    };
    observations.set(element, observation);
    const release = installOpeningFixture(observation, mode);
    setInstalled(true);
    return () => {
      release();
      observations.delete(element);
    };
  }, [mode]);

  return (
    <div ref={frame} data-opening-fixture>
      {installed ? <RouterProvider router={router} /> : null}
    </div>
  );
}

export default {
  title: 'Account/Managed Accounts/Open Operated Session',
  id: 'pages-account-operator-opening',
  parameters: {
    docs: {
      story: { inline: false },
      description: {
        component: 'Review an operated session opening with synthetic current identity and issuer advice.',
      },
    },
  },
};

type Interaction = { canvasElement: HTMLElement };

function observed(canvas: HTMLElement) {
  const element = canvas.querySelector('[data-opening-fixture]');
  const observation = element && observations.get(element);
  if (!observation) throw new Error('The opening fixture did not mount.');
  return observation;
}

function assertNoOpeningCommands(canvas: HTMLElement) {
  const { approvedSelection, issuanceRequests } = observed(canvas);
  if (approvedSelection.length || issuanceRequests)
    throw new Error('The private review must not request approval or session issuance.');
}

function ready(canvas: HTMLElement) {
  return waitFor(() => {
    const review = button(canvas, m.auth_opening_review());
    return review && !review.disabled && review;
  });
}

async function reviewSelection(canvas: HTMLElement) {
  const review = await ready(canvas);
  canvas.querySelector<HTMLElement>('details > summary')?.click();
  fill(await waitFor(() => canvas.querySelector<HTMLInputElement>('#opening-subject')), openingIdentity.subject);
  fill(await waitFor(() => canvas.querySelector<HTMLInputElement>('#opening-operator')), openingIdentity.operator);
  review.click();
}

async function privateConfirmation(
  canvas: HTMLElement,
  identities = [openingIdentity.human, openingIdentity.subject, openingIdentity.operator],
) {
  await waitFor(() => canvas.querySelector('#opening-confirmation'));
  const rows = [...canvas.querySelectorAll('form[action="/operator-sessions/open"] dl dd')];
  if (rows.length !== identities.length || !identities.every((id, index) => rows[index]?.textContent?.includes(id)))
    throw new Error('The review must identify the exact human, operated actor and current operator.');
  if (
    !canvas.textContent?.includes(m.auth_opening_identity_undisclosed()) ||
    !canvas.textContent.includes(m.auth_opening_consequences()) ||
    canvas.textContent.includes(openingIdentity.reservation)
  )
    throw new Error('The review must disclose the consequences without showing the private relation identifier.');
  const confirm = await waitFor(() => canvas.querySelector<HTMLInputElement>('#opening-confirm'));
  const submit = await waitFor(() => button(canvas, m.auth_opening_submit()));
  if (confirm.checked || !submit.disabled) throw new Error('The transition must require explicit confirmation.');
  assertNoOpeningCommands(canvas);
  return { confirm, submit };
}

export const Ready = {
  render: () => <OpeningEntry />,
  parameters: {
    docs: {
      description: {
        story: `Operated account ID: ${openingIdentity.subject}. Operator account ID: ${openingIdentity.operator}.`,
      },
    },
  },
  play: async ({ canvasElement }: Interaction) => {
    await ready(canvasElement);
    if (!observed(canvasElement).sessionReads || observed(canvasElement).reviewedSelection.length)
      throw new Error('The entry must observe the current human session before reading any selection.');
    assertNoOpeningCommands(canvasElement);
  },
};

export const FromManagedAccounts = {
  render: () => <OpeningEntry mode="ordinary" />,
};

export const AfterHumanSignIn = {
  render: () => <OpeningEntry mode="returned" />,
};

export const ConfirmedSwitch = {
  render: () => <OpeningEntry mode="returned" />,
  play: async ({ canvasElement }: Interaction) => {
    const { confirm, submit } = await privateConfirmation(canvasElement, [
      managedSelection.operator,
      managedSelection.subject,
    ]);
    confirm.click();
    await waitFor(() => !submit.disabled);
    submit.click();
    await waitFor(() => canvasElement.querySelector('#opening-safe-exit'));
    const result = canvasElement.textContent ?? '';
    if (
      !result.includes(m.auth_opening_response_note()) ||
      !button(canvasElement, managedSelection.subject) ||
      result.includes(managedSelection.operator) ||
      !result.includes(m.auth_opening_operator_auth()) ||
      !result.includes(m.auth_opening_manage_request()) ||
      !result.includes('account:manage') ||
      !result.includes(m.auth_opening_limits())
    )
      throw new Error('Show the current software account and its own session access after the switch.');
  },
};

export const PrivateReview = {
  render: () => <OpeningEntry />,
  play: async ({ canvasElement }: Interaction) => {
    await reviewSelection(canvasElement);
    await privateConfirmation(canvasElement);
  },
};

export const ReviewRetry = {
  render: () => <OpeningEntry mode="retry" />,
  play: async ({ canvasElement }: Interaction) => {
    await reviewSelection(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_opening_unavailable()));
    if (button(canvasElement, m.auth_opening_submit()))
      throw new Error('Unavailable advice must withhold confirmation.');
    assertNoOpeningCommands(canvasElement);
    (await waitFor(() => button(canvasElement, m.auth_account_identity_retry()))).click();
    await privateConfirmation(canvasElement);
    const { reviewedSelection } = observed(canvasElement);
    if (reviewedSelection.length !== 2 || !reviewedSelection.every(Boolean))
      throw new Error('Review recovery must reread the same selected identities.');
  },
};

export const ApprovalRefused = {
  render: () => <OpeningEntry mode="refused" />,
  play: async ({ canvasElement }: Interaction) => {
    await reviewSelection(canvasElement);
    const { confirm, submit } = await privateConfirmation(canvasElement);
    confirm.click();
    await waitFor(() => !submit.disabled);
    assertNoOpeningCommands(canvasElement);
    submit.click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_opening_refused()));
    const { reviewedSelection, approvedSelection, issuanceRequests } = observed(canvasElement);
    if (
      reviewedSelection.length !== 2 ||
      !reviewedSelection.every(Boolean) ||
      approvedSelection.length !== 1 ||
      !approvedSelection[0] ||
      issuanceRequests
    )
      throw new Error(
        'Confirming must reread and request approval for the reviewed identities without issuing a refused session.',
      );
  },
};

async function loseOpening({ canvasElement }: Interaction) {
  await reviewSelection(canvasElement);
  const { confirm, submit } = await privateConfirmation(canvasElement);
  confirm.click();
  await waitFor(() => !submit.disabled);
  submit.click();
  return waitFor(() => button(canvasElement, m.auth_opening_readback()));
}

export const LostOpeningResponse = {
  render: () => <OpeningEntry mode="lost" />,
  play: async (context: Interaction) => {
    await loseOpening(context);
  },
};

export const CurrentSessionAfterLostResponse = {
  render: () => <OpeningEntry mode="lost" />,
  play: async (context: Interaction) => {
    (await loseOpening(context)).click();
    await waitFor(() => context.canvasElement.querySelector('#opening-current-state-heading'));
    if (observed(context.canvasElement).issuanceRequests !== 1) throw new Error('Readback repeated opening.');
    const result = context.canvasElement.textContent ?? '';
    if (
      !result.includes(m.auth_opening_readback_note()) ||
      result.includes(m.auth_opening_response_note()) ||
      result.includes(m.auth_opening_manage_request()) ||
      !result.includes(m.auth_permission_description_subject_read()) ||
      !result.includes('account:manage:extension') ||
      !result.includes('archive:review')
    )
      throw new Error('Show only the observed permissions and keep unfamiliar codes without confirming the opening.');
  },
};
