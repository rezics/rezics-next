import { DEVICE_AUTHORIZATION_SCOPES } from '@rezics/auth-contract';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { deviceLoginHref, deviceSwitchAccountHref } from '../../../device-verification';
import { AuthShell } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
import { Route } from '../../../routes/device';
import { button, fill, waitFor } from '../../support/auth-story';
import {
  accountLabel,
  deviceCode,
  installDeviceResponses,
  launcherName,
  type DeviceRequest,
  type DeviceScenario,
} from './device-authorization.fixture';

const observations = new WeakMap<Element, DeviceRequest[]>();

function DeviceEntry({ scenario }: { scenario: DeviceScenario }) {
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
    const device = createRoute({ getParentRoute: () => root, path: '/device', component: Route.options.component! });
    return createRouter({
      history: createMemoryHistory({ initialEntries: ['/device'] }),
      routeTree: root.addChildren([device]),
    });
  });
  useLayoutEffect(() => {
    const element = frame.current!;
    const requests: DeviceRequest[] = [];
    observations.set(element, requests);
    const restore = installDeviceResponses(scenario, requests);
    setInstalled(true);
    return () => {
      restore();
      observations.delete(element);
    };
  }, [scenario]);
  return (
    <div ref={frame} data-device-fixture>
      {installed ? <RouterProvider router={router} /> : null}
    </div>
  );
}

export default {
  title: 'Account/Security/Connect a Device',
  id: 'pages-account-device-authorization',
  parameters: {
    docs: {
      description: {
        component: 'The installed Auth device page with synthetic issuer responses for sign-in, review and decision.',
      },
    },
  },
};

type Interaction = { canvasElement: HTMLElement };

function expectRequests(canvas: HTMLElement, ...expected: DeviceRequest[]) {
  const mounted = canvas.querySelector('[data-device-fixture]');
  const requests = mounted && observations.get(mounted);
  if (!requests || requests.join(',') !== expected.join(',')) {
    throw new Error(`Unexpected device request sequence: ${requests?.join(',') ?? 'fixture missing'}`);
  }
}

function expectCodePrivate(canvas: HTMLElement) {
  const links = [...canvas.querySelectorAll('a[href]')];
  if (
    canvas.textContent?.includes(deviceCode) ||
    canvas.ownerDocument.defaultView?.location.href.includes(deviceCode) ||
    links.some((link) => link.getAttribute('href')?.includes(deviceCode))
  )
    throw new Error('The synthetic user code must not appear in page text or addresses.');
}

async function click(canvas: HTMLElement, name: string) {
  const control = await waitFor(() => {
    const match = button(canvas, name);
    return match && !match.disabled && match;
  });
  control.click();
}

function codeField(canvas: HTMLElement) {
  return waitFor(() => canvas.querySelector<HTMLInputElement>('#device-user-code'));
}

async function inspect(canvas: HTMLElement) {
  const input = await codeField(canvas);
  fill(input, deviceCode);
  await click(canvas, m.auth_consent_heading());
  return input;
}

async function confirmReview(canvas: HTMLElement) {
  const review = await waitFor(() => canvas.querySelector<HTMLHeadingElement>('#device-review-heading'));
  const scopes = [...canvas.querySelectorAll('li code')].map((scope) => scope.textContent);
  if (
    review.textContent !== m.auth_device_review({ client: launcherName }) ||
    !canvas.textContent?.includes(m.auth_login_current_account({ account: accountLabel })) ||
    scopes.join(',') !== DEVICE_AUTHORIZATION_SCOPES.join(',') ||
    canvas.querySelector('#device-user-code')
  )
    throw new Error(
      'Review must show the current account, registered REZICS Library app and exact scopes only after inspection.',
    );
  await waitFor(() => canvas.ownerDocument.activeElement === review);
  expectCodePrivate(canvas);
}

async function confirmOutcome(canvas: HTMLElement, text: string) {
  const status = await waitFor(() =>
    [...canvas.querySelectorAll('[role="status"]')].find((element) => element.textContent === text),
  );
  await waitFor(() => canvas.ownerDocument.activeElement === status);
  if (canvas.querySelector('#device-review-heading') || canvas.textContent?.includes(accountLabel))
    throw new Error('The outcome must retire the review.');
  expectCodePrivate(canvas);
}

