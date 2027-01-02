import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { directKernelFetch } from '../kernel/direct-fetch';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { parseAccountExport, type AccountExportResult } from './account-export';
import { runReadProfile, runSaveProfile } from './profile-server';
import { parseProfileWrite } from './profile-write-input';
import {
  loadManagedAccounts,
  managedAccountsException,
  parseManagedAccountsCursors,
  type ManagedAccountsResult,
} from './managed-accounts-read';
import {
  changePreferences,
  changeCollectionVisibility,
  changeNotifications,
  readOwnedCollections,
  reloadOwnedCollection,
  type OwnedCollection,
  type OwnedCollectionsPage,
  type CollectionVisibilityWrite,
  loadSettingsPage,
  parseNotificationChange,
  parsePreferenceChange,
  type NotificationWriteResult,
  type PreferenceWriteResult,
  type SettingsPage,
} from './preferences';
import type { CollectionVisibility } from './ports/library';
import { collectionPrivacyRead, type CollectionPrivacyRead } from './collection-privacy-data';
import {
  readWatchInventoryNative,
  removeWatchNative,
  type StopWatchResult,
  type WatchKind,
  type WatchRead,
} from './watch-native';
import { settingsMediaFailure, settingsThreadHref } from './adapters/content';

/** A fresh POST keeps the account selector out of URLs and binds every read to the installed session. */
export const readAccountExport = createServerFn({ method: 'POST' })
  .validator(parseAccountExport)
  .handler(async ({ data }): Promise<AccountExportResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    if (!hasKernelOrigin()) return { state: 'unavailable', categories: data.categories };
    const { loadAccountExport } = await import('./account-export-data');
    return loadAccountExport(getRequest(), env as Partial<SessionEnv>, data, (authorization) =>
      kernelClient(undefined, authorization, directKernelFetch),
    );
  });

/** One bounded owner read for one page, made only by the browser query. */
export const readOwnedCollectionsPage = createServerFn({ method: 'GET' })
  .validator((cursor: unknown) => {
    if (cursor !== null && (typeof cursor !== 'string' || cursor.length > 4096)) throw new Error('Invalid cursor');
    return cursor as string | null;
  })
  .handler(async ({ data }): Promise<CollectionPrivacyRead<OwnedCollectionsPage>> => {
    setResponseHeader('cache-control', 'private, no-store');
    return collectionPrivacyRead(
      () => readOwnedCollections(kernelClient(), getRequest(), env as Partial<SessionEnv>, data, settingsMediaFailure),
      settingsMediaFailure,
    );
  });

export const saveCollectionVisibility = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid collection change');
    const value = input as Record<string, unknown>;
    if (
      typeof value.collectionId !== 'string' ||
      !value.collectionId ||
      !Number.isSafeInteger(value.revision) ||
      !['private', 'unlisted', 'public'].includes(String(value.visibility)) ||
      typeof value.idempotencyKey !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.idempotencyKey)
    )
      throw new Error('Invalid collection change');
    return value as {
      collectionId: string;
      revision: number;
      visibility: CollectionVisibility;
      idempotencyKey: string;
    };
  })
  .handler(async ({ data }): Promise<CollectionVisibilityWrite> => {
    setResponseHeader('cache-control', 'private, no-store');
    return changeCollectionVisibility(
      kernelClient(),
      getRequest(),
      env as Partial<SessionEnv>,
      data,
      settingsMediaFailure,
    );
  });

export const readOwnedCollection = createServerFn({ method: 'GET' })
  .validator((id: unknown) => {
    if (typeof id !== 'string' || !id) throw new Error('Invalid collection id');
    return id;
  })
  .handler(async ({ data }): Promise<CollectionPrivacyRead<OwnedCollection>> => {
    setResponseHeader('cache-control', 'private, no-store');
    return collectionPrivacyRead(
      () => reloadOwnedCollection(kernelClient(), getRequest(), env as Partial<SessionEnv>, data, settingsMediaFailure),
      settingsMediaFailure,
    );
  });

export const readSettingsPage = createServerFn({ method: 'GET' }).handler(async (): Promise<SettingsPage> => {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const page = await loadSettingsPage(kernelClient(), request, env as Partial<SessionEnv>, {
    signal: request.signal,
    mediaFailure: settingsMediaFailure,
  });
  if (!page.signedIn) return page;
  return { ...page, csrfToken: requestCsrfToken(request) };
});

