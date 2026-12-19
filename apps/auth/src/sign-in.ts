import {
  AUTH_READING_PREVIEW_CLIENT_ID,
  AUTH_READING_PREVIEW_SCOPES,
  developerOrganizationTarget,
  developerReturn,
  isDeveloperOrganizationId,
  readingStepUpReturn,
  type SignInProfile,
} from '@rezics/auth-contract';
import { observeLogin, loginResultPhase, type LoginPhaseObserver } from './login-return';
import type { AuthPostResult } from './api';
import {
  submitSignIn,
  submitSignInFactor,
  type SignInChallenge,
  type SignInTransportResult,
} from './sign-in-transport';
import type { AuthenticatorMethod } from './authenticator-code-field';

// Keep the provisional Auth contract together until the issuer contract is confirmed.
export const SIGN_IN_CLIENT_ID = 'login';
export const SIGN_IN_SCOPE: string[] = [];
export const READING_PREVIEW_PROFILE: SignInProfile = {
  client_id: AUTH_READING_PREVIEW_CLIENT_ID,
  scope: AUTH_READING_PREVIEW_SCOPES,
};
export const AUTHORIZATION_DROPPED_PARAMETERS = ['sig', 'exp', 'prompt', 'return_to'] as const;
// Auth pages that step-up may return to when there is no authorization request.
export const STEP_UP_RETURN_PATHS = ['/security', '/account/delete', '/organizations/new'] as const;
const DEFAULT_RETURN_PATH = '/security';

export type SignInResult =
  | { ok: true }
  | { ok: false; reason: 'credentials' | 'suspended' | 'unavailable' | 'factor-expired' | 'factor-invalid' }
  | { ok: false; reason: 'rate-limited'; retryAfter: string | null }
  | { ok: false; reason: 'second-factor'; challenge: SignInChallenge };

export async function signIn(email: string, password: string, onPhase?: LoginPhaseObserver): Promise<SignInResult> {
  observeLogin(onPhase, 'dispatched');
  const profile = { client_id: SIGN_IN_CLIENT_ID, scope: SIGN_IN_SCOPE };
  const result = signInResult(
    await submitSignIn(
      '/signin',
      {
        email,
        password,
        ...profile,
      },
      profile,
    ),
  );
  observeLogin(onPhase, loginResultPhase(result));
  return result;
}

export async function completeSignInFactor(
  challenge: SignInChallenge,
  method: AuthenticatorMethod,
  code: string,
  onPhase?: LoginPhaseObserver,
): Promise<SignInResult> {
  observeLogin(onPhase, 'dispatched');
  const result = signInResult(
    await submitSignInFactor(challenge, method, code, {
      client_id: SIGN_IN_CLIENT_ID,
      scope: SIGN_IN_SCOPE,
    }),
    true,
  );
  observeLogin(onPhase, loginResultPhase(result));
  return result;
}

// `/signin` and `/signin/passkey` answer alike, so both reduce to the same result.
export function signInResult(result: Extract<AuthPostResult, { ok: true }>): Extract<SignInResult, { ok: true }>;
export function signInResult(
  result: Extract<SignInTransportResult, { ok: false }>,
  factor?: boolean,
): Exclude<SignInResult, { ok: true }>;
export function signInResult(result: AuthPostResult | SignInTransportResult, factor?: boolean): SignInResult;
export function signInResult(result: AuthPostResult | SignInTransportResult, factor = false): SignInResult {
  if (result.ok) return { ok: true };
  if ('challenge' in result) return { ok: false, reason: 'second-factor', challenge: result.challenge };
  if (factor && result.status === 401 && result.code === 'invalid_authenticator_code')
    return { ok: false, reason: 'factor-invalid' };
  if (factor && [401, 409].includes(result.status) && result.code === 'authentication_denied')
    return { ok: false, reason: 'factor-expired' };
  if (result.status === 401 && result.code === 'authentication_denied') return { ok: false, reason: 'credentials' };
  if (result.status === 429 && ['authentication_denied', 'rate_limited'].includes(result.code))
    return { ok: false, reason: 'rate-limited', retryAfter: result.retryAfter };
  if (result.status === 403 && result.code === 'ACCOUNT_SUSPENDED') return { ok: false, reason: 'suspended' };
  return { ok: false, reason: 'unavailable' };
}

/** Management sign-in is available only on the console's exact standalone step-up link. */
export function organizationAppsStepUp(query: string): string | null {
  const target = new URLSearchParams(query).get('return_to');
  if (!target?.startsWith('/developers?')) return null;
  const id = new URLSearchParams(target.slice('/developers?'.length)).get('organization_id');
  if (!isDeveloperOrganizationId(id)) return null;
  const expected = 'return_to=' + encodeURIComponent(developerOrganizationTarget(id));
  return query === expected || query === '?' + expected ? id : null;
}

export function signInTarget(query: string, origin?: string): string {
  const parameters = new URLSearchParams(query);
  // This marker is local. Never forward it to OAuth or reserialize the original app request.
  if (parameters.has('reading')) {
    const target = readingStepUpReturn(query) ?? DEFAULT_RETURN_PATH;
    return origin ? new URL(origin).origin + target : target;
  }
  const returns = parameters.getAll('return_to');
  const returnTo = returns.length === 1 ? returns[0]! : null;
  for (const name of AUTHORIZATION_DROPPED_PARAMETERS) parameters.delete(name);
  // This is a local Auth-page navigation hint, never an OAuth authorization parameter.
  parameters.delete('account_operation');
  const localTarget = (path: string) => {
    const target = new URL(path, origin ?? 'https://auth.invalid');
    return origin ? target.href : `${target.pathname}${target.search}`;
  };
  if (parameters.size) {
    return localTarget(`/authorize?${parameters.toString()}`);
  }
  // Consent recovery is a fixed local page with exactly its two review inputs.
  // Rebuild the query so URL syntax inside either value cannot change the target.
  if (returnTo?.startsWith('/consent?') && !returnTo.includes('#')) {
    const request = new URLSearchParams(returnTo.slice('/consent?'.length));
    if (request.size === 2 && request.get('client_id') && request.has('scope')) {
      return localTarget(
        `/consent?${new URLSearchParams({
          client_id: request.get('client_id')!,
          scope: request.get('scope')!,
        })}`,
      );
    }
  }
  // Only a listed path is honoured, so return_to can never name another origin or an arbitrary page.
  const developer = developerReturn(returnTo);
  if (developer) return localTarget(developer);
  if (returnTo === '/device' || returnTo === '/activity' || returnTo === '/data' || returnTo === '/sharing')
    return localTarget(returnTo);
  return localTarget(STEP_UP_RETURN_PATHS.find((path) => path === returnTo) ?? DEFAULT_RETURN_PATH);
}
