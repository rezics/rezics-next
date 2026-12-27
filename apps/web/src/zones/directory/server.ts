import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { capturePageRead } from '../../features/pages/page-read-failure';
import { getLocale } from '../../paraglide/runtime.js';
import { readZoneDirectoryPage, resolveSiteZone } from './read.server';
import { siteZoneKey } from '../site-entry';
import { zoneDirectorySearch } from './role';

export const loadZoneDirectory = createServerFn({ method: 'GET' })
  .validator(zoneDirectorySearch)
  .handler(({ data }) =>
    capturePageRead(async () => {
      setResponseHeader('cache-control', 'private, no-store');
      const locale = getLocale();
      const { signal } = getRequest();
      const host = await resolveSiteZone('zones', locale, signal);
      if (host.kind !== 'builtin') return host;
      const page = await readZoneDirectoryPage(locale, signal, data);
      return { kind: 'ready' as const, page, locale };
    }),
  );

export const loadSiteZone = createServerFn({ method: 'GET' })
  .validator(siteZoneKey)
  .handler(({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return resolveSiteZone(data, getLocale(), getRequest().signal);
  });
