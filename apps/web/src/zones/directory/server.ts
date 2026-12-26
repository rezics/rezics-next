import type { ZoneDirectoryPage } from '@rezics/client';
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { capturePageRead, pageReadError, PageReadError } from '../../features/pages/page-read-failure';
import { kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import { getLocale } from '../../paraglide/runtime.js';
import { anonymousZoneFetch, readCurrentPublicZone } from '../public-zone-read';
import {
  configuredDirectoryZoneId,
  zoneDirectorySearch,
  type DirectoryZoneEnvironment,
  type DirectoryZoneRole,
  type ZoneDirectorySearch,
} from './role';

async function publicDirectoryZoneId(
  role: DirectoryZoneRole | 'catalogue' | 'books',
  locale: string,
  signal: AbortSignal,
) {
  const id = configuredDirectoryZoneId(env as DirectoryZoneEnvironment, role);
  if (!id) return;
  const client = kernelClient(locale, undefined, anonymousZoneFetch);
  const zone = await readCurrentPublicZone(client, id, signal);
  if (zone?.navigation.some(({ route }) => route === '')) return id;
}

export async function readZoneDirectoryPage(
  locale: string,
  signal: AbortSignal,
  query: ZoneDirectorySearch,
): Promise<ZoneDirectoryPage> {
  const client = kernelClient(locale, undefined, anonymousZoneFetch);
  const result = await readWithin(
    (signal) => client.zones.directory.get({ query, fetch: { signal } }),
    signal,
    5_000,
  ).catch((error: unknown) => {
    signal.throwIfAborted();
    if (error instanceof DOMException && error.name === 'TimeoutError')
      throw new PageReadError('deadline_exceeded', 503);
    throw error;
  });
  if (result.status !== 200 || !result.data) {
    throw pageReadError(result.error?.value, result.status, result.headers);
  }
  return result.data;
}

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

export type BooksZone = { kind: 'builtin' } | { kind: 'zone'; id: string } | { kind: 'unavailable' };

/** An explicit binding never widens to the built-in catalogue if its host disappears. */
export const resolveBooksZone = createServerOnlyFn(async (locale: string, signal: AbortSignal): Promise<BooksZone> => {
  if ((env as DirectoryZoneEnvironment).BOOKS_ZONE_ID === undefined) return { kind: 'builtin' };
  const id = await publicDirectoryZoneId('books', locale, signal);
  return id ? { kind: 'zone', id } : { kind: 'unavailable' };
});

export const loadBooksZone = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('cache-control', 'private, no-store');
  return resolveBooksZone(getLocale(), getRequest().signal);
});
