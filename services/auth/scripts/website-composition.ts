/** Trusted host/deployment composition. Never import this module into the browser. */
import { writeFile } from 'node:fs/promises';
import { AI_USAGE_REVIEW_CLIENTS } from '@rezics/auth-contract';
import type { ActionCatalogue } from '../../kernel/src/request/access.ts';
import type { AuthService } from '../src/index.ts';
import { websiteDeploymentScopes } from '../src/website-scopes.ts';

type Registration = Parameters<AuthService['internal']['registerWebsiteClient']>[0];

/** Route declarations resolve operation IDs to action names, including anonymous/private branches. */
export function mountedWebsiteConfiguration(actions: ActionCatalogue) {
  const scopes = websiteDeploymentScopes(actions.keys());
  return { scopes, WEBSITE_SCOPES: scopes.join(' ') };
}

export async function registerUsageReviewers(auth: AuthService, actions: ActionCatalogue) {
  for (const [scope, profile] of Object.entries(AI_USAGE_REVIEW_CLIENTS)) {
    if (!actions.has(scope)) continue;
    if (actions.get(scope)?.anonymous !== false) throw new Error('Invalid usage reviewer authority');
    await auth.internal.registerClient({
      ...profile,
      scopes: [scope],
      firstParty: true,
      mode: 'create-or-match',
    });
  }
}

/** Publish only after Auth accepts the exact registration, never before a failed registration. */
export async function registerWebsiteDeployment(
  auth: AuthService,
  actions: ActionCatalogue,
  registration: Omit<Registration, 'scopes'>,
  configurationFile: string,
) {
  const configuration = mountedWebsiteConfiguration(actions);
  await auth.internal.registerWebsiteClient({ ...registration, scopes: configuration.scopes });
  await writeFile(configurationFile, JSON.stringify({ WEBSITE_SCOPES: configuration.WEBSITE_SCOPES }) + '\n');
  return configuration;
}
