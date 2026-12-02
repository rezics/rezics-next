import type { SignInProfile } from '@rezics/auth-contract';
import type { AuthenticatorMethod } from './authenticator-code-field';
import { signInResult } from './sign-in';
import {
  submitSignIn,
  submitSignInFactor,
  type SignInChallenge,
  type SignInTransportResult,
} from './sign-in-transport';
import { stepUpFailure } from './step-up';

export type InlineAuthenticationProof =
  | { email: string; password: string }
  | { challenge: SignInChallenge; method: AuthenticatorMethod; code: string };

export type InlineFactorResult =
  | { kind: 'factor'; challenge: SignInChallenge }
  | { kind: 'factor-error'; message: string; restart: boolean };

/** Keep the operation's profile and account readback owned by the caller. */
export function submitInlineAuthentication(proof: InlineAuthenticationProof, profile: SignInProfile) {
  return 'challenge' in proof
    ? submitSignInFactor(proof.challenge, proof.method, proof.code, profile)
    : submitSignIn('/signin', { email: proof.email, password: proof.password, ...profile }, profile);
}

export function inlineFactorResult(
  transport: SignInTransportResult,
  proof: InlineAuthenticationProof,
): InlineFactorResult | null {
  const factor = 'challenge' in proof;
  const result = signInResult(transport, factor);
  if (result.ok) return null;
  if (result.reason === 'second-factor') return { kind: 'factor', challenge: result.challenge };
  if (factor && ['factor-invalid', 'factor-expired', 'rate-limited'].includes(result.reason)) {
    return { kind: 'factor-error', message: stepUpFailure(result), restart: result.reason === 'factor-expired' };
  }
  return null;
}
