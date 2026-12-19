export const developerClientLimit = 32;
export const developerPlatforms = ['web', 'desktop', 'mobile'] as const;
export type DeveloperPlatform = (typeof developerPlatforms)[number];
export const developerFeedbackKinds = ['identity', 'callback', 'privacy', 'support', 'policy'] as const;
export type DeveloperFeedback = (typeof developerFeedbackKinds)[number];
export type DeveloperPublication = { homepage: string; privacy: string; support: string; listed: boolean };

export const developerClaims = ['profile', 'email'] as const;
export type DeveloperClaim = (typeof developerClaims)[number];
export type ConnectProfile = { name: string | null; preferred_username: string | null };
export type ConnectClaimPreview = {
  profile?: ConnectProfile | null;
  email?: { email: string; email_verified: boolean } | null;
};

export function validDeveloperClaims(value: unknown): value is DeveloperClaim[] {
  return (
    Array.isArray(value) &&
    value.length <= developerClaims.length &&
    value.every((item) => developerClaims.includes(item)) &&
    new Set(value).size === value.length
  );
}

export function validConnectProfile(value: unknown): value is ConnectProfile {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).sort().join(',') !== 'name,preferred_username'
  )
    return false;
  const { name, preferred_username } = value as Record<string, unknown>;
  return (
    (name !== null || preferred_username !== null) &&
    (name === null ||
      (typeof name === 'string' &&
        name.length <= 1024 &&
        !!name.trim() &&
        !/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(name))) &&
    (preferred_username === null ||
      (typeof preferred_username === 'string' && /^[a-z0-9][a-z0-9_-]{1,62}[a-z0-9]$/u.test(preferred_username)))
  );
}

export type DeveloperClient = {
  claims: DeveloperClaim[];
  publication: DeveloperPublication | null;
  feedback: DeveloperFeedback | null;
  app_id: string;
  client_id: string;
  name: string;
  platform: DeveloperPlatform;
  redirect_uri: string;
  status: 'testing' | 'submitted' | 'published' | 'retired';
};
export function developerRedirectUri(value: string): string | null {
  if (!value || value.length > 512 || /[?#]/u.test(value)) return null;
  try {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return null;
    if (url.username || url.password || url.href.length > 512) return null;
    return url.href === value || url.href === value + '/' ? url.href : null;
  } catch {
    return null;
  }
}

export type DirectoryApp = Pick<DeveloperClient, 'app_id' | 'name' | 'platform'> & Omit<DeveloperPublication, 'listed'>;

/** Only the operator can establish publisher control. These are syntax and same-origin checks. */
export function developerPublicUrl(value: unknown, redirectUri?: string): string | null {
  if (typeof value !== 'string' || value.length > 256) return null;
  const canonical = developerRedirectUri(value);
  if (!canonical || !canonical.startsWith('https://') || canonical.length > 256) return null;
  const { hostname, origin } = new URL(canonical);
  if (
    !hostname.includes('.') ||
    hostname.endsWith('.localhost') ||
    !/^[a-z0-9.-]+\.[a-z][a-z0-9-]*$/u.test(hostname) ||
    hostname.split('.').some((label) => !label || label.length > 63 || label.startsWith('-') || label.endsWith('-'))
  )
    return null;
  if (redirectUri !== undefined) {
    if (developerRedirectUri(redirectUri) !== redirectUri || new URL(redirectUri).origin !== origin) return null;
  }
  return canonical;
}

export function developerPublication(value: unknown, redirectUri?: string): DeveloperPublication | null {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).sort().join(',') !== 'homepage,listed,privacy,support'
  )
    return null;
  const fields = value as Record<string, unknown>;
  const homepage = developerPublicUrl(fields.homepage, redirectUri);
  if (!homepage || typeof fields.listed !== 'boolean') return null;
  const privacy = developerPublicUrl(fields.privacy, homepage);
  const support = developerPublicUrl(fields.support, homepage);
  if (!privacy || !support) return null;
  return { homepage, privacy, support, listed: fields.listed };
}

export function validDeveloperName(value: string) {
  return value.length > 0 && value.length <= 80 && value === value.trim() && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value);
}

/** Reserved browser sign-in namespace. This shape is never proof of a registration. */
export function isDeveloperClientId(id: string): boolean {
  return /^app-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
}

/** A login can resume a local review. Only the issuer resolves a registered external callback. */
export function developerReturn(value: string | null): string | null {
  if (value === '/developers') return value;
  if (!value?.startsWith('/connect/authorize?') || value.includes('#') || value.length > 2100) return null;
  const parameters = new URLSearchParams(value.slice('/connect/authorize?'.length));
  if (!isDeveloperClientId(parameters.get('client_id') ?? '')) return null;
  return `/connect/authorize?${parameters}`;
}
