import { VAULT_GATE_ACTION } from '@rezics/access';
import { AuthenticationError } from '../src/access/contract/authentication.ts';

/** Trusted Auth registration and the operator sign-in request use the same client and scope ceiling. */
export const vaultGrantorRegistration = {
  clientId: 'rezics-vault-grantor',
  firstParty: true,
  mode: 'create-or-match' as const,
  scopes: ['access:grant', 'gate:any', VAULT_GATE_ACTION],
};

export async function withVaultGrantor<T>(
  issuer: string,
  governor: string,
  input: string,
  use: (bearer: string) => Promise<T>,
  send: (request: Request) => Promise<Response> = (request) => fetch(request),
): Promise<T> {
  return withOperatorSession(vaultGrantorRegistration, issuer, governor, input, use, send);
}

/** Local human sign-in. The trusted caller selects the installed profile and the expected identity. */
export async function withOperatorSession<T>(
  profile: { clientId: string; scopes: readonly string[] },
  issuer: string,
  operator: string,
  input: string,
  use: (bearer: string) => Promise<T>,
  send: (request: Request) => Promise<Response> = (request) => fetch(request),
): Promise<T> {
  const origin = new URL(issuer);
  if (origin.protocol !== 'https:' || origin.origin !== issuer) throw new Error('Invalid Auth issuer');
  const [password, code, extra] = input.replace(/\r?\n$/, '').split(/\r?\n/);
  const denied = () => new AuthenticationError(401, 'Bearer');
  if (!password || password.length > 1024 || extra !== undefined || (code && !/^\d{6}$/.test(code))) throw denied();
  const post = (path: string, body: object, cookie?: string) =>
    send(
      new Request(issuer + path, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      }),
    );
  let session = await post('/signin', {
    account_id: operator,
    password,
    client_id: profile.clientId,
    scope: profile.scopes,
  });
  if (session.status === 202) {
    const challenge = (await session.json()) as { status?: string; challenge_id?: string };
    if (!code || challenge.status !== 'second_factor_required' || !challenge.challenge_id) throw denied();
    session = await post('/signin/authenticator', { challenge_id: challenge.challenge_id, method: 'totp', code });
  }
  const cookie = session.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .join('; ');
  if (session.status !== 200 || !cookie) throw denied();
  try {
    const proof = (await session.json()) as { account_id?: string; client_id?: string };
    if (proof.account_id !== operator || proof.client_id !== profile.clientId) throw denied();
    const token = await post('/token', {}, cookie);
    if (token.status !== 200) throw denied();
    const result = (await token.json()) as { token_type?: string; access_token?: string };
    if (result.token_type !== 'Bearer' || !result.access_token) throw denied();
    return await use(result.access_token);
  } finally {
    const signedOut = await post('/signout', {}, cookie).then(
      (response) => response.ok,
      () => false,
    );
    if (!signedOut) console.error('Auth sign-out unconfirmed. Revoke the operator session in Account settings.');
  }
}
