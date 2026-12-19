export type RecoveryContinuation = 'website';

const websiteRecoveryPath = '/recovery?continue=website';
const oidcValue = /^[A-Za-z0-9_-]{43}$/u;

export function websiteOrigin(configured: string | undefined): string | null {
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (
      (url.protocol !== 'https:' && url.protocol !== 'http:') ||
      (configured !== url.origin && configured !== `${url.origin}/`)
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function recoveryEntryHref(query: string, configuredOrigin: string | undefined): string {
  const origin = websiteOrigin(configuredOrigin);
  if (!origin || query.length > 4096) return '/recovery';
  const fields = new URLSearchParams(query);
  const exactFields = {
    client_id: 'rezics-website',
    redirect_uri: `${origin}/auth/callback`,
    response_type: 'code',
    code_challenge_method: 'S256',
  };
  if (['return_to', 'account_operation', 'management_operation', 'organization_delete'].some((key) => fields.has(key)))
    return '/recovery';
  for (const [key, expected] of Object.entries(exactFields)) {
    const values = fields.getAll(key);
    if (values.length !== 1 || values[0] !== expected) return '/recovery';
  }
  for (const key of ['state', 'nonce', 'code_challenge']) {
    const values = fields.getAll(key);
    if (values.length !== 1 || !oidcValue.test(values[0] ?? '')) return '/recovery';
  }
  // Carry only a navigation marker. Website creates a fresh authorization transaction after recovery.
  return websiteRecoveryPath;
}

export function recoveryContinuation(search: string): RecoveryContinuation | undefined {
  const fields = new URLSearchParams(search);
  return fields.size === 1 && fields.get('continue') === 'website' ? 'website' : undefined;
}

export function recoveryRestartHref(continuation: RecoveryContinuation | undefined): string {
  return continuation === 'website' ? websiteRecoveryPath : '/recovery';
}

export function recoverySignInHref(
  continuation: RecoveryContinuation | undefined,
  configuredOrigin: string | undefined,
): string {
  const origin = continuation === 'website' ? websiteOrigin(configuredOrigin) : null;
  return origin ? `${origin}/auth/sign-in?resume_recovery=1` : '/login';
}
