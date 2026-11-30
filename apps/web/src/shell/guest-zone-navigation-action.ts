import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../kernel/client';
import { locales } from '../paraglide/runtime.js';
import { anonymousZoneFetch } from '../zones/public-zone-read';
import { guestSidebarZoneIds, loadShellGuestZones } from './guest-zone-navigation';

export const readShellGuestZones = createServerFn({ method: 'GET' })
  .validator((value: unknown) => locales.find((locale) => locale === value) ?? 'en')
  .handler(async ({ data: locale }) => {
    setResponseHeader('cache-control', 'no-store');
    const { env } = await import('cloudflare:workers');
    const ids = guestSidebarZoneIds((env as { GUEST_SIDEBAR_ZONE_IDS?: string }).GUEST_SIDEBAR_ZONE_IDS);
    if (ids.length === 0) return [];
    return loadShellGuestZones(kernelClient(locale, undefined, anonymousZoneFetch), ids, locale, getRequest().signal);
  });
