import { prepareStoryServerRequests, requestForStory } from '../../../../../../scripts/storybook/react-start';
import { readTurnstileConfig } from '../../../turnstile.ts';
import { requirements } from './fixtures';

export type SignupScenario =
  | 'ready'
  | 'lost'
  | 'pending'
  | 'verification-failure'
  | 'advice-retry'
  | 'already-signed-in';

export const syntheticSignup = {
  handle: 'story_reader',
  email: 'reader@example.test',
  password: 'story-password',
};
export const syntheticAccountId = '00000000-0000-4000-8000-000000000091';
const syntheticToken = 'storybook-registration-verification';
const registrationAdvice = {
  kind: 'registration',
  viewer: null,
  requirements,
  verification: { configured: true },
  actions: { register: true, continue: false },
};

const alreadySignedInAdvice = {
  kind: 'already-signed-in',
  viewer: { account_id: syntheticAccountId },
  requirements,
  verification: { configured: false },
  actions: { register: false, continue: true },
};

export type SignupObservation = {
  signedIn: boolean;
  adviceReads: number;
  verificationReady: boolean;
  registrations: boolean[];
  signIns: number;
};

type ConfigSpy = typeof readTurnstileConfig & {
  mockImplementation: (read: typeof readTurnstileConfig) => void;
  mockReset: () => void;
};

function installVerification(scenario: SignupScenario, observation: SignupObservation) {
  const readConfig = readTurnstileConfig as ConfigSpy;
  const previous = window.turnstile;
  let attempts = 0;
  // The fixture supplies the provider API. Loading this local script still exercises the installed widget lifecycle.
  const scriptUrl = 'data:text/javascript,void%200';
  readConfig.mockImplementation(async () => ({ siteKey: 'storybook-registration', scriptUrl }));
  window.turnstile = {
    ready: (callback) => callback(),
    render: (_element, options) => {
      const attempt = ++attempts;
      queueMicrotask(() => {
        if (scenario === 'verification-failure' && attempt === 1) {
          options['error-callback']();
        } else {
          options.callback(syntheticToken);
          observation.verificationReady = true;
        }
      });
      return String(attempt);
    },
    reset: () => {},
    remove: () => {},
  };
  return () => {
    readConfig.mockReset();
    if (previous) window.turnstile = previous;
    else delete window.turnstile;
  };
}

function installRequests() {
  const url = new URL('/signup', window.location.origin);
  const releaseRequest = prepareStoryServerRequests(() => {
    const request = requestForStory(url, { method: 'POST', credentials: 'omit' });
    request.headers.set('Origin', url.origin);
    return request;
  });
  // The Web Storybook does not define Auth's development issuer. The synthetic issuer is the canvas origin.
  const previous = Object.getOwnPropertyDescriptor(globalThis, '__AUTH_ORIGIN__');
  Object.defineProperty(globalThis, '__AUTH_ORIGIN__', { configurable: true, writable: true, value: '' });
  return () => {
    releaseRequest();
    if (previous) Object.defineProperty(globalThis, '__AUTH_ORIGIN__', previous);
    else Reflect.deleteProperty(globalThis, '__AUTH_ORIGIN__');
  };
}

function installIssuer(scenario: SignupScenario, observation: SignupObservation) {
  const previous = globalThis.fetch;
  const handle = async (...[input, init]: Parameters<typeof fetch>) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (url.pathname === '/registration-page' && method === 'GET') {
      if (url.origin !== window.location.origin) return new Response(null, { status: 403 });
      observation.adviceReads++;
      if (scenario === 'advice-retry' && observation.adviceReads === 1)
        return Response.json({ error: 'unavailable' }, { status: 503 });
      return Response.json(observation.signedIn ? alreadySignedInAdvice : registrationAdvice);
    }
    if (url.pathname.startsWith('/signup/passkey/') && method === 'POST') {
      const registration = 's'.repeat(32);
      const body = await new Request(input instanceof Request ? input : url, init).json();
      if (url.origin === window.location.origin) {
        if (url.pathname === '/signup/passkey/start' && body.turnstile_token === syntheticToken)
          return Response.json({ registration_id: registration });
        if (url.pathname === '/signup/passkey/cancel' && body.registration_id === registration)
          return Response.json({ cancelled: true });
      }
      return Response.json({ error: 'registration_denied' }, { status: 400 });
    }
    if (url.pathname === '/signup' && method === 'POST') {
      if (url.origin !== window.location.origin) return new Response(null, { status: 403 });
      const request = new Request(input instanceof Request ? input : url, init);
      const body = (await request.json()) as {
        handle?: string;
        email?: string;
        password?: string;
        turnstile_token?: string;
      };
      const matchesFixture =
        body?.handle === syntheticSignup.handle &&
        body.email === syntheticSignup.email &&
        body.password === syntheticSignup.password &&
        body.turnstile_token === syntheticToken;
      observation.registrations.push(matchesFixture);
      if (!matchesFixture) return Response.json({ error: 'registration_denied' }, { status: 400 });
      if (scenario === 'lost') throw new TypeError('Story: registration acknowledgement unavailable');
      if (scenario === 'pending') {
        return new Promise<Response>((_, reject) => {
          if (request.signal.aborted) reject(request.signal.reason);
          else request.signal.addEventListener('abort', () => reject(request.signal.reason), { once: true });
        });
      }
      return Response.json({ accountId: syntheticAccountId }, { status: 201 });
    }
    if (url.pathname === '/signin' && method === 'POST') {
      if (url.origin !== window.location.origin) return new Response(null, { status: 403 });
      observation.signIns++;
      // Keep the confirmed creation outcome in the story canvas.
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

export function installSignupFixture(scenario: SignupScenario, observation: SignupObservation) {
  const releaseVerification = installVerification(scenario, observation);
  const releaseRequests = installRequests();
  const releaseIssuer = installIssuer(scenario, observation);
  return () => {
    releaseIssuer();
    releaseRequests();
    releaseVerification();
  };
}
