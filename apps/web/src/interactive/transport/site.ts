import { websiteOriginFields } from '../../../../../packages/auth-contract/src/website-origins.ts';
import type { SessionEnv } from '../../session/client.ts';
import { interactiveAction } from './origin.ts';

export type InteractiveOrigins = Pick<
  Partial<SessionEnv>,
  | 'INTERACTIVE_RENDERER_ORIGIN'
  | 'SITE_ORIGINS'
  | 'PUBLIC_ORIGIN'
  | 'AUTH_ISSUER'
  | 'NATIVE_SIGN_IN_ORIGIN'
  | 'KERNEL_ORIGIN'
>;

/** Keep the renderer outside every configured site, including a secondary site on a different domain. */
export function siteAction(site: string, env: InteractiveOrigins) {
  const renderer = env.INTERACTIVE_RENDERER_ORIGIN;
  if (!renderer || !env.SITE_ORIGINS) return;
  const registered = websiteOriginFields(env.SITE_ORIGINS)?.map((origin) => origin.trim());
  if (
    !registered?.includes(site) ||
    new Set(registered).size !== registered.length ||
    !registered.every((origin) => interactiveAction(origin, renderer))
  )
    return;
  for (const peer of [env.PUBLIC_ORIGIN, env.AUTH_ISSUER, env.NATIVE_SIGN_IN_ORIGIN, env.KERNEL_ORIGIN]) {
    if (!peer) continue;
    try {
      if (!interactiveAction(new URL(peer).origin, renderer)) return;
    } catch {
      return;
    }
  }
  return renderer + '/launch';
}
