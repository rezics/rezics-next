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
import { m } from '../../../paraglide/messages.js';
import type { RecoveryPage } from '../../../recovery-page';
import { Route } from '../../../routes/step-up';
import { Route as RecoveryRoute } from '../../../routes/recovery';
import { recoveryStartAdvice, recoveryKeyResponse } from '../../support/recovery';
import { button, fill, readerAccount, waitFor } from '../../support/auth-story';

const sampleEmail = readerAccount.email;
const samplePassword = 'story-password';
const advice = {
  stage: 'step-up',
  viewer: { kind: 'signed-in', ...readerAccount },
  methods: { email: true, password: true, passkey: false },
  requirements: { email_max_length: 254, password_min_length: 8, password_max_length: 128 },
  continuation: 'authenticate-before-review',
  actions: { start: false, complete: false, authenticate: true },
} satisfies RecoveryPage;

type Scenario = 'passkey' | 'ready' | 'unavailable' | 'retry' | 'interrupted';
type Observation = { adviceReads: number; syntheticSubmissions: boolean[] };
const observations = new WeakMap<Element, Observation>();

function installStepUpResponses(scenario: Scenario, observation: Observation) {
  const previous = globalThis.fetch;
  const handle = async (...[input, init]: Parameters<typeof fetch>) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (url.origin !== window.location.origin || method !== 'POST') return previous(input, init);
    if (url.pathname === '/recovery/page') {
      const request = new Request(input instanceof Request ? input : url, init);
      const payload = (await request.json()) as { stage?: string };
      if (payload?.stage === 'start') return Response.json(recoveryStartAdvice);
      if (payload?.stage !== 'step-up') return Response.json({ error: 'invalid_request' }, { status: 400 });
      observation.adviceReads++;
      if (scenario === 'unavailable' || (scenario === 'retry' && observation.adviceReads === 1))
        return Response.json({ error: 'unavailable' }, { status: 503 });
      return Response.json(
        scenario === 'passkey' ? { ...advice, methods: { ...advice.methods, passkey: true } } : advice,
      );
    }
    if (url.pathname.startsWith('/recovery/passkey/')) return recoveryKeyResponse(url.pathname);
    if (url.pathname === '/recovery/start') return Response.json({ success: true });
    if (url.pathname === '/signin/passkey/options') return new Response(null, { status: 503 });
    if (url.pathname === '/signin') {
      const request = new Request(input instanceof Request ? input : url, init);
      const payload = (await request.json()) as { email?: string; password?: string };
      // Keep only the match result for play assertions. No submitted credentials leave the canvas.
      observation.syntheticSubmissions.push(payload?.email === sampleEmail && payload?.password === samplePassword);
      if (scenario === 'interrupted') throw new TypeError('The fixture withheld the acknowledgement.');
      return Response.json({ error: 'authentication_denied' }, { status: 401 });
    }
    return previous(input, init);
  };
  const receive = Object.assign(handle, { preconnect: previous.preconnect });
  globalThis.fetch = receive;
  return () => {
    if (globalThis.fetch === receive) globalThis.fetch = previous;
  };
}

function StepUpEntry({ scenario }: { scenario: Scenario }) {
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
    const stepUp = createRoute({ getParentRoute: () => root, path: '/step-up', component: Route.options.component! });
    const recovery = createRoute({
      getParentRoute: () => root,
      path: '/recovery',
      component: RecoveryRoute.options.component!,
    });
    return createRouter({
      history: createMemoryHistory({ initialEntries: ['/step-up'] }),
      routeTree: root.addChildren([stepUp, recovery]),
    });
  });
  useLayoutEffect(() => {
    const element = frame.current!;
    const observation: Observation = { adviceReads: 0, syntheticSubmissions: [] };
    observations.set(element, observation);
    const restore = installStepUpResponses(scenario, observation);
    setInstalled(true);
    return () => {
      restore();
      observations.delete(element);
    };
  }, [scenario]);
  return (
    <div ref={frame} data-step-up-fixture>
      {installed ? <RouterProvider router={router} /> : null}
    </div>
  );
}

export default {
  title: 'Account/Security/Step-up Page',
  id: 'pages-account-step-up',
  parameters: {
    docs: {
      description: {
        component: 'The installed identity confirmation page with synthetic private advice and password outcomes.',
      },
    },
  },
};

type Interaction = { canvasElement: HTMLElement };

function observed(canvas: HTMLElement): Observation {
  const element = canvas.querySelector('[data-step-up-fixture]');
  const observation = element && observations.get(element);
  if (!observation) throw new Error('Step-up fixture did not mount.');
  return observation;
}

function confirmation(canvas: HTMLElement) {
  return button(canvas, m.auth_step_up_heading());
}

