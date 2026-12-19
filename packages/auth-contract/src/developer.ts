export const developerClientLimit = 32;
export const developerPlatforms = ['web', 'desktop', 'mobile'] as const;
export type DeveloperPlatform = (typeof developerPlatforms)[number];
export type DeveloperClient = {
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
