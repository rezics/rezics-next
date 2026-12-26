import type { ZoneDirectoryPage } from '@rezics/client';
import { env } from 'cloudflare:workers';
import { pageReadError, PageReadError } from '../../features/pages/page-read-failure';
import { kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import { anonymousZoneFetch, readCurrentPublicZone } from '../public-zone-read';
import {
  configuredDirectoryZoneId,
  type BooksZone,
  type DirectoryZoneEnvironment,
  type DirectoryZoneRole,
  type ZoneDirectorySearch,
} from './role';

export async function publicDirectoryZoneId(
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

/** An explicit binding never widens to the built-in catalogue if its host disappears. */
export async function resolveBooksZone(locale: string, signal: AbortSignal): Promise<BooksZone> {
  if ((env as DirectoryZoneEnvironment).BOOKS_ZONE_ID === undefined) return { kind: 'builtin' };
  const id = await publicDirectoryZoneId('books', locale, signal);
  return id ? { kind: 'zone', id } : { kind: 'unavailable' };
}
