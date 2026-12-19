import { trustedAuthUrl } from '../settings/account-safety-links';
import { prepareSession, requestCsrfToken, sessionSubject } from './request';
import type { SessionEnv } from './client';
import { websiteSignInHref } from './return-target';

/** Only send a verified account subject to the deployment's configured Vault. */
export async function vaultPairing(request: Request, env: Partial<SessionEnv>) {
  const { VAULT_ORIGIN, VAULT_PAIRING_SECRET } = env;
  if (!VAULT_ORIGIN || !VAULT_PAIRING_SECRET || VAULT_PAIRING_SECRET.length < 43)
    return new Response(null, { status: 404 });
  const target = trustedAuthUrl(VAULT_ORIGIN);
  if (!target || target.origin !== VAULT_ORIGIN) return new Response(null, { status: 503 });
  if (!['GET', 'POST'].includes(request.method)) return new Response(null, { status: 405 });
  await prepareSession(request, env);
  const account = sessionSubject(request),
    csrf = requestCsrfToken(request);
  if (!account || !csrf)
    return new Response(null, { status: 303, headers: { location: websiteSignInHref('/auth/vault') } });
  const { pairingPage } = await import('./vault-page');
  const page = (outcome: 'form' | 'approved' | { status: 400 | 503; error: string }) =>
    pairingPage({ account, csrf, origin: target.origin, outcome });
  if (request.method === 'GET') return page('form');
  const values = (await request.formData()).getAll('code');
  const raw = values.length === 1 ? values[0] : undefined;
  if (typeof raw !== 'string' || raw.length > 32 || !/^[a-fA-F0-9 -]+$/.test(raw))
    return page({ status: 400, error: 'Enter the 12 characters shown in Vault.' });
  const code = raw.replace(/[ -]/g, '').toUpperCase();
  if (code.length !== 12) return page({ status: 400, error: 'Enter the 12 characters shown in Vault.' });
  try {
    const response = await fetch(new URL('/v1/login/approve', target), {
      method: 'POST',
      // Match the Website issuer transport. Never forward this server credential to a redirect.
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + VAULT_PAIRING_SECRET },
      body: JSON.stringify({ code, account }),
      signal: AbortSignal.timeout(6000),
    });
    if (response.ok && ((await response.json()) as { approved?: boolean })?.approved === true) return page('approved');
    if (response.status === 403 || response.status === 410)
      return page({
        status: 400,
        error: 'Check the code in Vault. If it expired or was already used, request a new code.',
      });
  } catch {
    // The server may have accepted the code before its reply was interrupted.
  }
  return page({
    status: 503,
    error: 'Could not confirm approval. Check Vault first, then retry if it is still waiting.',
  });
}
