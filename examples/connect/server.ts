const origin = 'http://127.0.0.1:4317';
const redirect_uri = origin + '/return';

const bookId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

// Keep the target fixed for this local reader. Never use a subject supplied by the callback.
export function readerRequest(scope: string, subjectId?: string): Record<string, string> {
  if (!/^openid(?: profile)?(?: email)?(?: reading_status)?$/u.test(scope))
    throw new Error('Use openid and declared optional scopes in profile, email, reading_status order.');
  if (!scope.endsWith(' reading_status')) {
    if (subjectId !== undefined) throw new Error('Set REZICS_BOOK_ID only with reading_status.');
    return { scope };
  }
  if (!subjectId || !bookId.test(subjectId))
    throw new Error('Set REZICS_BOOK_ID to a lowercase book or edition UUID for reading_status.');
  return { scope, subject_id: subjectId };
}

function validStatus(value: unknown, subjectId: string | undefined): boolean {
  if (!subjectId || !bookId.test(subjectId) || !value || typeof value !== 'object' || Array.isArray(value))
    return false;
  const { subject_id, subject_type, state } = value as Record<string, unknown>;
  return (
    Object.keys(value).sort().join(',') === 'state,subject_id,subject_type' &&
    subject_id === subjectId &&
    (subject_type === 'schema:Book' || subject_type === 'bf:Instance') &&
    typeof state === 'string' &&
    state.length <= 128 &&
    !!state.trim() &&
    !/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(state)
  );
}

// A reader may decline any optional scope. Show category names only.
export function availableCategories(info: Record<string, unknown>, subjectId?: string): string[] {
  const reading = Object.hasOwn(info, 'reading_status');
  if (reading && !validStatus(info.reading_status, subjectId)) throw new Error('Invalid reading status.');
  return [
    ...(info.name || info.preferred_username ? ['profile'] : []),
    ...(info.email && typeof info.email_verified === 'boolean' ? ['email'] : []),
    ...(reading ? ['reading_status'] : []),
  ];
}

type Attempt = { state: string; nonce: string; verifier: string; expires: number };
const pending = new Map<string, Attempt>();
function reply(text: string, status = 200, extra: Record<string, string> = {}) {
  return new Response(text, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      ...extra,
    },
  });
}

if (import.meta.main) {
  const id = process.env.REZICS_CLIENT_ID;
  if (!id) throw new Error('Set REZICS_CLIENT_ID to the test client shown in the developer console.');
  const requested = readerRequest(process.env.REZICS_SCOPE ?? 'openid', process.env.REZICS_BOOK_ID);
  const oidc = await import('openid-client');
  const issuer = new URL(process.env.REZICS_ISSUER ?? 'https://auth.rezics.com/connect');
  const loopback = issuer.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(issuer.hostname);
  const config = await oidc.discovery(
    issuer,
    id,
    {
      token_endpoint_auth_method: 'none',
      id_token_signed_response_alg: 'ES256',
    },
    oidc.None(),
    { execute: [...(loopback ? [oidc.allowInsecureRequests] : []), oidc.enableNonRepudiationChecks] },
  );

  Bun.serve({
    hostname: '127.0.0.1',
    port: 4317,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.origin !== origin || request.method !== 'GET') return reply('Invalid request.', 400);
      if (url.pathname === '/')
        return reply(
          '<!doctype html><title>Reader</title><h1>Reader</h1><a href="/start">Continue with REZICS</a>',
          200,
          { 'Content-Type': 'text/html; charset=utf-8' },
        );
      if (url.pathname === '/start') {
        for (const [key, value] of pending) if (value.expires <= Date.now()) pending.delete(key);
        if (pending.size >= 64) return reply('Try again later.', 429);
        const verifier = oidc.randomPKCECodeVerifier();
        const state = oidc.randomState();
        const nonce = oidc.randomNonce();
        const key = crypto.randomUUID();
        const authorization = oidc.buildAuthorizationUrl(config, {
          redirect_uri,
          response_type: 'code',
          ...requested,
          state,
          nonce,
          code_challenge_method: 'S256',
          code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        });
        pending.set(key, { state, nonce, verifier, expires: Date.now() + 300_000 });
        return reply('', 303, {
          Location: authorization.href,
          'Set-Cookie': `reader_attempt=${key}; Path=/return; HttpOnly; SameSite=Lax; Max-Age=300`,
        });
      }
      if (url.pathname !== '/return') return reply('Not found.', 404);
      const key = /(?:^|; )reader_attempt=([a-f0-9-]+)/.exec(request.headers.get('cookie') ?? '')?.[1];
      const attempt = key && pending.get(key);
      if (!key || !attempt || Date.now() >= attempt.expires || url.searchParams.get('state') !== attempt.state)
        return reply('Restart sign-in.', 400);
      pending.delete(key);
      const clear = { 'Set-Cookie': 'reader_attempt=; Path=/return; HttpOnly; SameSite=Lax; Max-Age=0' };
      try {
        const result = await oidc.authorizationCodeGrant(config, url, {
          expectedState: attempt.state,
          expectedNonce: attempt.nonce,
          pkceCodeVerifier: attempt.verifier,
          idTokenExpected: true,
        });
        const claims = result.claims();
        if (!claims?.sub || Object.hasOwn(claims, 'reading_status')) throw new Error();
        const info = await oidc.fetchUserInfo(config, result.access_token, claims.sub);
        const available = availableCategories(info, requested.subject_id);
        // A real app can now open a local session keyed by [issuer.href, claims.sub].
        return reply(
          `Signed in to Reader with REZICS. Optional data received: ${available.join(', ') || 'none'}. You can close this tab.`,
          200,
          clear,
        );
      } catch {
        return reply('Sign-in was declined or could not be verified. Return to Reader to try again.', 400, clear);
      }
    },
  });
  console.log(`Open ${origin}`);
}
