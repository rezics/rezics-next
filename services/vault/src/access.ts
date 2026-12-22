import { Fault, requireThat } from './store.ts';

const { VAULT_WEBSITE, VAULT_PAIRING_SECRET, VAULT_ACCESS_ORIGIN, VAULT_ACCESS_SECRET, VAULT_ISSUER } = process.env;

function origin(value: string, purpose: 'website' | 'access') {
  const url = new URL(value);
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const privateService = purpose === 'access' && value === 'http://platform:8080';
  requireThat(url.origin === value && (url.protocol === 'https:' || local || privateService), 503);
  return url;
}

// Missing or mixed hosted bindings must never select the independent OIDC flow.
export function hosted() {
  if (!VAULT_WEBSITE && !VAULT_PAIRING_SECRET && !VAULT_ACCESS_ORIGIN && !VAULT_ACCESS_SECRET) {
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
      VAULT_ACCESS_SECRET !== VAULT_PAIRING_SECRET,
    503,
  );
  return {
    website: origin(VAULT_WEBSITE, 'website'),
    pairingSecret: VAULT_PAIRING_SECRET,
    endpoint: new URL('/internal/vault/access', origin(VAULT_ACCESS_ORIGIN, 'access')),
    secret: VAULT_ACCESS_SECRET,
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
