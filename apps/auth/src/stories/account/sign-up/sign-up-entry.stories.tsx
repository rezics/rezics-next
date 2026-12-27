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
import { storyProductOrigin, storyWebsite, websiteQuery } from '../../support/website-entry';
import { RecoverySignInNavigation } from '../../../recovery-link';
import { rememberLink } from '../../../social';
import { Route } from '../../../routes/signup';
import { button, fill, waitFor } from '../../support/auth-story';
import {
  installSignupFixture,
  syntheticAccountId,
  syntheticSignup,
  type SignupObservation,
  type SignupScenario,
} from './route-fixture';

const observations = new WeakMap<Element, SignupObservation>();

function SignupEntry({ scenario, entry = '/signup' }: { scenario: SignupScenario; entry?: string }) {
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
    const signup = createRoute({
      getParentRoute: () => root,
      path: '/signup',
      component: observeLocaleComponent(Route.options.component!),
    });
    return createRouter({
      history: createMemoryHistory({ initialEntries: [entry] }),
      routeTree: root.addChildren([signup]),
    });
  });

  useLayoutEffect(() => {
    const element = frame.current!;
    const observation: SignupObservation = {
      signedIn: scenario === 'already-signed-in',
      adviceReads: 0,
      verificationReady: false,
      registrations: [],
      signIns: 0,
    };
    observations.set(element, observation);
    const release = installSignupFixture(scenario, observation);
    if (entry.endsWith('#link-github')) rememberLink({ provider: 'github', query: websiteQuery });
    setInstalled(true);
    return () => {
      release();
      if (entry.endsWith('#link-github')) window.sessionStorage.removeItem('auth.social.link');
      observations.delete(element);
    };
  }, [scenario, entry]);

  return (
    <div ref={frame} data-signup-fixture>
      <RecoverySignInNavigation value={storyWebsite}>
        {installed ? <RouterProvider router={router} /> : null}
      </RecoverySignInNavigation>
    </div>
  );
}

export default {
  title: 'Account/Sign Up/Sign-up Page',
  id: 'pages-account-sign-up',
  parameters: {
    docs: {
      story: { inline: false },
      description: {
        component: 'The installed sign-up route with synthetic issuer responses and a local verification provider.',
      },
    },
  },
};

type Interaction = { canvasElement: HTMLElement };

function observed(canvas: HTMLElement): SignupObservation {
  const element = canvas.querySelector('[data-signup-fixture]');
  const observation = element && observations.get(element);
  if (!observation) throw new Error('Signup fixture did not mount.');
  return observation;
}

const credential = (canvas: HTMLElement, name: string) =>
  waitFor(() => canvas.querySelector<HTMLInputElement>(`input[name="${name}"]`));

const createAccount = (canvas: HTMLElement) =>
  waitFor(() => canvas.querySelector<HTMLButtonElement>('#signup-form button[type=submit]'));

async function beginRegistration(canvas: HTMLElement) {
  (await waitFor(() => button(canvas, m.auth_kit_password()))).click();
  const submit = await createAccount(canvas);
  await waitFor(() => observed(canvas).verificationReady);
  const fields = await Promise.all([
    credential(canvas, 'handle'),
    credential(canvas, 'email'),
    credential(canvas, 'password'),
    credential(canvas, 'confirm'),
  ]);
  const inputs = [syntheticSignup.handle, syntheticSignup.email, syntheticSignup.password, syntheticSignup.password];
  fields.forEach((field, index) => fill(field, inputs[index]!));
  submit.click();
  await waitFor(() => observed(canvas).registrations.length === 1);
  if (!observed(canvas).registrations[0])
    throw new Error('The registration must carry the synthetic values and token.');
}

export const StandardForProvider = {
  render: () => <SignupEntry scenario="ready" entry={`/signup${websiteQuery}#link-github`} />,
};
export const Ready = {
  render: () => <SignupEntry scenario="ready" />,
  play: async ({ canvasElement }: Interaction) => {
    await createAccount(canvasElement);
    await waitFor(() => observed(canvasElement).verificationReady);
    const { adviceReads, registrations } = observed(canvasElement);
    if (adviceReads === 0 || registrations.length !== 0)
      throw new Error('The ready form must come from advice and leave registration unsent.');
  },
};

function checkWebsiteReturn(canvas: HTMLElement, loginLabel: string) {
  const links = [...canvas.querySelectorAll('main a')];
  const href = (label: string) => links.find((link) => link.textContent?.trim() === label)?.getAttribute('href');
  const state = new URLSearchParams(websiteQuery).get('state');
  if (
    href(loginLabel) !== `/login${websiteQuery}` ||
    href(m.auth_login_exit_website()) !== `${storyProductOrigin}/auth/callback?error=access_denied&state=${state}`
  )
    throw new Error('Keep the original request on login and only its denial and state on the Website exit.');
}

export const AlreadySignedIn = {
  render: () => <SignupEntry scenario="already-signed-in" entry={`/signup${websiteQuery}`} />,
  play: async ({ canvasElement }: Interaction) => {
    await waitFor(() => canvasElement.querySelector('h1')?.textContent === m.auth_signup_already_signed_in());
    checkWebsiteReturn(canvasElement, m.auth_login_choose());
    const devices = canvasElement.querySelector<HTMLAnchorElement>('a[href="/security#devices"]');
    if (
      devices?.target !== '_blank' ||
      !devices.relList.contains('noreferrer') ||
      !canvasElement.textContent?.includes(m.auth_signup_create_another({ device: m.auth_security_this_device() }))
    )
      throw new Error('Explain deliberate sign-out in a separate tab and keep the original request here.');
    const { adviceReads, registrations, signIns, verificationReady } = observed(canvasElement);
    if (
      canvasElement.querySelector(
        'form#signup-form, input[name="password"], #signup-turnstile, a[href^="/authorize"]',
      ) ||
      canvasElement.textContent?.includes(syntheticAccountId) ||
      adviceReads === 0 ||
      registrations.length ||
      signIns ||
      verificationReady
    )
      throw new Error('An existing session must withhold registration and verification after reading current advice.');
  },
};

