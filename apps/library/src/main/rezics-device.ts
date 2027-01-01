import { isDeviceName, isLibraryDeviceScopeSet } from '@rezics/auth-contract';
import type { LauncherOptions } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createLibraryDeviceClient,
  deviceAccess,
  validLibraryDeviceGrant,
  type DeviceGrant,
} from '@rezics/client/device';
import type { DeviceRequest, DeviceState, RezicsDeviceApi } from '../shared/rezics-device';
import type { RezicsShelfOptions } from './rezics-shelf';

export type DeviceOptions = RezicsShelfOptions & {
  dataDir: string;
  secretStorage: NonNullable<LauncherOptions['secretStorage']>;
};
type Account = {
  name: string;
  remembered: boolean;
  grant: DeviceGrant;
  token?: string;
  expiresAt?: number;
  renewing?: Promise<void>;
};
type Approval = { id: string; controller: AbortController; offer?: DeviceState['offer'] };
const signIn = 'Sign in to REZICS on this device first.';
const permissions = 'Review this device’s permissions and sign in again to allow this action.';
const locked = 'Cannot open the saved device. Unlock protected storage or forget the saved sign-in.';
const removed = 'Could not remove the saved device. Check profile access and revoke this device in REZICS Security.';
const storageUnavailable = 'Protected storage is unavailable. Try again without remembering this device.';

function deviceName(value: unknown): value is string {
  return isDeviceName(value) && !/[\\/:@]/u.test(value);
}

function requestInput(input: unknown): DeviceRequest {
  const request = input as DeviceRequest;
  if (
    !request ||
    !deviceName(request.name) ||
    typeof request.remember !== 'boolean' ||
    !isLibraryDeviceScopeSet(request.scopes) ||
    Object.keys(request).some((key) => !['name', 'remember', 'scopes'].includes(key))
  )
    throw new Error('Choose permissions and a short device name without paths or contact details.');
  return { name: request.name, remember: request.remember, scopes: [...request.scopes] };
}

function approvalId(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu.test(value)
  )
    throw new Error('Invalid sign-in request.');
  return value;
}

function approvalFailure(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  if (message === storageUnavailable) return new Error(storageUnavailable);
  if (message.startsWith('The REZICS device code expired.'))
    return new Error('The code expired. Request another code.');
  if (message.startsWith('REZICS is limiting')) return new Error('Too many requests. Wait before signing in again.');
  if (message === 'REZICS device authorization was denied.') return new Error('REZICS device access was denied.');
  return new Error('Could not sign in. Check your connection and the REZICS issuer and try again.');
}