export const SignedOut = {
  render: () => <DeviceEntry scenario="signed-out" />,
  play: async ({ canvasElement }: Interaction) => {
    await waitFor(() => canvasElement.querySelector(`a[href="${deviceLoginHref}"]`));
    if (canvasElement.querySelector('#device-user-code') || button(canvasElement, m.auth_consent_approve()))
      throw new Error('A signed-out viewer must receive only the fixed sign-in handoff.');
    expectRequests(canvasElement, 'viewer');
    expectCodePrivate(canvasElement);
  },
};

export const DeviceCode = {
  render: () => <DeviceEntry scenario="granted" />,
  parameters: { docs: { description: { story: 'Use the sample code BCDFG-HJKLM to review the Library request.' } } },
};

export const PersonalAgent = {
  render: () => <DeviceEntry scenario="agent" />,
  play: async ({ canvasElement }: Interaction) => {
    await inspect(canvasElement);
    await waitFor(() => canvasElement.querySelector('#device-review-heading'));
    expectRequests(canvasElement, 'viewer', 'inspect');
    expectCodePrivate(canvasElement);
  },
};

export const PrivateRatings = {
  name: 'Organize labels and compare personal ratings',
  render: () => <DeviceEntry scenario="comparison" />,
  play: PersonalAgent.play,
};

export const SharedVotes = {
  name: 'Allow a Library device to vote',
  render: () => <DeviceEntry scenario="voting" />,
  play: PersonalAgent.play,
};

export const GameDiagnostics = {
  name: 'Review game diagnostics and extension reports separately',
  render: () => <DeviceEntry scenario="diagnostics" />,
  play: async ({ canvasElement }: Interaction) => {
    await PersonalAgent.play({ canvasElement });
    const codes = [...canvasElement.querySelectorAll('li code')];
    for (const [scope, detail] of [
      ['launcher:observe', m.auth_device_launcher_observe_detail()],
      ['launcher:report', m.auth_device_launcher_report_detail()],
    ] as const) {
      const item = codes.find((code) => code.textContent === scope)?.closest('li');
      if (!item?.textContent?.includes(detail))
        throw new Error(`The compact review must explain ${scope} beside its own scope.`);
    }
  },
};

export const GrantedApproval = {
  render: () => <DeviceEntry scenario="granted" />,
  play: async ({ canvasElement }: Interaction) => {
    await codeField(canvasElement);
    expectRequests(canvasElement, 'viewer');
    const input = await inspect(canvasElement);
    await confirmReview(canvasElement);
    if (input.value !== '') throw new Error('The code must clear once a review is shown.');
    expectRequests(canvasElement, 'viewer', 'inspect');
    await click(canvasElement, m.auth_consent_approve());
    await confirmOutcome(canvasElement, m.auth_device_approved());
    expectRequests(canvasElement, 'viewer', 'inspect', 'approve');
  },
};

export const MissingGrant = {
  render: () => <DeviceEntry scenario="forbidden" />,
  play: async ({ canvasElement }: Interaction) => {
    const input = await inspect(canvasElement);
    await waitFor(() =>
      canvasElement.querySelector('[role="alert"]')?.textContent?.includes(m.auth_device_forbidden()),
    );
    if (
      input.value !== '' ||
      canvasElement.querySelector('#device-user-code, #device-review-heading') ||
      button(canvasElement, m.auth_consent_approve()) ||
      !canvasElement.querySelector(`a[href="${deviceSwitchAccountHref}"]`)
    )
      throw new Error('Missing grants must withhold the review and offer only a safe account switch.');
    expectRequests(canvasElement, 'viewer', 'inspect');
    expectCodePrivate(canvasElement);
  },
};

export const StaleReviewRecovery = {
  render: () => <DeviceEntry scenario="stale" />,
  play: async ({ canvasElement }: Interaction) => {
    await inspect(canvasElement);
    await confirmReview(canvasElement);
    await click(canvasElement, m.auth_consent_decline());
    await waitFor(() =>
      canvasElement.querySelector('[role="alert"]')?.textContent?.includes(m.auth_device_review_stale()),
    );
    const input = await codeField(canvasElement);
    if (input.value !== '' || canvasElement.querySelector('#device-review-heading'))
      throw new Error('A stale review must require fresh code entry.');
    expectRequests(canvasElement, 'viewer', 'inspect', 'deny');
    await inspect(canvasElement);
    await confirmReview(canvasElement);
    expectRequests(canvasElement, 'viewer', 'inspect', 'deny', 'inspect');
    await click(canvasElement, m.auth_consent_decline());
    await confirmOutcome(canvasElement, m.auth_device_denied());
    expectRequests(canvasElement, 'viewer', 'inspect', 'deny', 'inspect', 'deny');
  },
};