export const SignedInWithoutWebsite = {
  render: () => <SignupEntry scenario="already-signed-in" entry="/signup?return_to=%2Factivity" />,
};

export const ReturnAfterSignOut = {
  tags: ['!dev'],
  render: AlreadySignedIn.render,
  play: async ({ canvasElement }: Interaction) => {
    await waitFor(() => canvasElement.querySelector('a[href="/security#devices"]'));
    const issuer = observed(canvasElement);
    const before = issuer.adviceReads;
    // The other tab has finished sign-out. Only fresh advice can open the form.
    issuer.signedIn = false;
    window.dispatchEvent(new Event('focus'));
    await createAccount(canvasElement);
    checkWebsiteReturn(canvasElement, m.auth_signup_sign_in());
    if (issuer.adviceReads <= before || issuer.registrations.length || issuer.signIns)
      throw new Error('Returning to registration must read current advice without submitting anything.');
  },
};

export const FieldErrors = {
  render: () => <SignupEntry scenario="ready" />,
  play: async ({ canvasElement }: Interaction) => {
    const email = await credential(canvasElement, 'email');
    fill(email, 'invalid email');
    (await createAccount(canvasElement)).click();
    const descriptions = await waitFor(() => {
      const ids = email.getAttribute('aria-describedby')?.split(' ') ?? [];
      return ids.includes('signup-email-error') && ids;
    });
    if (!descriptions.includes('signup-email-hint')) throw new Error('Email must retain its limit description.');
    fill(email, syntheticSignup.email);
    await waitFor(() => !canvasElement.querySelector('#signup-email-error'));
    if (!email.getAttribute('aria-describedby')?.includes('signup-email-hint'))
      throw new Error('Correcting a field must keep its requirement.');
    if (observed(canvasElement).registrations.length !== 0)
      throw new Error('Invalid fields must not send registration.');
  },
};

export const CreationPending = {
  render: () => <SignupEntry scenario="pending" />,
  play: async ({ canvasElement }: Interaction) => {
    await beginRegistration(canvasElement);
    await waitFor(() => canvasElement.querySelector('form[aria-busy="true"]'));
    await waitFor(() => canvasElement.textContent?.includes(m.auth_signup_creating()));
    if (!(await credential(canvasElement, 'handle')).readOnly || observed(canvasElement).signIns !== 0)
      throw new Error('The pending request must keep the draft read-only and wait for creation before signing in.');
  },
};

export const CheckUnavailable = { render: () => <SignupEntry scenario="verification-failure" /> };

export const VerificationFailure = {
  tags: ['!dev'],
  render: () => <SignupEntry scenario="verification-failure" />,
  play: async ({ canvasElement }: Interaction) => {
    const email = await credential(canvasElement, 'email');
    const retry = await waitFor(() => button(canvasElement, m.auth_signup_turnstile_retry()));
    fill(email, syntheticSignup.email);
    retry.click();
    await waitFor(() => observed(canvasElement).verificationReady);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_signup_turnstile_complete()));
    if (email.value !== syntheticSignup.email || observed(canvasElement).registrations.length !== 0)
      throw new Error('Verification retry must retain the draft and leave registration unsent.');
  },
};

export const CreationAcknowledged = {
  render: () => <SignupEntry scenario="ready" entry={`/signup${websiteQuery}`} />,
  play: async ({ canvasElement }: Interaction) => {
    await beginRegistration(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_signup_created()));
    await waitFor(() => canvasElement.textContent?.includes(m.auth_login_invalid_credentials()));
    const { registrations, signIns } = observed(canvasElement);
    if (registrations.length !== 1 || signIns !== 1)
      throw new Error('The acknowledged registration must be followed by one independent sign-in.');
  },
};

export const AdviceRetry = {
  tags: ['!dev'],
  render: () => <SignupEntry scenario="advice-retry" />,
  play: async ({ canvasElement }: Interaction) => {
    const retry = await waitFor(() => button(canvasElement, m.auth_signup_retry()));
    if (canvasElement.querySelector('form#signup-form')) throw new Error('Unavailable advice must withhold the form.');
    const previousReads = observed(canvasElement).adviceReads;
    retry.click();
    await createAccount(canvasElement);
    const { adviceReads, registrations } = observed(canvasElement);
    if (adviceReads <= previousReads || registrations.length !== 0)
      throw new Error('Recovery must read fresh advice without submitting registration.');
  },
};

export const CreationUnknown = {
  render: () => <SignupEntry scenario="lost" />,
  play: async ({ canvasElement }: Interaction) => {
    await beginRegistration(canvasElement);
    const panel = await waitFor(() => canvasElement.querySelector('#signup-uncertain-panel'));
    if (!panel.textContent?.includes(syntheticSignup.email) || panel.textContent.includes(syntheticSignup.password))
      throw new Error('Review should identify the attempted account without exposing the password.');
    const { registrations, signIns } = observed(canvasElement);
    if (registrations.length !== 1 || signIns !== 0)
      throw new Error('A lost response must not start sign-in or replay registration.');
  },
};
