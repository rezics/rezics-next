import type { KernelClient } from '@rezics/client';
import { readWithin } from '../kernel/read-deadline';
import { readPublicGuidePage } from '../zones/public-guide.server';
import { zoneRouteHref } from '../zones/visit';
import { parseGuideAddress } from './guide-address';

type GuideDestination = { state: 'hidden' | 'failed' } | { state: 'public'; title: string };

/** Share one fresh page per localized route within this lookup. Never substitute a parent or another section. */
export function guideDestinationLookup(client: KernelClient, caller?: AbortSignal) {
  const pages = new Map<string, ReturnType<typeof readPublicGuidePage>>();
  return async (address: string): Promise<GuideDestination> => {
    const guide = parseGuideAddress(address);
    if (!guide) return { state: 'hidden' };
    const key = zoneRouteHref(guide.locale, guide.zoneId, guide.route);
    let pending = pages.get(key);
    if (!pending) {
      pending = readWithin((signal) => readPublicGuidePage(client, guide, signal), caller, 4000).catch(
        () => ({ state: 'failed' }) as const,
      );
      pages.set(key, pending);
    }
    const result = await pending;
    if (result.state !== 'public') return result;
    const heading = guide.focus && result.sections.get(guide.focus);
    if (guide.focus && !heading) return { state: 'hidden' };
    const { page, zone } = result;
    const title = [heading, page, '/' + guide.route, zone !== page && zone].filter(Boolean).join(' · ');
    return { state: 'public', title };
  };
}
