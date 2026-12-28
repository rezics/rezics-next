import { securityResponseLimits as limits, securityResponseByteBudgets } from './security-response-bounds.ts';

/** The Website's complete scope list and issuer metadata travel together on the login route.
 * URL normalization can expand the continuation independently of the input and response budgets. */
export const signInPageBounds = Object.freeze({ queryBytes: 8192, continuationBytes: 12288, responseBytes: 16384 });

export function signInPageQueryFits(query: string): boolean {
  return (
    query.length <= signInPageBounds.queryBytes &&
    new TextEncoder().encode(query).byteLength <= signInPageBounds.queryBytes
  );
}

export type SignInProfile = Readonly<{ client_id: string; scope: readonly string[] }>;
export type InteractiveAuthenticationMethod = 'pwd' | 'pop' | 'otp' | 'mfa';
type SignInMethod = InteractiveAuthenticationMethod | 'federated';

/** Password/passkey evidence remains mandatory for native management and device approvals. */
export function isInteractiveAuthenticationMethods(value: unknown): value is InteractiveAuthenticationMethod[] {
  return isSignInAuthenticationMethods(value) && value[0] !== 'federated';
}

/** The browser login session and its Website exchange may also use a linked provider. */
export function isSignInAuthenticationMethods(value: unknown): value is SignInMethod[] {
  return (
    Array.isArray(value) &&
    (value[0] === 'pwd' || value[0] === 'pop' || value[0] === 'federated') &&
    (value.length === 1 || (value.length === 3 && value[1] === 'otp' && value[2] === 'mfa'))
  );
}

export type SignInProof = {
  account_id: string;
  client_id: string;
  scope: string[];
  authn_epoch: number;
  auth_time: number;
  amr: SignInMethod[];
};
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every((key) => Object.hasOwn(v, key));
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= limits.id;
const number = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

/** Native normalizes submitted scopes by deduplicating and sorting, never by catalogue union. */
export function parseSignInProof(
  v: unknown,
  profile: SignInProfile,
  method: 'pwd' | 'pop' | 'federated' | readonly string[],
): SignInProof | null {
  const methods = typeof method === 'string' ? [method] : [...method];
  if (!isSignInAuthenticationMethods(methods)) return null;
  if (methods[0] === 'federated' && (profile.client_id !== 'login' || profile.scope.length !== 0)) return null;
  const scope = [...new Set(profile.scope)].sort();
  if (
    !record(v) ||
    !exact(v, ['account_id', 'client_id', 'scope', 'authn_epoch', 'auth_time', 'amr']) ||
    !id(v.account_id) ||
    !id(v.client_id) ||
    v.client_id !== profile.client_id ||
    !Array.isArray(v.scope) ||
    v.scope.length !== scope.length ||
    !scope.every((s, i) => (v.scope as unknown[])[i] === s) ||
    !number(v.authn_epoch) ||
    !number(v.auth_time) ||
    !Array.isArray(v.amr) ||
    v.amr.length !== methods.length ||
    !methods.every((entry, index) => (v.amr as unknown[])[index] === entry)
  )
    return null;
  return {
    account_id: v.account_id,
    client_id: v.client_id,
    scope,
    authn_epoch: v.authn_epoch,
    auth_time: v.auth_time,
    amr: methods,
  };
}

/** Same native ID, number and scope maxima as Security; only issued scope count comes from the fixed input. */
export const signInProofBytes = (profile: SignInProfile) =>
  securityResponseByteBudgets(new Set(profile.scope).size).session;

export type SignInOptions = { rpId: 'rezics.com'; challenge: string; timeout: 60000; userVerification: 'required' };
// Pinned generator: base64url(32 bytes), configured RP, default timeout; no session header means no allow list.
export const signInResponseBytes = Object.freeze({
  options: JSON.stringify({
    rpId: 'rezics.com',
    challenge: 'A'.repeat(43),
    timeout: 60000,
    userVerification: 'required',
  }).length,
  error: JSON.stringify({ error: 'account_suspended', code: 'ACCOUNT_SUSPENDED' }).length,
});
export function parseSignInOptions(v: unknown): SignInOptions | null {
  if (
    !record(v) ||
    !exact(v, ['rpId', 'challenge', 'timeout', 'userVerification']) ||
    v.rpId !== 'rezics.com' ||
    typeof v.challenge !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(v.challenge) ||
    v.timeout !== 60000 ||
    v.userVerification !== 'required'
  )
    return null;
  return { rpId: 'rezics.com', challenge: v.challenge, timeout: 60000, userVerification: 'required' };
}
export type SignInPath =
  | '/signin'
  | '/signin/passkey'
  | '/signin/passkey/options'
  | '/signin/authenticator'
  | '/signin/social/finish';

/** The public attempt handler projects both plugin and account throttles as authentication_denied. */
export function parseSignInError(v: unknown, status: number, path: SignInPath): string | null {
  if (!record(v)) return null;
  if (exact(v, ['error']) && v.error === 'authentication_denied' && status !== 200) return v.error;
  if (status === 403 && exact(v, ['error']) && v.error === 'platform_closed') return v.error;
  if (
    path === '/signin/authenticator' &&
    status === 401 &&
    exact(v, ['error']) &&
    v.error === 'invalid_authenticator_code'
  )
    return v.error;
  if (
    status === 403 &&
    exact(v, ['error', 'code']) &&
    v.error === 'account_suspended' &&
    v.code === 'ACCOUNT_SUSPENDED'
  )
    return 'ACCOUNT_SUSPENDED';
  return null;
}
