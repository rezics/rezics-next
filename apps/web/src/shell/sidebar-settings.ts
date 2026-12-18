import { decodePreferencePage, isSidebarSettings, type SidebarSettings } from '@rezics/client';
import type { QueryClient } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { confirmAccountPreferenceVersion } from '../editor/preference-version';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { settingsCommandKeyHeader } from '../settings/command-headers';

export type { SidebarSettings };
type SidebarSnapshot = { subject: string; settings: SidebarSettings | null; editable: boolean; version: string };

export function confirmSidebarPreferenceVersion(
  client: QueryClient,
  snapshot: Pick<SidebarSnapshot, 'subject' | 'version'>,
) {
  confirmAccountPreferenceVersion(client, snapshot.subject, Number.parseInt(snapshot.version, 10));
}

async function sidebarOwner(expected?: string) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  await prepareSession(request, env as Partial<SessionEnv>);
  const subject = sessionSubject(request);
  const authorization = viewerCredential(request);
  if (!subject || !authorization || (expected !== undefined && expected !== subject))
    throw new Error('Sidebar account unavailable');
  const preferences = kernelClient(undefined, authorization).accounts({ accountId: subject }).preferences;
  return { subject, preferences, signal: request.signal };
}

// Preserve list order but ignore JSON object key order, which can change between a PATCH and a database read.
async function fingerprint(settings: SidebarSettings | null) {
  const layout = settings && [
    settings.sections.map(({ id, title, visible, collapsed, limit, items }) => [
      id,
      title,
      visible,
      collapsed,
      limit,
      items,
    ]),
    settings.favorites,
    settings.hidden,
    settings.directories.zone,
    settings.directories.realm,
  ];
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(layout)));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function snapshot(subject: string, value: unknown): Promise<SidebarSnapshot> {
  const page = decodePreferencePage(value);
  if (!page?.allowedActions.read.allowed || page.sidebar === undefined) throw new Error('Sidebar settings unavailable');
  const settings = page.sidebar;
  return {
    subject,
    settings,
    editable: page.allowedActions.update.allowed,
    version: `${page.version}.${await fingerprint(settings)}`,
  };
}

async function readCurrent({ subject, preferences, signal }: Awaited<ReturnType<typeof sidebarOwner>>) {
  const result = await preferences.get({ fetch: { signal } });
  if (result.error) throw new Error('Sidebar settings unavailable');
  return snapshot(subject, result.data);
}

export const readSidebarSettings = createServerFn({ method: 'GET' }).handler(async () =>
  readCurrent(await sidebarOwner()),
);

export const saveSidebarSettings = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid sidebar change');
    const { subject, settings, version } = input as Record<string, unknown>;
    if (
      typeof subject !== 'string' ||
      !subject ||
      typeof version !== 'string' ||
      !/^\d{1,10}\.[a-f0-9]{64}$/.test(version) ||
      (settings !== null && !isSidebarSettings(settings))
    )
      throw new Error('Invalid sidebar change');
    return { subject, settings, version };
  })
  .handler(async ({ data }): Promise<SidebarSnapshot> => {
    const owner = await sidebarOwner(data.subject);
    const write = (version: string) => {
      const body = { expectedVersion: Number.parseInt(version, 10), sidebar: data.settings };
      return owner.preferences.patch(body, {
        headers: { 'idempotency-key': settingsCommandKeyHeader(crypto.randomUUID()) },
        fetch: { signal: owner.signal },
      });
    };
    const desired = await fingerprint(data.settings);
    let result = await write(data.version);
    if (result.status === 409) {
      // Another preference can advance the account version. Retry once only if this layout is unchanged.
      const current = await readCurrent(owner);
      if (current.version.endsWith(desired)) return current;
      if (current.version.split('.')[1] !== data.version.split('.')[1]) throw new Error('Sidebar settings changed');
      result = await write(current.version);
    }
    if (result.error) throw new Error('Could not save sidebar settings');
    // Command receipts acknowledge a particular write. Only a fresh owner read confirms the current layout.
    const confirmed = await readCurrent(owner);
    if (!confirmed.version.endsWith(desired)) throw new Error('Sidebar settings changed');
    return confirmed;
  });
