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

export type SignInChallenge = Readonly<{ id: string; primary: 'pwd' | 'pop' }>;
type ChallengeResponse = {
  ok: false;
  status: 202;
  code: 'second_factor_required';
  retryAfter: null;
  challenge: SignInChallenge;
};
export type SignInTransportResult = AuthPostResult<SignInProof> | ChallengeResponse;
const challengeBytes = JSON.stringify({ status: 'second_factor_required', challenge_id: 'A'.repeat(43) }).length;

/** One deadline owns dispatch and bounded acknowledgement. Never retries possibly applied authentication. */
async function receive<T>(
  path: string,
  body: unknown,
  bytes: number,
  parse: (v: unknown) => T | null,
  primary?: SignInChallenge['primary'],
  factorCompletion = false,
): Promise<AuthPostResult<T> | ChallengeResponse> {
  try {
    return await privateAuthRead<AuthPostResult<T> | ChallengeResponse>(async (signal) => {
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
            ? challengeBytes
            : signInResponseBytes.error,
        signal,
      );
      if (response.status === 200) {
        const admitted = parse(value);
        if (admitted) return { ok: true, body: admitted };
      } else if (response.status === 202 && primary) {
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
): Promise<SignInTransportResult> {
  const fixed = { client_id: profile.client_id, scope: [...profile.scope] };
  const primary = path === '/signin' ? 'pwd' : 'pop';
  return receive(path, body, signInProofBytes(fixed), (value) => parseSignInProof(value, fixed, primary), primary);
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
