import { decodePreferencePage, isSidebarSettings, type SidebarSettings } from '@rezics/client';
import type { QueryClient } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { confirmAccountPreferenceVersion } from '../editor/preference-version';
import { kernelClient, requestLocale } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { loadShellCommunities, type ShellCommunities } from './community-navigation';
import { defaultSidebar, sidebarSubscriptions } from './sidebar-model';

export type { SidebarSettings };
type SidebarSnapshot = { subject: string; settings: SidebarSettings | null; editable: boolean; version: string };
export type InitialSidebar = { snapshot: SidebarSnapshot; follows?: Promise<ShellCommunities | null> };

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
  return { subject, preferences, authorization, signal: request.signal };
}

// Preserve list order but ignore JSON object key order, which can change between a PATCH and a database read.
async function fingerprint(settings: SidebarSettings | null) {
  const layout = JSON.stringify(settings, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : value,
  );
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(layout));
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

/** Only the admitted shell requests a preview. A saved layout still chooses its own reads in the browser. */
export const readInitialSidebar = createServerFn({ method: 'GET' })
  .validator((subject: unknown) => {
    if (typeof subject !== 'string' || !subject || subject.length > 256) throw new Error('Invalid viewer');
    return subject;
  })
  .handler(async ({ data }): Promise<InitialSidebar> => {
    const locale = requestLocale(getRequest()) ?? 'en';
    const owner = await sidebarOwner(data);
    const snapshot = await readCurrent(owner);
    owner.signal.throwIfAborted();
    if (snapshot.settings !== null) return { snapshot };
    // Keep the preferences usable while the independently fallible first windows settle.
    async function preview(): Promise<ShellCommunities | null> {
      try {
        const types = sidebarSubscriptions(defaultSidebar, false);
        const page = await loadShellCommunities(kernelClient(), owner.authorization, types, locale, owner.signal);
        return { subject: owner.subject, locale, ...page };
      } catch {
        return null;
      }
    }
    return { snapshot, follows: preview() };
  });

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
        headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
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
