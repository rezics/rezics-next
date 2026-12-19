import { prepareSession, requestCsrfToken, sessionSubject } from './request';
import type { SessionEnv } from './client';
import { websiteSignInHref } from './return-target';

/** Only send a verified account subject to the deployment's configured Vault. */
export async function vaultPairing(request: Request, env: Partial<SessionEnv>) {
  const { VAULT_ORIGIN, VAULT_PAIRING_SECRET } = env;
  if (!VAULT_ORIGIN || !VAULT_PAIRING_SECRET || VAULT_PAIRING_SECRET.length < 43)
    return new Response(null, { status: 404 });
  const target = new URL(VAULT_ORIGIN);
  if (
    target.origin !== VAULT_ORIGIN ||
    (target.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(target.hostname))
  )
    return new Response(null, { status: 503 });
  if (!['GET', 'POST'].includes(request.method)) return new Response(null, { status: 405 });
  await prepareSession(request, env);
  const account = sessionSubject(request),
    csrf = requestCsrfToken(request);
  if (!account || !csrf)
    return new Response(null, { status: 303, headers: { location: websiteSignInHref('/auth/vault') } });
  const page = (body: string, status = 200) =>
    new Response(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect REZICS Vault</title><main><h1>Connect REZICS Vault</h1>' +
        body +
        '</main></html>',
      {
        status,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
        },
      },
    );
  if (request.method === 'GET')
    return page(`<p>Pair a device with your signed-in REZICS account. Only enter a code displayed by your own Vault app. Never approve a code someone sent you.</p>
    <form method="post"><input type="hidden" name="csrf_token" value="${csrf}"><label>Device code <input required name="code" maxlength="12" autocomplete="off" pattern="[A-Fa-f0-9]{12}"></label> <button>Approve device</button></form>`);
  const code = (await request.formData()).get('code');
  if (typeof code !== 'string' || !/^[a-f0-9]{12}$/i.test(code)) return page('<p>Invalid pairing code.</p>', 400);
  const response = await fetch(new URL('/v1/login/approve', target), {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + VAULT_PAIRING_SECRET },
    body: JSON.stringify({ code: code.toUpperCase(), account }),
    signal: AbortSignal.timeout(6000),
  });
  return response.ok
    ? page('<p>Device approved. Return to Vault to unlock your data.</p>')
    : page('<p>This code is invalid or has expired. Start again in Vault.</p>', 400);
}