export function createRezicsDevice(options: DeviceOptions, time?: Parameters<typeof createLibraryDeviceClient>[3]) {
  const { secretStorage, dataDir, catalogUrl, issuer, fetcher } = options;
  const client = () => createLibraryDeviceClient(issuer, catalogUrl, fetcher, time);
  const path = join(dataDir, 'rezics-device.vault');
  const listeners = new Set<() => void>();
  let loading: Promise<void> | undefined;
  let account: Account | undefined;
  let approval: Approval | undefined;
  let enabled = false;
  let localOnly = false;
  let blocked = false;
  let warning: string | undefined;
  let boundary = new AbortController();

  function changed() {
    for (const callback of listeners) callback();
  }

  function disconnect() {
    enabled = false;
    localOnly = false;
    boundary.abort();
    boundary = new AbortController();
    approval?.controller.abort();
    approval = undefined;
    changed();
  }

  function load() {
    return (loading ??= (async () => {
      try {
        const info = lstatSync(path, { throwIfNoEntry: false });
        if (!info) return;
        if (!info.isFile() || info.nlink !== 1 || info.size > 32_768 || !(await secretStorage.isAvailable?.()))
          throw new Error();
        const sealed = readFileSync(path, 'utf8');
        const saved = JSON.parse(await secretStorage.decrypt(sealed));
        const { origin, catalog } = client();
        if (
          saved.issuer !== origin ||
          saved.catalog !== catalog ||
          saved.profile !== dataDir ||
          !deviceName(saved.name) ||
          !validLibraryDeviceGrant(saved.grant)
        )
          throw new Error();
        if (saved.grant.refreshUntil <= Date.now()) {
          rmSync(path, { force: true });
          warning = 'The saved device expired. Sign in again to resume online access.';
          return;
        }
        account = { name: saved.name, remembered: true, grant: saved.grant };
      } catch {
        blocked = true;
        warning = locked;
      }
    })());
  }

  // Encrypt asynchronously. Commit synchronously after the final identity check so a stale writer
  // can never overwrite a replacement account or resurrect a forgotten grant.
  async function persist(entry: Account, active: () => boolean) {
    if (!entry.remembered) return;
    const { origin, catalog } = client();
    const data = JSON.stringify({ issuer: origin, catalog, profile: dataDir, name: entry.name, grant: entry.grant });
    const sealed = await secretStorage.encrypt(data);
    if (!active()) return;
    const temporary = path + '.' + randomUUID();
    try {
      writeFileSync(temporary, sealed, { flag: 'wx', mode: 0o600, flush: true });
      renameSync(temporary, path);
    } finally {
      rmSync(temporary, { force: true });
    }
  }

  async function renew(entry: Account) {
    // Consume the saved credential before sending it. On crash or an ambiguous response we must
    // request fresh approval instead of triggering the issuer's refresh reuse protection.
    try {
      if (entry.remembered) rmSync(path, { force: true });
      if (entry.grant.refreshUntil <= Date.now()) throw new Error();
      const next = await client().renewDevice(entry.grant);
      const reduced = next.grant.scopes.length !== entry.grant.scopes.length;
      Object.assign(entry, next);
      if (account !== entry) return;
      if (reduced) {
        warning = 'Device permissions changed. Review access and resume the session to continue.';
        disconnect();
      }
      try {
        await persist(entry, () => account === entry);
      } catch {
        if (account !== entry) return;
        entry.remembered = false;
        warning = 'Could not save the renewed sign-in. This session will end when REZICS Library quits.';
        changed();
      }
    } catch {
      if (account !== entry) return;
      account = undefined;
      warning = 'Device access ended or could not be renewed. Sign in again and review devices in REZICS Security.';
      try {
        if (entry.remembered) rmSync(path, { force: true });
      } catch {
        warning = removed;
        blocked = true;
      }
      disconnect();
    } finally {
      delete entry.renewing;
    }
  }

  async function authorize(scopes: readonly string[]) {
    const entry = account;
    const { signal } = boundary;
    if (!enabled || !entry) throw new Error(signIn);
    if (!scopes.length || !scopes.every((scope) => entry.grant.scopes.includes(scope))) throw new Error(permissions);
    if (!entry.token || !entry.expiresAt || entry.expiresAt <= Date.now() + 15_000)
      await (entry.renewing ??= renew(entry));
    if (!enabled || account !== entry || signal.aborted || !entry.token) throw new Error(warning ?? signIn);
    if (!scopes.every((scope) => entry.grant.scopes.includes(scope))) throw new Error(permissions);
    return {
      ...deviceAccess(client().catalog, entry.token, entry.grant.key),
      accountId: entry.grant.accountId,
      signal,
    };
  }

  const handlers = {
    async readRezicsDevice(): Promise<DeviceState> {
      await load();
      return {
        connected: !!account && enabled,
        ...(account && localOnly && { localOnly: true as const }),
        ...(account && {
          account: {
            id: account.grant.accountId,
            name: account.name,
            scopes: [...account.grant.scopes],
            remembered: account.remembered,
          },
        }),
        ...(approval?.offer && { offer: approval.offer }),
        ...(warning && { warning }),
        ...(blocked && { blocked: true }),
      };
    },
    async setRezicsConnected(value: unknown, keepLocal: unknown = false) {
      if (typeof value !== 'boolean' || typeof keepLocal !== 'boolean' || (value && keepLocal))
        throw new Error('Choose an online or offline session.');
      if (!value && !keepLocal) return disconnect();
      if (enabled === value && localOnly === keepLocal) return;
      disconnect();
      const current = boundary;
      await load();
      if (current !== boundary || !account) return;
      enabled = value;
      localOnly = keepLocal;
      changed();
    },
    async signInRezicsDevice(requestId: unknown, input: unknown) {
      const id = approvalId(requestId);
      const { name, remember, scopes } = requestInput(input);
      if (approval || account) throw new Error('Finish the current device session first.');
      const flow: Approval = { id, controller: new AbortController() };
      const { signal } = flow.controller;
      approval = flow;
      try {
        await load();
        if (account || blocked) throw new Error();
        warning = undefined;
        if (remember && !(await secretStorage.isAvailable?.())) throw new Error(storageUnavailable);
        signal.throwIfAborted();
        const session = await client().approveDevice(
          name,
          scopes,
          (userCode, verificationUri) => {
            if (signal.aborted) return;
            flow.offer = { userCode, verificationUri };
            changed();
          },
          signal,
        );
        signal.throwIfAborted();
        delete flow.offer;
        const entry = { ...session, name, remembered: remember };
        try {
          await persist(entry, () => !signal.aborted);
        } catch {
          entry.remembered = false;
          warning = 'Could not save the sign-in. This session will end when REZICS Library quits.';
        }
        if (signal.aborted) {
          await client()
            .revoke(session.grant)
            .catch(() => {});
          return;
        }
        // Only selecting device mode enables this account. A late completion cannot enable
        // online commands in a renderer which already chose offline or browser-only access.
        account = entry;
      } catch (error) {
        if (!signal.aborted) throw approvalFailure(error);
      } finally {
        if (approval === flow) {
          approval = undefined;
          changed();
        }
      }
    },
    async openRezicsVerification(id: unknown) {
      if (!approval || approvalId(id) !== approval.id || !approval.offer) throw new Error('Request a new code first.');
      try {
        await options.openExternal(approval.offer.verificationUri);
      } catch {
        throw new Error('Could not open the browser. Open the displayed address manually.');
      }
    },
    async cancelRezicsSignIn(id: unknown) {
      if (approvalId(id) === approval?.id) disconnect();
    },
    async signOutRezicsDevice(revoke: unknown) {
      if (typeof revoke !== 'boolean') throw new Error('Choose whether to revoke this device.');
      disconnect();
      await load();
      const entry = account;
      account = undefined;
      blocked = false;
      warning = undefined;
      try {
        rmSync(path, { force: true });
      } catch {
        blocked = true;
        warning = removed;
      }
      changed();
      if (revoke && entry) {
        // Rotation can finish after disconnect. Revoke the latest credential for this grant only.
        await entry.renewing;
        try {
          await client().revoke(entry.grant);
        } catch {
          throw new Error('Signed out locally. Revoke this device in REZICS Security to confirm removal.');
        }
      }
      if (blocked) throw new Error(removed);
    },
  } satisfies Omit<RezicsDeviceApi, 'onRezicsDeviceChanged'>;

  return {
    handlers,
    authorize,
    hasScope(scope: string) {
      return (enabled || localOnly) && !!account?.grant.scopes.includes(scope);
    },
    currentAccount(onlineOnly = false) {
      return (enabled || (!onlineOnly && localOnly)) && account
        ? { accountId: account.grant.accountId, signal: boundary.signal }
        : undefined;
    },
    subscribe(callback: () => void) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    abandonRendererRequests() {
      disconnect();
      return account?.renewing;
    },
  };
}
