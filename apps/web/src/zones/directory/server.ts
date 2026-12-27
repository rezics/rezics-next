import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { capturePageRead } from '../../features/pages/page-read-failure';
import { getLocale } from '../../paraglide/runtime.js';
import { publicDirectoryZoneId, readZoneDirectoryPage, resolveBooksZone } from './read.server';
import { zoneDirectorySearch } from './role';

export const loadZoneDirectory = createServerFn({ method: 'GET' })
  .validator(zoneDirectorySearch)
  .handler(({ data }) =>
    capturePageRead(async () => {
      setResponseHeader('cache-control', 'private, no-store');
      const locale = getLocale();
      const { signal } = getRequest();
      const id = await publicDirectoryZoneId('zones', locale, signal);
      if (id) return { kind: 'zone' as const, id };
      const page = await readZoneDirectoryPage(locale, signal, data);
      return { kind: 'ready' as const, page, locale };
    }),
  );

export const loadRealmDirectoryZoneId = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('cache-control', 'private, no-store');
  return (await publicDirectoryZoneId('realms', getLocale(), getRequest().signal)) ?? null;
});

export const loadCatalogueZoneId = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('cache-control', 'private, no-store');
  return (await publicDirectoryZoneId('catalogue', getLocale(), getRequest().signal)) ?? null;
});

export const loadBooksZone = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('cache-control', 'private, no-store');
  return resolveBooksZone(getLocale(), getRequest().signal);
});
