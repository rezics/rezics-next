import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import { ProblemError } from '../http/problem-error.ts';
import type { AccountActor } from '../request/access.ts';
import { derivedId, routeOf } from '../route/route.ts';
import { GrantDeniedError } from './resource-access-errors.ts';

const issuer = 'https://oauth.telegram.org';
const keys = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer), {
  timeoutDuration: 1500,
  [customFetch]: providerResponse,
});
const age = 600_000;

// Bound actual decoded bytes before either the token parser or JOSE reads JSON.
// Neither a missing content length nor compression permits an unbounded allocation.
async function providerResponse(url: string, init: RequestInit): Promise<Response> {
  const response = await fetch(url, { ...init, credentials: 'omit', redirect: 'error', cache: 'no-store' });
  if (response.status !== 200 || !response.body) {
    void response.body?.cancel().catch(() => {});
    if (response.status >= 400 && response.status < 500 && response.status !== 429) throw new GrantDeniedError();
    throw new ProblemError('dependency_unavailable');
  }
  const bytes = new Uint8Array(64 * 1024);
  const reader = response.body.getReader();
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > bytes.length - size) throw new ProblemError('dependency_unavailable');
      bytes.set(value, size);
      size += value.byteLength;
    }
    return new Response(bytes.subarray(0, size), { headers: { 'content-type': 'application/json' } });
  } finally {
    void reader.cancel().catch(() => {});
  }
}

export function telegramProvider() {
  const clientId = process.env.TELEGRAM_LOGIN_CLIENT_ID;
  const secret = process.env.TELEGRAM_LOGIN_CLIENT_SECRET;
  const actorId = process.env.TELEGRAM_PUBLISHER_ACCOUNT;
  const operatorId = process.env.TELEGRAM_PUBLISHER_OPERATOR;
  const callback = process.env.TELEGRAM_LOGIN_REDIRECT_URI;
  const key = process.env.EXTERNAL_IDENTITY_KEY;
  if (
    !clientId ||
    !/^[1-9]\d{0,15}$/.test(clientId) ||
    !secret ||
    !actorId ||
    routeOf(actorId) === null ||
    !operatorId ||
    routeOf(operatorId) === null ||
    !key ||
    !/^[\da-f]{64}$/.test(key) ||
    !callback ||
    !URL.canParse(callback)
  )
    return null;
  const url = new URL(callback);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^\/[a-z]{2}(?:-[A-Za-z]{4})?\/external-identities$/.test(url.pathname)
  )
    return null;
  return { clientId, secret, actorId, operatorId, callback, key: Buffer.from(key, 'hex') };
}
type Provider = NonNullable<ReturnType<typeof telegramProvider>>;

function mac(provider: Provider, ...values: unknown[]) {
  return createHmac('sha256', provider.key).update(JSON.stringify(values)).digest('base64url');
}

// The only shared key between a trusted bot submission and an independently verified human.
// Telegram names, group IDs and OIDC subjects are never substitutes for a Telegram User.id.
export function telegramSource(provider: Provider, userId: string) {
  if (!/^[1-9]\d{0,15}$/.test(userId) || !Number.isSafeInteger(Number(userId))) throw new GrantDeniedError();
  const value = mac(provider, 'external-source', 'telegram', userId);
  return derivedId('00000000-0000-8000-8000-000000000000', value, Buffer.from(value, 'base64url').readUInt16BE());
}

function stateSignature(provider: Provider, actor: AccountActor, version: string | null, challenge: string) {
  return mac(
    provider,
    'telegram-link',
    actor.accountId,
    actor.clientId,
    actor.authnEpoch,
    version,
    provider.clientId,
    provider.callback,
    challenge,
  );
}
export function beginTelegramLink(provider: Provider, actor: AccountActor, version: string | null, now: Date) {
  const challenge = now.getTime() + '.' + randomBytes(24).toString('base64url');
  const state = challenge + '.' + stateSignature(provider, actor, version, challenge);
  const target = new URL('/auth', issuer);
  target.search = new URLSearchParams({
    client_id: provider.clientId,
    redirect_uri: provider.callback,
    state,
    response_type: 'code',
    scope: 'openid profile',
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256')
      .update(mac(provider, 'verifier', state))
      .digest('base64url'),
  }).toString();
  return target.href;
}

export async function verifyTelegramLink(
  provider: Provider,
  actor: AccountActor,
  version: string | null,
  state: string,
  code: string,
  now: Date,
  deadline: number,
) {
  const [issued, random, signature] = state.split('.');
  const elapsed = now.getTime() - Number(issued);
  if (
    !/^\d{13}\.[A-Za-z0-9_-]{32}\.[A-Za-z0-9_-]{43}$/.test(state) ||
    !signature ||
    elapsed < 0 ||
    elapsed > age ||
    !timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(stateSignature(provider, actor, version, issued + '.' + random)),
    )
  )
    throw new GrantDeniedError();
  try {
    const remaining = Math.floor(deadline - Date.now());
    if (remaining < 1) throw new ProblemError('deadline_exceeded');
    const response = await providerResponse(issuer + '/token', {
      method: 'POST',
      signal: AbortSignal.timeout(Math.min(2000, remaining)),
      headers: { authorization: 'Basic ' + Buffer.from(provider.clientId + ':' + provider.secret).toString('base64') },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: provider.callback,
        code_verifier: mac(provider, 'verifier', state),
      }),
    });
    const token = ((await response.json()) as { id_token?: unknown }).id_token;
    if (typeof token !== 'string' || token.length > 16384) throw new GrantDeniedError();
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: provider.clientId,
      algorithms: ['RS256'],
      currentDate: now,
      clockTolerance: 5,
      requiredClaims: ['sub', 'exp', 'iat', 'id'],
      maxTokenAge: 600,
    });
    if (
      !payload.sub ||
      payload.aud !== provider.clientId ||
      typeof payload.id !== 'number' ||
      !payload.iat ||
      payload.iat * 1000 < Number(issued) - 5000
    )
      throw new GrantDeniedError();
    return telegramSource(provider, String(payload.id));
  } catch (error) {
    // Keep provider responses, tokens, and request details out of errors and command records.
    if (error instanceof ProblemError) throw error;
    if (error instanceof TypeError || error instanceof DOMException) throw new ProblemError('dependency_unavailable');
    throw new GrantDeniedError();
  }
}
