import type { WebsiteClientRegistration } from './index.ts';
import { issuerOrigin } from './issuer.ts';

/** Public deployment inputs for the one confidential Website client. Main comes first. */
export function websiteEndpoints(origins: readonly string[], httpsRequired: boolean) {
  if (!origins.length || origins.length > 8 || new Set(origins).size !== origins.length)
    throw new Error('Website requires one to eight distinct origins');
  for (const origin of origins) {
    const site = issuerOrigin(origin);
    if (/[,*]/.test(site.hostname) || site.hostname.length > 253 || (httpsRequired && site.protocol !== 'https:'))
      throw new Error('Website requires exact origins and HTTPS for an HTTPS issuer');
  }
  return {
    origins,
    SITE_ORIGINS: origins.join(','),
    registration: {
      redirectUris: origins.map((origin) => `${origin}/auth/callback`),
      postLogoutRedirectUris: origins.map((origin) => `${origin}/`),
    } satisfies Pick<WebsiteClientRegistration, 'redirectUris' | 'postLogoutRedirectUris'>,
  };
}
