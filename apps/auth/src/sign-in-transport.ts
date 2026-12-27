import type { SocialProvider } from './social';
import type { PendingLogin } from './device-sign-in';
import {
  parseSignInError,
  parseSignInOptions,
  parseSignInProof,
  signInProofBytes,
  signInResponseBytes,
  type SignInProfile,
  type SignInOptions,
  type SignInProof,
} from '@rezics/auth-contract';
import type { AuthPostResult } from './api';
import type { AuthenticatorMethod } from './authenticator-code-field';
import { privateAuthRead } from './private-auth-read';
import { readJsonBounded } from './private-auth-json';

export type SignInChallenge = Readonly<{ id: string; primary: 'pwd' | 'pop' | 'federated' }>;
type ChallengeResponse = {
  ok: false;
  status: 202;
  code: 'second_factor_required';
  retryAfter: null;
  challenge: SignInChallenge;
};
type Unlinked = { ok: false; status: 404; code: 'not_linked'; retryAfter: null; email?: string };
type Received<T> = AuthPostResult<T> | ChallengeResponse | Unlinked;
export type SignInTransportResult = Received<SignInProof>;
const challengeBytes = JSON.stringify({ status: 'second_factor_required', challenge_id: 'A'.repeat(43) }).length;

/** One deadline owns dispatch and bounded acknowledgement. Never retries possibly applied authentication. */
async function receive<T>(
  path: string,
  body: unknown,
  bytes: number,
  parse: (v: unknown) => T | null,
  primary?: SignInChallenge['primary'],
  factorCompletion = false,
  isCurrent: () => boolean = () => true,
  provider?: SocialProvider,
): Promise<Received<T>> {
  try {
    const result = await privateAuthRead<Received<T> | PendingLogin>(async (signal) => {
      const response = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
      const value = await readJsonBounded(
        response,
        response.status === 200
          ? bytes
          : response.status === 202 && primary
            ? primary === 'pop'
              ? 4096
              : challengeBytes
            : provider && response.status === 404
              ? 2048
              : signInResponseBytes.error,
        signal,
      );
      if (response.status === 200) {
        const admitted = parse(value);
        if (admitted) return { ok: true, body: admitted };
      } else if (response.status === 202 && primary) {
        if (
          primary === 'pop' &&
          value &&
          typeof value === 'object' &&
          'status' in value &&
          value.status === 'installation_required' &&
          'account_id' in value &&
          typeof value.account_id === 'string' &&
          value.account_id.length <= 1024 &&
          'challenge' in value &&
          typeof value.challenge === 'string' &&
          /^[A-Za-z0-9_-]{43}$/.test(value.challenge) &&
          'hardware' in value &&
          (value.hardware === null || typeof value.hardware === 'object')
        )
          return value as PendingLogin;
        if (
          value &&
          typeof value === 'object' &&
          Object.keys(value).length === 2 &&
          'status' in value &&
          value.status === 'second_factor_required' &&
          'challenge_id' in value &&
          typeof value.challenge_id === 'string' &&
          /^[A-Za-z0-9_-]{43}$/.test(value.challenge_id)
        )
          return {
            ok: false,
            status: 202,
            code: 'second_factor_required',
            retryAfter: null,
            challenge: { id: value.challenge_id, primary },
          };
      } else {
        if (
          provider &&
          response.status === 404 &&
          value &&
          typeof value === 'object' &&
          'error' in value &&
          value.error === 'not_linked' &&
          'provider' in value &&
          value.provider === provider &&
          (!('email' in value) || typeof value.email === 'string') &&
          Object.keys(value).every((key) => ['provider', 'error', 'email'].includes(key))
        )
          return {
            ok: false,
            status: 404,
            code: 'not_linked',
            retryAfter: null,
            ...('email' in value &&
            typeof value.email === 'string' &&
            value.email.length <= 254 &&
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value.email)
              ? { email: value.email }
              : {}),
          };
        let code = parseSignInError(value, response.status);
        if (
          factorCompletion &&
          response.status === 401 &&
          value &&
          typeof value === 'object' &&
          Object.keys(value).length === 1 &&
          'error' in value &&
          value.error === 'invalid_authenticator_code'
        )
          code = value.error;
        const header = response.headers.get('retry-after');
        if (code)
          return {
            ok: false,
            status: response.status,
            code,
            retryAfter: header && /^\d+$/.test(header) ? header : null,
          };
      }
      return { ok: false, status: 503, code: 'unavailable', retryAfter: null };
    });
    if ('account_id' in result) {
      const { finishDeviceLogin } = await import('./device-sign-in');
      const proof = await finishDeviceLogin(result, isCurrent);
      const admitted = parse(proof);
      if (
        !admitted ||
        !proof ||
        typeof proof !== 'object' ||
        !('account_id' in proof) ||
        proof.account_id !== result.account_id
      )
        return { ok: false, status: 401, code: 'authentication_denied', retryAfter: null };
      return { ok: true, body: admitted };
    }
    return result;
  } catch {
    return { ok: false, status: 503, code: 'unavailable', retryAfter: null };
  }
}
export const receiveSignInOptions = (): Promise<AuthPostResult<SignInOptions>> =>
  receive('/signin/passkey/options', {}, signInResponseBytes.options, parseSignInOptions);
export function submitSignIn(
  path: '/signin' | '/signin/passkey',
  body: unknown,
  profile: SignInProfile,
  isCurrent?: () => boolean,
): Promise<SignInTransportResult> {
  const fixed = { client_id: profile.client_id, scope: [...profile.scope] };
  const primary = path === '/signin' ? 'pwd' : 'pop';
  return receive(
    path,
    body,
    signInProofBytes(fixed),
    (value) => parseSignInProof(value, fixed, primary),
    primary,
    false,
    isCurrent,
  );
}

export function submitSocialSignIn(
  flow: string,
  provider: SocialProvider,
  profile: SignInProfile,
): Promise<SignInTransportResult> {
  return receive(
    '/signin/social/finish',
    { flow },
    signInProofBytes(profile),
    (value) => parseSignInProof(value, profile, 'federated'),
    'federated',
    false,
    undefined,
    provider,
  );
}

export function submitSignInFactor(
  challenge: SignInChallenge,
  method: AuthenticatorMethod,
  code: string,
  profile: SignInProfile,
): Promise<SignInTransportResult> {
  const fixed = { client_id: profile.client_id, scope: [...profile.scope] };
  return receive(
    '/signin/authenticator',
    { challenge_id: challenge.id, method, code },
    signInProofBytes(fixed),
    (value) => parseSignInProof(value, fixed, [challenge.primary, 'otp', 'mfa']),
    undefined,
    true,
  );
}
