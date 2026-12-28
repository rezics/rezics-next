import { signInPageQueryFits } from '@rezics/auth-contract';
import { websiteOriginFields } from '../../../packages/auth-contract/src/website-origins.ts';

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

/** Main is first. A malformed projection disables the entire set of Website exits. */
export function websiteOrigins(configured: string | undefined): string[] {
  const sites = configured && websiteOriginFields(configured);
  if (!sites || new Set(sites).size !== sites.length) return [];
  const origins: string[] = [];
  for (const site of sites) {
    const origin = websiteOrigin(site);
    if (!origin || origin.includes('*') || (sites.length > 1 && origin !== site)) return [];
    const url = new URL(origin);
    if (url.hostname.length > 253) return [];
    if (url.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return [];
    origins.push(origin);
  }
  return origins;
}

/** Match an installed callback exactly. No request value supplies a navigation origin. */
export function websiteSignInRequest(query: string, configured: string | undefined) {
  if (!signInPageQueryFits(query)) return undefined;
  const fields = new URLSearchParams(query);
  const callback = fields.get('redirect_uri');
  const origin = websiteOrigins(configured).find((site) => callback === `${site}/auth/callback`);
  if (!origin) return undefined;
  const exactFields = {
    client_id: 'rezics-website',
    redirect_uri: `${origin}/auth/callback`,
    response_type: 'code',
    code_challenge_method: 'S256',
  };
  if (
    ['return_to', 'account_operation', 'management_operation', 'organization_delete', 'reading'].some((key) =>
      fields.has(key),
    )
  )
    return undefined;
  for (const [key, expected] of Object.entries(exactFields)) {
    const values = fields.getAll(key);
    if (values.length !== 1 || values[0] !== expected) return undefined;
  }
  for (const key of ['state', 'nonce', 'code_challenge']) {
    const values = fields.getAll(key);
    if (values.length !== 1 || !oidcValue.test(values[0] ?? '')) return undefined;
  }
  const cancellation = new URL('/auth/callback', origin);
  cancellation.searchParams.set('error', 'access_denied');
  cancellation.searchParams.set('state', fields.get('state')!);
  return { cancelHref: cancellation.href };
}

export function recoveryEntryHref(query: string, configured: string | undefined): string {
  // Carry only a navigation marker. Website creates a fresh authorization transaction after recovery.
  return websiteSignInRequest(query, configured) ? websiteRecoveryPath : '/recovery';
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
  configured: string | undefined,
): string {
  // The mail marker carries no site identity. Never infer one from a previous tab's authorization.
  const origin = continuation === 'website' ? websiteOrigins(configured)[0] : null;
  return origin ? `${origin}/auth/sign-in?resume_recovery=1` : '/login';
}
