import type { ZoneDirectoryPage } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { capturePageRead, pageReadError, PageReadError } from '../../features/pages/page-read-failure';
import { kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import { getLocale } from '../../paraglide/runtime.js';
import { anonymousZoneFetch, readCurrentPublicZone } from '../public-zone-read';
import {
  configuredDirectoryZoneId,
  validDirectoryCursor,
  type DirectoryZoneEnvironment,
  type DirectoryZoneRole,
} from './role';

async function publicDirectoryZoneId(role: DirectoryZoneRole, locale: string, signal: AbortSignal) {
  const id = configuredDirectoryZoneId(env as DirectoryZoneEnvironment, role);
  if (!id) return;
  const client = kernelClient(locale, undefined, anonymousZoneFetch);
  const zone = await readCurrentPublicZone(client, id, signal);
  if (zone?.navigation.some(({ route }) => route === '')) return id;
}

export async function readZoneDirectoryPage(
  locale: string,
  signal: AbortSignal,
  cursor?: string,
): Promise<ZoneDirectoryPage> {
  const client = kernelClient(locale, undefined, anonymousZoneFetch);
  const result = await readWithin(
    (signal) => client.zones.directory.get({ query: cursor ? { cursor } : {}, fetch: { signal } }),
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
  .validator((cursor: unknown) => (validDirectoryCursor(cursor) ? cursor : undefined))
  .handler(({ data: cursor }) =>
    capturePageRead(async () => {
      setResponseHeader('cache-control', 'private, no-store');
      const locale = getLocale();
      const { signal } = getRequest();
      const id = await publicDirectoryZoneId('zones', locale, signal);
      if (id) return { kind: 'zone' as const, id };
      const page = await readZoneDirectoryPage(locale, signal, cursor);
      return { kind: 'ready' as const, page, locale };
    }),
  );

export const loadRealmDirectoryZoneId = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('cache-control', 'private, no-store');
  return (await publicDirectoryZoneId('realms', getLocale(), getRequest().signal)) ?? null;
});
