import { env } from 'cloudflare:workers';
import { createIsomorphicFn } from '@tanstack/react-start';
import { validatePublicOrigin } from '../shell/origin';
import type { RealmPageData } from './realm-page-model';
import { communityPageHead } from './realm-head-data';

export { communityPageHead } from './realm-head-data';

const publicOrigin = createIsomorphicFn()
  .server(() => validatePublicOrigin((env as { PUBLIC_ORIGIN?: string }).PUBLIC_ORIGIN))
  .client(() =>
    validatePublicOrigin(new URL(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href).origin),
  );

export function realmPageHead(page: RealmPageData | undefined, locale: string, path: string) {
  return communityPageHead(page, publicOrigin(), locale, path);
}
