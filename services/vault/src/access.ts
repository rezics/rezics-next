import { Fault, requireThat } from './store.ts';

const { VAULT_WEBSITE, VAULT_PAIRING_SECRET, VAULT_ACCESS_ORIGIN, VAULT_ACCESS_SECRET, VAULT_ISSUER } = process.env;

const { VAULT_SESSION_ORIGIN, VAULT_SESSION_SECRET } = process.env;

function origin(value: string, purpose: 'website' | 'access' | 'session') {
  const url = new URL(value);
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const privateService =
    (purpose === 'access' && value === 'http://platform:8080') ||
    (purpose === 'session' && value === 'http://account-api:8083');
  requireThat(url.origin === value && (url.protocol === 'https:' || local || privateService), 503);
  return url;
}

// Missing or mixed hosted bindings must never select the independent OIDC flow.
export function hosted() {
  if (
    !VAULT_WEBSITE &&
    !VAULT_PAIRING_SECRET &&
    !VAULT_ACCESS_ORIGIN &&
    !VAULT_ACCESS_SECRET &&
    !VAULT_SESSION_ORIGIN &&
    !VAULT_SESSION_SECRET &&
    !process.env.VAULT_RECOVERY_KEY &&
    !process.env.VAULT_AUTHORITY_KEY
  ) {
    requireThat(VAULT_ISSUER, 503);
    return;
  }
  requireThat(
    !VAULT_ISSUER &&
      VAULT_WEBSITE &&
      VAULT_ACCESS_ORIGIN &&
      VAULT_PAIRING_SECRET &&
      VAULT_PAIRING_SECRET.length >= 43 &&
      VAULT_ACCESS_SECRET &&
      /^[a-zA-Z0-9_-]{43}$/.test(VAULT_ACCESS_SECRET) &&
      VAULT_SESSION_ORIGIN &&
      VAULT_SESSION_SECRET &&
      /^[a-zA-Z0-9_-]{43}$/.test(VAULT_SESSION_SECRET) &&
      new Set([VAULT_ACCESS_SECRET, VAULT_PAIRING_SECRET, VAULT_SESSION_SECRET]).size === 3,
    503,
  );
  return {
    website: origin(VAULT_WEBSITE, 'website'),
    pairingSecret: VAULT_PAIRING_SECRET,
    endpoint: new URL('/internal/vault/access', origin(VAULT_ACCESS_ORIGIN, 'access')),
    secret: VAULT_ACCESS_SECRET,
    sessionEndpoint: new URL('/internal/vault/session', origin(VAULT_SESSION_ORIGIN, 'session')),
    sessionSecret: VAULT_SESSION_SECRET,
  };
}

// Only OIDC approvals carry a null generation. Access owns the current hosted grant,
// including account status and the switch to suspend the service for everyone.
export async function generation(account: string, denied = 401) {
  const site = hosted();
  if (!site) return null;
  const response = await fetch(site.endpoint, {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(3000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + site.secret },
    body: JSON.stringify({ account }),
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new Fault(response.status === 403 ? denied : 503);
  }
  const result = (await response.json()) as { generation?: unknown } | null;
  const value = result?.generation;
  requireThat(
    typeof value === 'string' && value.trim() && !value.includes('\0') && Buffer.byteLength(value) <= 512,
    503,
  );
  return value;
}

export async function requireGeneration(account: string, expected: string | null) {
  requireThat((await generation(account)) === expected, 401);
}

// Keep the complete approval in one immutable value through the atomic ticket
// exchange. The delegation owner's generation remains independent of the contact.
export function approvalBinding(grant: unknown, session: unknown) {
  requireThat(typeof grant === 'string' && grant && grant.length <= 512, 403);
  requireThat(typeof session === 'string' && session && session.length <= 256, 403);
  return JSON.stringify([grant, session]);
}

export async function requireApproval(account: string, binding: string | null, checkSession = true) {
  const site = hosted();
  if (!site) return requireThat(binding === null, 401);
  requireThat(binding && binding.startsWith('['), 401);
  const [grant, session] = JSON.parse(binding) as unknown[];
  requireThat(approvalBinding(grant, session) === binding, 401);
  const check = async () => {
    const response = await fetch(site.sessionEndpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + site.sessionSecret },
      body: JSON.stringify({ account, session }),
    });
    if (response.status === 204) return;
    await response.body?.cancel();
    throw new Fault(response.status === 403 ? 401 : 503);
  };
  await Promise.all([requireGeneration(account, grant as string), checkSession && check()]);
}