export const savePreferences = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const change = parsePreferenceChange(input);
    if (!change) throw new Error('Invalid preferences change');
    return change;
  })
  .handler(async ({ data }): Promise<PreferenceWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return changePreferences(kernelClient(), getRequest(), env as Partial<SessionEnv>, data, settingsMediaFailure);
  });

/** The supported self-profile projection starts only in the signed-in browser settings view. */
export const readProfile = createServerFn({ method: 'GET' }).handler(() => runReadProfile(settingsMediaFailure));

export const saveProfile = createServerFn({ method: 'POST' })
  .validator(parseProfileWrite)
  .handler(async ({ data }) => runSaveProfile(data, settingsMediaFailure));

export const saveNotifications = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const change = parseNotificationChange(input);
    if (!change) throw new Error('Invalid notification preferences change');
    return change;
  })
  .handler(async ({ data }): Promise<NotificationWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return changeNotifications(kernelClient(), getRequest(), env as Partial<SessionEnv>, data, settingsMediaFailure);
  });

export const readManagedAccountsInventory = createServerFn({ method: 'GET' })
  .validator(parseManagedAccountsCursors)
  .handler(async ({ data }): Promise<ManagedAccountsResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    try {
      const request = getRequest();
      await prepareSession(request, env as Partial<SessionEnv>);
      const authorization = viewerCredential(request);
      const subject = sessionSubject(request);
      if (!authorization || !subject) return { ok: false, kind: 'denied', status: null, code: null };
      // The native endpoint verifies that this is the current human, never an operated account.
      return loadManagedAccounts(kernelClient(), authorization, subject, data, request.signal, settingsMediaFailure);
    } catch (error) {
      return managedAccountsException(error, settingsMediaFailure);
    }
  });

function validWatchIdentity(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !/[\s/\\?#%]/.test(value) && value !== '.' && value !== '..';
}

function watchKind(value: unknown): value is WatchKind {
  return value === 'thread' || value === 'publication';
}

export const readWatchInventory = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid watch page');
    const value = input as Record<string, unknown>;
    if (
      !validWatchIdentity(value.accountId) ||
      !watchKind(value.kind) ||
      !Number.isSafeInteger(value.limit) ||
      value.limit !== 20 ||
      !(
        value.cursor === null ||
        (typeof value.cursor === 'string' && value.cursor.length > 0 && value.cursor.length <= 4096)
      )
    )
      throw new Error('Invalid watch page');
    return {
      accountId: value.accountId,
      kind: value.kind,
      limit: value.limit as 20,
      cursor: value.cursor as string | null,
    };
  })
  .handler(async ({ data }): Promise<WatchRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    const accountId = sessionSubject(request);
    if (!authorization || !accountId || accountId !== data.accountId)
      return { kind: 'denied', problem: { status: 401, code: null } };
    return readWatchInventoryNative(
      kernelClient(undefined, authorization),
      accountId,
      data,
      settingsThreadHref,
      request.signal,
      settingsMediaFailure,
    );
  });

export const removeWatchSubscription = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid watch removal');
    const value = input as Record<string, unknown>;
    if (
      !validWatchIdentity(value.accountId) ||
      !validWatchIdentity(value.watchId) ||
      !watchKind(value.kind) ||
      !Number.isSafeInteger(value.expectedRevision) ||
      (value.expectedRevision as number) < 1 ||
      typeof value.idempotencyKey !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.idempotencyKey) ||
      typeof value.csrfToken !== 'string' ||
      !value.csrfToken
    )
      throw new Error('Invalid watch removal');
    return {
      accountId: value.accountId,
      watchId: value.watchId,
      kind: value.kind,
      expectedRevision: value.expectedRevision as number,
      idempotencyKey: value.idempotencyKey,
      csrfToken: value.csrfToken,
    };
  })
  .handler(async ({ data }): Promise<StopWatchResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      await prepareSession(request, env as Partial<SessionEnv>);
    } catch (error) {
      const failure = settingsMediaFailure(error);
      if (failure?.status === 401 || failure?.status === 403)
        return { kind: 'denied', problem: { status: failure.status, code: null } };
      throw error;
    }
    const authorization = viewerCredential(request);
    const accountId = sessionSubject(request);
    if (!authorization || !accountId || accountId !== data.accountId || requestCsrfToken(request) !== data.csrfToken)
      return { kind: 'denied', problem: { status: 403, code: null } };
    return removeWatchNative(kernelClient(undefined, authorization), data, authorization, settingsMediaFailure);
  });
