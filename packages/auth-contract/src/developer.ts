export const developerClientLimit = 32;
export const developerPlatforms = ['web', 'desktop', 'mobile'] as const;
export type DeveloperPlatform = (typeof developerPlatforms)[number];
export const developerFeedbackKinds = ['identity', 'callback', 'privacy', 'support', 'policy'] as const;
export type DeveloperFeedback = (typeof developerFeedbackKinds)[number];
export type DeveloperPublication = { homepage: string; privacy: string; support: string; listed: boolean };

export const developerClaims = ['profile', 'email', 'reading_status'] as const;
export type DeveloperClaim = (typeof developerClaims)[number];
export type ConnectProfile = { name: string | null; preferred_username: string | null };
export type ConnectClaimPreview = {
  reading_status?: import('./reading-preview.ts').ConnectReadingPreview | null;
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

export type DeveloperOrganization = { organization_id: string; handle: string };

export function isDeveloperOrganizationId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(value)
  );
}

export function validDeveloperOrganization(value: unknown): value is DeveloperOrganization {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== 2 ||
    !Object.hasOwn(value, 'organization_id') ||
    !Object.hasOwn(value, 'handle')
  )
    return false;
  const { organization_id, handle } = value as Record<string, unknown>;
  return (
    isDeveloperOrganizationId(organization_id) &&
    typeof handle === 'string' &&
    /^[a-z0-9][a-z0-9_-]{1,62}[a-z0-9]$/u.test(handle)
  );
}

export function developerOrganizationTarget(id: string): string {
  if (!isDeveloperOrganizationId(id)) throw new TypeError('Invalid organization ID');
  return '/developers?organization_id=' + id;
}

export type DirectoryApp = { organization: DeveloperOrganization | null } & Pick<
  DeveloperClient,
  'app_id' | 'name' | 'platform'
> &
  Omit<DeveloperPublication, 'listed'>;

export const directorySelectionLimit = 4;

export function isDirectoryAppId(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
  );
}

export function directoryAppTarget(id: string): string {
  if (!isDirectoryAppId(id)) throw new TypeError('Invalid directory application');
  return '/apps?app_id=' + id;
}

export function validDirectoryApp(value: unknown): value is DirectoryApp {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).sort().join(',') !== 'app_id,homepage,name,organization,platform,privacy,support'
  )
    return false;
  const { app_id, name, platform, organization, homepage, privacy, support } = value as Record<string, unknown>;
  const links = developerPublication({ homepage, privacy, support, listed: true });
  return (
    isDirectoryAppId(app_id) &&
    typeof name === 'string' &&
    validDeveloperName(name) &&
    developerPlatforms.some((key) => key === platform) &&
    (organization === null || validDeveloperOrganization(organization)) &&
    !!links &&
    links.homepage === homepage &&
    links.privacy === privacy &&
    links.support === support
  );
}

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
  const prefix = '/developers?organization_id=';
  if (value?.startsWith(prefix)) return isDeveloperOrganizationId(value.slice(prefix.length)) ? value : null;
  if (!value?.startsWith('/connect/authorize?') || value.includes('#') || value.length > 2100) return null;
  const parameters = new URLSearchParams(value.slice('/connect/authorize?'.length));
  if (!isDeveloperClientId(parameters.get('client_id') ?? '')) return null;
  return `/connect/authorize?${parameters}`;
}
