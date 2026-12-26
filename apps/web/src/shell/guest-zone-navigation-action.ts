import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../kernel/client';
import { locales } from '../paraglide/runtime.js';
import { anonymousZoneFetch } from '../zones/public-zone-read';
import { siteZoneShortcuts } from './guest-zone-navigation';

export const readShellGuestZones = createServerFn({ method: 'GET' })
  .validator((value: unknown) => locales.find((locale) => locale === value) ?? 'en')
  .handler(async ({ data: locale }) => {
    setResponseHeader('cache-control', 'no-store');
    const { env } = await import('cloudflare:workers');
    return siteZoneShortcuts(
      kernelClient(locale, undefined, anonymousZoneFetch),
      env as Parameters<typeof siteZoneShortcuts>[1],
      locale,
      getRequest().signal,
    );
  });
