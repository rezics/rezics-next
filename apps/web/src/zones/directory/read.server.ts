import type { ZoneDirectoryPage } from '@rezics/client';
import { env } from 'cloudflare:workers';
import { pageReadError, PageReadError } from '../../features/pages/page-read-failure';
import { kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import { anonymousZoneFetch, readPublicZoneHome } from '../public-zone-read';
import { siteZoneBindings, type SiteZone, type SiteZoneEnvironment, type SiteZoneKey } from '../site-entry';
import type { ZoneDirectorySearch } from './role';

export async function resolveSiteZone(key: SiteZoneKey, locale: string, signal: AbortSignal): Promise<SiteZone> {
  const host = siteZoneBindings(env as SiteZoneEnvironment).targets.get(key);
  if (!host) return { kind: 'unavailable' };
  if (host.kind !== 'configured') return host;
  const client = kernelClient(locale, undefined, anonymousZoneFetch);
  const home = await readPublicZoneHome(client, host.id, signal);
  return home ? { kind: 'zone', id: home.id } : { kind: 'unavailable' };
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
