import { securityScopeLimit } from '@rezics/auth-contract';
import { createAuthHost, type AuthHostOptions } from './host.ts';
import type { AuthServiceOptions, WebsiteClientRegistration } from './index.ts';
import { issuerOrigin } from './issuer.ts';
import { websiteEndpoints } from './website-origins.ts';
import { websiteDeploymentScopes } from './website-scopes.ts';
import type { WorkflowContext } from './workflows.ts';

export { websiteDeploymentScopes };

/** A deployment uses the mounted catalogue, including anonymous/private branches. */
type SiteActions = NonNullable<AuthServiceOptions['siteActions']>;

export type AuthWebsiteDeployment = {
  /** Main followed by explicitly registered Website origins, excluding redirect-only aliases. */
  origins: readonly string[];
  publicJwks: WebsiteClientRegistration['publicJwks'];
};

export type AuthDeploymentConfiguration = {
  issuer: string;
  audience: string;
  kernelOrigin: string;
  turnstileSiteKey: string;
  website: AuthWebsiteDeployment;
};

/** External deployment configuration is admitted before any native state changes. */
export function authDeploymentConfiguration(configuration: AuthDeploymentConfiguration, actions: SiteActions) {
  issuerOrigin(configuration.issuer);
  const audience = issuerOrigin(configuration.audience);
  if (audience.protocol !== 'https:') throw new Error('Auth audience must be an HTTPS origin');
  issuerOrigin(configuration.kernelOrigin);
  if (!configuration.turnstileSiteKey) throw new Error('Turnstile site key is required');
  const endpoints = websiteEndpoints(configuration.website.origins, configuration.issuer.startsWith('https:'));
  const scopes = websiteDeploymentScopes(actions.keys());
  return {
    registration: {
      publicJwks: configuration.website.publicJwks,
      ...endpoints.registration,
      scopes,
    } satisfies WebsiteClientRegistration,
    authPages: {
      SITE_ORIGINS: endpoints.SITE_ORIGINS,
      AUTH_SECURITY_SCOPE_CONFIGURATION: `catalogue:${securityScopeLimit(actions.keys())}`,
      TURNSTILE_SITE_KEY: configuration.turnstileSiteKey,
    },
    website: {
      AUTH_ISSUER: configuration.issuer,
      API_RESOURCE: configuration.audience,
      WEBSITE_CLIENT_ID: 'rezics-website',
      WEBSITE_SCOPES: scopes.join(' '),
      SITE_ORIGINS: endpoints.SITE_ORIGINS,
      KERNEL_ORIGIN: configuration.kernelOrigin,
    },
  };
}

export type AuthDeploymentOptions<Context = WorkflowContext> = {
  host: AuthHostOptions<Context> & {
    siteActions: SiteActions;
    turnstile: NonNullable<AuthHostOptions['turnstile']>;
    /** The installed private delivery adapter receives the original native URL and identity. */
    recoveryDelivery: NonNullable<AuthServiceOptions['recoveryDelivery']>;
  };
  kernelOrigin: string;
  turnstileSiteKey: string;
  website: AuthWebsiteDeployment;
};

/** Construct, register and start one host before publishing its nonsecret bindings.
 * The website signing key remains a separate Web Worker secret. Delivery uses the
 * native callback and custody contract; this layer does not resend or store mail.
 */
export async function createAuthDeployment<Context = WorkflowContext>(options: AuthDeploymentOptions<Context>) {
  const configuration = authDeploymentConfiguration(
    {
      issuer: options.host.issuer,
      audience: options.host.audience,
      kernelOrigin: options.kernelOrigin,
      turnstileSiteKey: options.turnstileSiteKey,
      website: options.website,
    },
    options.host.siteActions,
  );
  const host = await createAuthHost(options.host);
  try {
    await host.service.internal.registerWebsiteClient(configuration.registration);
    await host.start();
  } catch (error) {
    await host.stop();
    throw error;
  }
  return { host, authPages: configuration.authPages, website: configuration.website };
}
