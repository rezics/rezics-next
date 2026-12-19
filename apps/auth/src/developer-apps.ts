import { isDeveloperClientId } from '@rezics/auth-contract';
import { authPostBounded } from './api';

export const clientLimit = 32;
export const platforms = ['web', 'desktop', 'mobile'] as const;
export type Platform = (typeof platforms)[number];
export type Client = {
  app_id: string;
  client_id: string;
  name: string;
  platform: Platform;
  redirect_uri: string;
  status: 'testing' | 'submitted' | 'published' | 'retired';
};
export type Inventory = { account_id: string; apps: Client[] };
export type Registration = Pick<Client, 'name' | 'platform' | 'redirect_uri'> & { app_id?: string };
export type Change = ({ action: 'create' } & Registration) | { action: 'submit' | 'retire'; client_id: string };
export type Command = { action: 'list' } | (Change & { account_id: string });
export type Result =
  | { kind: 'ready'; inventory: Inventory }
  | { kind: 'signedOut' | 'denied' | 'invalid' | 'conflict' | 'limited' | 'unavailable' };

export function redirectUri(value: string): string | null {
  if (!value || value.length > 512 || /[?#]/u.test(value)) return null;
  try {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return null;
    if (url.username || url.password || url.href.length > 512) return null;
    return url.href === value || url.href === value + '/' ? url.href : null;
  } catch {
    return null;
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 && !/\s/u.test(value);
}

export function validName(value: string) {
  return value.length > 0 && value.length <= 80 && value === value.trim() && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value);
}

function client(value: unknown): value is Client {
  if (!record(value)) return false;
  const { app_id, client_id, name, platform, redirect_uri, status } = value;
  return (
    identifier(app_id) &&
    typeof client_id === 'string' &&
    isDeveloperClientId(client_id) &&
    typeof name === 'string' &&
    validName(name) &&
    platforms.some((option) => option === platform) &&
    typeof redirect_uri === 'string' &&
    redirectUri(redirect_uri) === redirect_uri &&
    (status === 'testing' || status === 'submitted' || status === 'published' || status === 'retired')
  );
}

function inventory(value: unknown): value is Inventory {
  if (!record(value) || !identifier(value.account_id) || !Array.isArray(value.apps) || value.apps.length > clientLimit)
    return false;
  const names = new Map<string, string>();
  const clientIds = new Set<string>();
  for (const row of value.apps) {
    if (!client(row) || clientIds.has(row.client_id)) return false;
    if (names.has(row.app_id) && names.get(row.app_id) !== row.name) return false;
    names.set(row.app_id, row.name);
    clientIds.add(row.client_id);
  }
  return true;
}

export async function developerRequest(command: Command, signal: AbortSignal): Promise<Result> {
  const result = await authPostBounded('/developer/apps', command, 64 * 1024, signal);
  if (result.ok && inventory(result.body)) return { kind: 'ready', inventory: result.body };
  if (!result.ok && record(result.body) && typeof result.body.error === 'string') {
    if (result.status === 401) return { kind: 'signedOut' };
    if (result.status === 403) return { kind: 'denied' };
    if (result.status === 409) return { kind: 'conflict' };
    if (result.status === 429) return { kind: 'limited' };
    if (result.status === 400) return { kind: 'invalid' };
  }
  return { kind: 'unavailable' };
}

// A successful HTTP reply alone cannot identify which registration changed.
export function changedClient(before: Inventory, after: Inventory, change: Change): Client | undefined {
  if (after.account_id !== before.account_id) return;
  if (change.action === 'create') {
    const candidates = after.apps.filter(
      (row) =>
        row.status === 'testing' &&
        row.name === change.name &&
        row.platform === change.platform &&
        row.redirect_uri === change.redirect_uri &&
        (change.app_id ? row.app_id === change.app_id : !before.apps.some((old) => old.app_id === row.app_id)) &&
        !before.apps.some((old) => old.client_id === row.client_id),
    );
    return candidates.length === 1 ? candidates[0] : undefined;
  }
  const previous = before.apps.find((row) => row.client_id === change.client_id);
  if (!previous) return;
  return after.apps.find(
    (row) =>
      row.client_id === change.client_id &&
      row.app_id === previous.app_id &&
      row.redirect_uri === previous.redirect_uri &&
      row.platform === previous.platform &&
      row.name === previous.name &&
      row.status === (change.action === 'submit' ? 'submitted' : 'retired'),
  );
}
