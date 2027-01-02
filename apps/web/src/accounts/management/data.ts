import { referenceId } from '../../subject/pasted-reference';
import type { KernelClient } from '@rezics/client';
import type { ManagedAuthNavigation } from './auth-navigation';
import type { AccountIdentity as Identity } from '../reference';
import { readNativeWindow } from '@rezics/ui/lib/read-native-window';
import { readWithin } from './read-deadline';

export type { Identity };
export type DirectoryNavigation = { state: 'admitted' | 'unavailable' | 'concealed' };
export type Responsibility = {
  reservationId: string;
  accountId: string;
  account: Identity | null;
  state: 'current' | 'reconciling';
  navigation?: DirectoryNavigation;
};
export type Inventory = {
  account: Identity;
  viewer: { state: 'current'; account: Identity };
  organizations: {
    state: 'ready' | 'preparing';
    items: { account: Identity; role: 'owner' | 'member'; navigation?: DirectoryNavigation }[];
    next: string | null;
  };
  responsibilities: { items: Responsibility[]; next: string | null };
};
export type Detail = {
  account: Identity;
  self: boolean;
  role: 'owner' | 'member' | null;
  operator: Identity | null;
  relation: { operatorAccountId: string; reservationId: string; version: string } | null;
  members: {
    state: 'ready' | 'denied';
    items: { accountId: string; account: Identity | null; role: 'owner' | 'member' }[];
    next: string | null;
  };
  responsibilities: Inventory['responsibilities'] | null;
};
export type PageFailure = { state: 'denied' | 'unavailable' | 'preparing' | 'missing' | 'signed-out' };
export type Page<T> =
  | {
      state: 'ready';
      value: T;
      issuer: string | null;
      organizationsAvailable: boolean | null;
      authNavigation?: ManagedAuthNavigation;
    }
  | PageFailure;
export type DetailLoad = PageFailure | { state: 'ready'; value: Detail; authActions?: unknown };
export type Cursors = { organizationsCursor?: string; operatorsCursor?: string; membersCursor?: string };

// Detail pagination must never send a directory coordinate as its own operator cursor.
export type ManagementSearch = Cursors & { claimSubject?: string; fromOrganizations?: string; fromOperators?: string };

export function readCursors(value: Record<string, unknown>): ManagementSearch {
  const result: ManagementSearch = {};
  if (typeof value.claimSubject === 'string' && referenceId.test(value.claimSubject))
    result.claimSubject = value.claimSubject;
  for (const key of [
    'organizationsCursor',
    'operatorsCursor',
    'membersCursor',
    'fromOrganizations',
    'fromOperators',
  ] as const) {
    const cursor = value[key];
    if (typeof cursor === 'string' && cursor.length > 0 && cursor.length <= 4096) result[key] = cursor;
  }
  return result;
}

export function failure(status: number, body?: unknown): PageFailure {
  const code = body && typeof body === 'object' && 'code' in body ? String(body.code) : '';
  if (status === 401) return { state: 'signed-out' };
  if (status === 403) return { state: 'denied' };
  if (status === 404) return { state: 'missing' };
  if (code === 'membership_inverse_incomplete' || code === 'preparing' || status === 202) return { state: 'preparing' };
  return { state: 'unavailable' };
}

export async function loadInventory(
  client: KernelClient,
  authorization: string,
  cursors: Cursors,
  signal?: AbortSignal,
  viewerId?: string,
) {
  try {
    const result = await readWithin(
      (signal) =>
        readNativeWindow(
          cursors.organizationsCursor,
          signal,
          (organizationsCursor) =>
            client.me.managedAccounts.get({
              fetch: { signal },
              headers: { authorization },
              query: {
                ...(organizationsCursor ? { organizationsCursor } : {}),
                ...(cursors.operatorsCursor ? { operatorsCursor: cursors.operatorsCursor } : {}),
              },
            }),
          (reply) => {
            if (reply.error || !reply.data || reply.status !== 200) return null;
            const { account, viewer, organizations } = reply.data;
            viewerId ??= account.id;
            if (
              account.kind !== 'actor' ||
              account.id !== viewerId ||
              viewer.state !== 'current' ||
              viewer.account.id !== viewerId
            )
              throw new Error('Changed account directory viewer');
            return organizations.state === 'ready' && !new Headers(reply.headers).has('retry-after')
              ? { empty: organizations.items.length === 0, next: organizations.next }
              : null;
          },
        ),
      signal,
    );
    return result.error || !result.data || result.status !== 200
      ? failure(result.status, result.error?.value)
      : { state: 'ready' as const, value: result.data as Inventory };
  } catch {
    return { state: 'unavailable' as const };
  }
}

export async function loadDetail(
  client: KernelClient,
  authorization: string,
  accountId: string,
  cursors: Cursors,
  signal?: AbortSignal,
): Promise<DetailLoad> {
  try {
    let role: Detail['role'] | undefined;
    const result = await readWithin(
      (signal) =>
        readNativeWindow(
          cursors.membersCursor,
          signal,
          (membersCursor) =>
            client.accounts({ accountId }).management.get({
              fetch: { signal },
              headers: { authorization },
              query: {
                ...(membersCursor ? { membersCursor } : {}),
                ...(cursors.operatorsCursor ? { operatorsCursor: cursors.operatorsCursor } : {}),
              },
            }),
          (reply) => {
            if (reply.error || !reply.data || reply.status !== 200) return null;
            const { account, members, responsibilities } = reply.data;
            if (account.id.toLowerCase() !== accountId.toLowerCase()) throw new Error('Changed managed account');
            if (role === undefined) role = reply.data.role;
            return account.kind === 'organization' &&
              role &&
              role === reply.data.role &&
              responsibilities &&
              members.state === 'ready' &&
              !new Headers(reply.headers).has('retry-after')
              ? { empty: members.items.length === 0, next: members.next }
              : null;
          },
        ),
      signal,
    );
    if (result.error || !result.data || result.status !== 200) return failure(result.status, result.error?.value);
    const data = result.data as Detail & { authActions?: unknown };
    const { authActions, ...value } = data;
    return {
      state: 'ready' as const,
      value,
      ...(authActions === undefined ? {} : { authActions }),
    };
  } catch {
    return { state: 'unavailable' };
  }
}

/** Discovery controls exposure only; unknown capability information grants nothing. */
export async function loadOrganizationsAvailable(client: KernelClient, authorization: string, signal?: AbortSignal) {
  try {
    const result = await readWithin(
      (signal) => client.platform.exposure.get({ headers: { authorization }, fetch: { signal } }),
      signal,
      2_000,
    );
    return result.error || !result.data ? null : result.data.admitted.includes('organizations');
  } catch {
    return null;
  }
}

export function issuerPage(
  issuer: string | null,
  path: '/organizations/new' | '/account/delete' | '/automated/new' | '/automated/open',
): string | null {
  if (!issuer) return null;
  try {
    const url = new URL(issuer);
    if (
      url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
      return null;
    if (url.username || url.password || url.search || url.hash) return null;
    return new URL(path, url).href;
  } catch {
    return null;
  }
}
