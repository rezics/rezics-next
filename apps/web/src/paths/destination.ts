import type { PathTarget } from '@rezics/operations/paths';
import { accountLookupHref } from '../subject/subject-href';
import { threadLocation } from '../threads/thread-href';
import { zoneConfiguredRoute, zoneRouteHref } from '../zones/visit';

// Only the owning reader chooses visibility, redirects and canonical presentation.
// Never use a path, a plugin ID or a title as an outgoing URL.
export function targetHref(locale: string, target: PathTarget): string | undefined {
  const id = encodeURIComponent(target.id);
  switch (target.family) {
    case 'account':
      return accountLookupHref(locale, target.handle);
    case 'subject':
      return `/${locale}/subjects/${id}`;
    case 'post':
      return target.threadId ? threadLocation(locale, { id: target.threadId }, undefined, target.id) : undefined;
    case 'thread':
      return threadLocation(locale, { id: target.id });
    case 'realm':
      return `/${locale}/realms/${id}`;
    case 'zone':
      return zoneRouteHref(locale, target.id);
    case 'zone-page':
      if (target.zoneId && target.route !== undefined && zoneConfiguredRoute(target.route) === target.route)
        return zoneRouteHref(locale, target.zoneId, target.route);
      return;
    case 'collection':
      return `/${locale}/collections/${id}`;
    case 'conversation':
      return `/${locale}/conversations/${id}`;
    default:
      return;
  }
}