function ready(canvas: HTMLElement) {
  return waitFor(() => {
    const submit = confirmation(canvas);
    return submit && !submit.disabled && submit;
  });
}

async function submitPassword(canvas: HTMLElement, notice: () => string, message: () => string): Promise<void> {
  const submit = await ready(canvas);
  const email = await waitFor(() => canvas.querySelector<HTMLInputElement>('input[name="email"]'));
  const password = await waitFor(() => canvas.querySelector<HTMLInputElement>('input[name="password"]'));
  fill(email, sampleEmail);
  fill(password, samplePassword);
  await waitFor(() => email.value === sampleEmail && password.value === samplePassword);
  submit.click();
  await waitFor(
    () =>
      canvas.textContent?.includes(notice()) &&
      canvas.querySelector('[role="alert"]')?.textContent?.includes(message()),
  );
  await waitFor(() => password.value === '' && !submit.disabled);
  const { syntheticSubmissions } = observed(canvas);
  if (syntheticSubmissions.length !== 1 || syntheticSubmissions[0] !== true)
    throw new Error('Expected exactly one submission with the synthetic credentials.');
}

export const PasskeyOptionsUnavailable = { render: () => <StepUpEntry scenario="passkey" /> };
export const DifferentAccount = {
  render: () => <StepUpEntry scenario="ready" />,
  play: async ({ canvasElement }: Interaction) => {
    (await waitFor(() => button(canvasElement, m.auth_step_up_use_email()))).click();
    const password = await waitFor(() => {
      const field = canvasElement.querySelector<HTMLInputElement>('#step-up-password');
      return field && field === document.activeElement && field;
    });
    if (canvasElement.querySelector<HTMLInputElement>('#step-up-email')?.value !== sampleEmail)
      throw new Error('The selected address must match the current private account.');
    fill(password, samplePassword);
    button(canvasElement, m.auth_security_show_password())!.click();
    await waitFor(() => password.type === 'text' && password.value === samplePassword);
    button(canvasElement, m.auth_login_switch_account())!.click();
    const email = await waitFor(() => {
      const field = canvasElement.querySelector<HTMLInputElement>('#step-up-email');
      return field && field === document.activeElement && field;
    });
    const cleared = canvasElement.querySelector<HTMLInputElement>('#step-up-password');
    if (email.value || cleared?.value || cleared?.type !== 'password' || password.value)
      throw new Error('Changing the account must clear both fields and hide the next password.');
    fill(email, 'reader@another.example.test');
    await waitFor(() => canvasElement.textContent?.includes(m.auth_step_up_replace()));
    if (observed(canvasElement).syntheticSubmissions.length) throw new Error('Changing the account sent a sign-in.');
  },
};
export const SignedIn = {
  render: () => <StepUpEntry scenario="ready" />,
  play: async ({ canvasElement }: Interaction) => {
    await ready(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_step_up_review_required()));
    if (observed(canvasElement).syntheticSubmissions.length !== 0)
      throw new Error('Inspecting the current advice must leave authentication unsent.');
  },
};

export const AdviceUnavailable = {
  render: () => <StepUpEntry scenario="unavailable" />,
  play: async ({ canvasElement }: Interaction) => {
    await waitFor(() =>
      canvasElement.querySelector('[role="alert"]')?.textContent?.includes(m.auth_failure_unavailable()),
    );
    if (
      canvasElement.querySelector('input[name="password"]') ||
      observed(canvasElement).syntheticSubmissions.length !== 0
    )
      throw new Error('Unavailable advice must withhold authentication.');
  },
};

export const AdviceRetry = {
  tags: ['!dev'],
  render: () => <StepUpEntry scenario="retry" />,
  play: async ({ canvasElement }: Interaction) => {
    const retry = await waitFor(() => button(canvasElement, m.auth_login_retry()));
    if (canvasElement.querySelector('input[name="password"]'))
      throw new Error('Wait for current advice before confirming.');
    const beforeRetry = observed(canvasElement).adviceReads;
    retry.click();
    await ready(canvasElement);
    const { adviceReads, syntheticSubmissions } = observed(canvasElement);
    if (adviceReads <= beforeRetry || syntheticSubmissions.length !== 0)
      throw new Error('Retry must read fresh advice without submitting credentials.');
  },
};

export const CredentialRefusal = {
  tags: ['!dev'],
  render: () => <StepUpEntry scenario="ready" />,
  play: async ({ canvasElement }: Interaction) =>
    submitPassword(canvasElement, m.auth_step_up_return_refused, m.auth_login_invalid_credentials),
};

export const InterruptedConfirmation = {
  tags: ['!dev'],
  render: () => <StepUpEntry scenario="interrupted" />,
  play: async ({ canvasElement }: Interaction) =>
    submitPassword(canvasElement, m.auth_step_up_return_unknown, m.auth_failure_unavailable),
};
