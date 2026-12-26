import { isTauri } from '@tauri-apps/api/core';
import { createDestruction, readDestruction, forgetDestruction } from './destruction';
import { changeException, siteExceptions } from './site-exceptions';
import { readProfileName, sealProfileName } from './profile-name';
import { labelDevice, readDevices } from './devices';
import { prepareTakeover, takeOver } from './takeover';
import { accountScope, openManaged } from './managed';
import { verifyDirectory, verifyPeer } from './attestation';
import { authorization, domainOf, type Destruction, type Directory, type Identity } from './protocol';
import { choosePassword, sameProfile } from './password';
import type { BrowserAccount, Client, State, View, Recipient, KnownDevice, PairingAccount } from './client';
import type { Platform } from './ports';
import { platform, selectedScope, selectScope, type ProviderCommand } from './platform';
import {
  discardDevice,
  prepareAccountLock,
  protectDevice,
  supportsDeviceLock,
  unlockLocalDevice,
  verifyDevice,
} from './device-lock';
import { backup, backupIssue, checkCopy, recoverCopy } from './archive';
import { ExternalChange, Store, fresh, log, type Append, type Disk, type LocalCodes, type Rows } from './storage';
import { AccountChanged, checkAccount, endpoint, path, Refused, Remote, synchronize } from './sync';
import { localCodeKey, openCode } from './local-otp';
import { decrypt, summary } from './history';
import { Timeline, type Summaries } from './projection';
import { readAttachment } from './objects';
import { encryptEdits, makeGrant, purgeLocal } from './operations';
import { prepareRestore, restoreWrites } from './restore';
import { passwordPage, splitLogin, validateLinks } from './credentials';
import { assertPasskey, passkeyHead } from './passkey';
import type { Review } from './protocol';
import { identifier } from './content';
import { organizationEdits } from './organization';
import {
  askDevice,
  approveDevice,
  cancelRequest,
  getApproval,
  receiveDevice,
  trustDevice,
  type Assistance,
} from './trusted';
export * from './client';
export { comparisonCode } from './trusted';
export { Refused } from './sync';
export { restorable } from './restore';

function binding(d: Disk) {
  return JSON.stringify(['vault-sync-v1', d.server, d.account, d.device, d.profile!.id]);
}
function checkPassword(password: string) {
  if (password.length < 12) throw Error('Choose a passphrase of at least 12 characters.');
}
// Each provider interaction has an isolated session. It can only start with an
// explicit local unlock or a system check followed by a fresh account pairing.
export async function createClient(
  browser?: BrowserAccount,
  provider?: { command?: ProviderCommand },
): Promise<Client> {
  let scope = provider?.command ? await provider.command<string>('vault_scope') : await selectedScope();
  if (browser && scope !== '') {
    const subject = await browser.current().catch(() => null);
    if (subject) {
      const address = await accountScope(browser.server, subject);
      if (!scope?.endsWith('-' + address)) {
        scope = 'm-' + address;
        await selectScope(scope);
      }
    } else scope ??= 'm';
  }
  return connect(await platform(scope ?? '', provider?.command), browser, scope ?? '', !!provider);
}

export async function connect(host: Platform, browser?: BrowserAccount, scope = '', provider = false): Promise<Client> {
  const selection = scope.startsWith('m') ? 'managed' : scope.startsWith('i') ? 'independent' : 'local';
  const store = new Store(host);
  await store.load();
  if (selection !== 'local' && store.state.profile && domainOf(store.state.profile.id) !== selection)
    throw Error('The selected Vault protection does not match local storage.');
  const managed = () =>
    store.state.profile ? domainOf(store.state.profile.id) === 'managed' : selection === 'managed';
  const deviceSupported = !!host.openDeviceKey || (await supportsDeviceLock());
  let accountPaused = false;
  function browserAccount(server: string, subject?: string): PairingAccount | undefined {
    if (browser?.server !== server) return;
    // An incomplete persisted identity must not turn a hosted ticket into an unbound session.
    return {
      subject: subject ?? '',
      async current(signal) {
        const current = await browser.current(signal);
        if (!signal?.aborted && store.state.account === subject && store.state.server === server) {
          if (current === subject) accountPaused = false;
          else if (!accountPaused) {
            accountPaused = true;
            status = 'account-paused';
            await client.lock();
          }
        }
        return current;
      },
    };
  }
  const listeners = new Set<() => void>();
  const channel =
    typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel('rezics-vault')
      : undefined;
  let unlocked = false,
    generation = 0;
  // A fresh browser session may initiate verification once. An explicit
  // lock must survive navigation and must not start another ceremony.
  const lockFlag = 'rezics-vault-locked/';
  function rememberLock(value: boolean) {
    const id = store.state.profile?.id;
    if (!id || typeof window === 'undefined') return;
    try {
      if (value) window.localStorage.setItem(lockFlag + id, '1');
      else window.localStorage.removeItem(lockFlag + id);
    } catch {
      // Disabled storage also prevents automatic unlock.
    }
  }
  // A later unlock may clear lockFlag before a suspended tab wakes up, so keep a separate opaque stamp that unlock never clears.
  const lockStamp = 'rezics-vault-manual-lock';
  function readStamp() {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(lockStamp);
    } catch {
      return null;
    }
  }
  let automaticLogin = !provider && managed() && !!browser && typeof window !== 'undefined';
  if (automaticLogin && store.state.profile) {
    try {
      automaticLogin =
        !!store.state.ticket && !store.state.deviceLock && !localStorage.getItem(lockFlag + store.state.profile.id);
    } catch {
      automaticLogin = false;
    }
  }
  let seen = readStamp();
  let profileLocks = 0;
  function announceLock() {
    if (typeof window === 'undefined') return;
    try {
      const stamp = crypto.randomUUID();
      window.localStorage.setItem(lockStamp, stamp);
      seen = stamp;
    } catch {
      channel?.postMessage('lock');
    }
  }
  function receiveLock() {
    profileLocks++;
    void client.lock('page');
  }
  function checkLock() {
    const stamp = readStamp();
    if (seen === stamp) return false;
    seen = stamp;
    receiveLock();
    return true;
  }
  let api: Remote | undefined;
  // Replacing the background link must leave explicit commands (grant, revoke, destroy) alone.
  let connection: Remote | undefined;
  type Pairing = {
    api: Remote;
    ticket: string;
    refresh?: Disk;
    assist?: boolean;
    restore?: boolean;
    expectedAccount?: PairingAccount;
    delegation?: string;
    approved?: { account: string; server: Remote };
    checking?: ReturnType<Client['finishLogin']>;
  };
  let pairing: Pairing | undefined;
  let setup: Pairing['approved'];
  let temporary = false;
  let assistance: Assistance | undefined;
  let recovery: State['recovery'];
  let completing = false;
  let working: Promise<void> | undefined;
  let requested = false;
  let alarm: { at: number; timer: ReturnType<typeof setTimeout> } | undefined;
  let failures = 0;
  let observedSync: string | undefined;
  let transfer: State['transfer'];
  let cache: Summaries = new Map();
  let views: View[] = [];
  let nickname: { sealed: string; name: State['profileName'] } | undefined;
  let exceptions: { sealed: string; sites: readonly string[] | null } | undefined;
  let devices: KnownDevice[] = [];
  let status: State['status'] = store.state.server ? 'sign-in' : 'local';
  let error: string | undefined;
  let state: State;
  function refreshServer() {
    const d = store.state;
    return !unlocked && (!api || d.trust?.server === d.server) && d.account && d.profile && !d.passwordChange
      ? d.server
      : undefined;
  }
  function emit() {
    const { device, profile, server, lastSync, replicas, passwordChange } = store.state;
    const pending = replicas.reduce((n, r) => n + r.pending.length, 0);
    state = {
      ready: true,
      selection,
      managed: managed(),
      automaticLogin,
      archivePassword: !!store.state.archivePassword,
      personal: managed() ? profile?.protectionId : undefined,
      unsent: store.state.unsent?.reduce((n, g) => n + g.batches.length, 0) ?? 0,
      locked: !unlocked,
      profileLocks,
      profileId: profile?.id,
      profileName: unlocked && nickname?.sealed === store.state.profileName ? nickname?.name : undefined,
      deviceLock: !!store.state.deviceLock,
      sessionLock: store.state.deviceLock?.session,
      supportsDeviceLock: deviceSupported,
      passwordProtected: !!profile?.wrappedKey,
      publicKey: profile?.publicKey,
      signingKey: profile?.signingKey,
      device,
      vaults: views,
      hasOrganizationCode: unlocked && !store.state.delegation && !!store.state.organizationKey,
      siteBlock: unlocked ? store.state.siteBlock : undefined,
      siteExceptions:
        unlocked && store.state.siteExceptions !== undefined
          ? exceptions?.sealed === store.state.siteExceptions
            ? exceptions.sites
            : null
          : undefined,
      server,
      lastSync: observedSync ?? lastSync,
      refreshServer: refreshServer(),
      passwordChange:
        unlocked && passwordChange
          ? passwordChange.review
            ? { review: passwordChange.review, syncedDeviceOnly: passwordChange.syncedDeviceOnly }
            : 'pending'
          : undefined,
      transfer: status === 'syncing' ? transfer : undefined,
      setupAccount: setup?.account,
      signedIn: !!api || !!store.state.ticket,
      pairedAccount:
        unlocked && (api || store.state.ticket) && !store.state.delegation ? store.state.account : undefined,
      devices: unlocked ? devices : [],
      recovery: unlocked ? recovery : undefined,
      delegation: store.state.delegation,
      approvalByDevice: store.state.trust?.deviceUnlock,
      enrolled: store.state.trust?.server === server ? store.state.trust?.id : undefined,
      assistance: assistance
        ? {
            purpose: assistance.request.purpose,
            code: assistance.code,
            expires: assistance.request.expires,
            device,
            server: assistance.server.server,
          }
        : undefined,
      emergency: unlocked ? store.state.emergency : undefined,
      pending: server ? pending : 0,
      // Retry and connectivity transitions must not hide a known browser account mismatch.
      status: accountPaused && api?.account ? 'account-paused' : status,
      error,
    };
    for (const notify of listeners) notify();
  }
  function active() {
    if (!unlocked || !store.state.profile) throw Error('Unlock Vault first.');
    return store.state.profile;
  }
  function view(id: string) {
    active();
    const v = views.find((v) => v.directory.id === id);
    if (!v) throw Error('Vault unavailable.');
    return v;
  }
  function remote() {
    if (!api) throw Error('Sign in to sync.');
    return api;
  }
  function timeline(id: string) {
    active();
    const source = store.state,
      started = generation;
    const r = source.replicas.find((v) => v.directory.id === id);
    if (!r) throw Error('Vault unavailable.');
    return new Timeline(
      store.reader(source),
      host,
      r,
      () => unlocked && started === generation && store.state === source,
      cache,
    );
  }
  async function render() {
    const d = store.state;
    const started = generation;
    if (unlocked) {
      const next = [];
      const live = new Set(d.replicas.flatMap((r) => [r.commits.key, r.pending.key]));
      for (const key of cache.keys()) if (!live.has(key)) cache.delete(key);
      try {
        for (const r of d.replicas) {
          const projection = await timeline(r.directory.id).project();
          if (
            managed() &&
            d.profile &&
            r.directory.id === d.profile.protectionId &&
            r.directory.owner === d.profile.id
          ) {
            projection.name = 'Personal';
            next.unshift(projection);
          } else next.push(projection);
        }
      } catch (error) {
        if (started !== generation || store.state !== d) return;
        await client.lock();
        throw error;
      }
      if (started !== generation || store.state !== d) return;
      if (d.profileName !== undefined && nickname?.sealed !== d.profileName) {
        const name = await readProfileName(host, d);
        if (started !== generation || store.state !== d) return;
        nickname = { sealed: d.profileName, name };
      } else if (d.profileName === undefined) nickname = undefined;
      if (d.siteExceptions !== undefined && exceptions?.sealed !== d.siteExceptions) {
        const sites = await siteExceptions(host, d);
        if (started !== generation || store.state !== d) return;
        exceptions = { sealed: d.siteExceptions, sites };
      } else if (d.siteExceptions === undefined) exceptions = undefined;
      if (checkLock()) return;
      const personal = new Map<string, import('./client').Entry[]>();
      for (const entry of next.find((v) => v.directory.id === d.profile!.id)?.heads ?? []) {
        const id = entry.value.organization?.vault;
        if (!id) continue;
        const rows = personal.get(id) ?? [];
        rows.push(entry);
        personal.set(id, rows);
      }
      views = next
        .filter((v) => v.directory.id !== d.profile!.id)
        .map((v) => ({ ...v, personal: personal.get(v.directory.id) }));
    }
    emit();
  }
  async function changedElsewhere(previous: Disk) {
    const current = store.state;
    cache = new Map();
    observedSync = undefined;
    if (
      previous.copyId !== current.copyId ||
      previous.device !== current.device ||
      previous.profile?.id !== current.profile?.id ||
      previous.profile?.protectionId !== current.profile?.protectionId ||
      previous.deviceLock?.id !== current.deviceLock?.id ||
      previous.profile?.wrappedKey !== current.profile?.wrappedKey ||
      previous.archivePassword !== current.archivePassword ||
      previous.server !== current.server ||
      previous.ticket?.ciphertext !== current.ticket?.ciphertext
    ) {
      client.cancelLogin();
      stop();
      status = current.server ? 'sign-in' : 'local';
      error = undefined;
      await client.lock();
      return;
    }
    if (unlocked && current.profile) {
      for (const r of current.replicas) {
        const old = previous.replicas.find((p) => p.directory.id === r.directory.id);
        await verifyDirectory(host, current.profile, r.directory, old?.directory);
      }
    }
    if (current !== store.state) return;
    if (connection) {
      status = current.replicas.some((r) => r.pending.length) ? 'pending' : 'synced';
      schedule(0);
    }
    await render();
  }
  async function write(before: Disk, next: Disk, synced = false, append?: Append | Append[], codes?: LocalCodes) {
    if (next.deviceLock?.session && (!next.ticket || next.deviceLock.installation !== next.device))
      delete next.deviceLock;
    try {
      await store.put(before, next, synced, append, codes);
    } catch (e) {
      // A second process may have committed without delivering a broadcast to this client.
      if (e instanceof ExternalChange) await changedElsewhere(before).catch(() => client.lock());
      throw e;
    }
    channel?.postMessage('update');
    // Remove only after the replacement is durable. A failed CAS might
    // otherwise invalidate a session still held by the containing app.
    if (before.deviceLock?.session && before.deviceLock.id !== next.deviceLock?.id)
      await discardDevice(before.deviceLock).catch(() => {});
  }
  async function persist(before: Disk, next: Disk, append?: Append, codes?: LocalCodes) {
    await write(before, next, false, append, codes);
    await render();
  }
  async function saveTicket(server: Remote, next: Disk) {
    const { ciphertext, keys } = await host.seal(binding(next), server.token!, [next.profile!]);
    next.ticket = { ciphertext, box: keys[0]!.box };
  }
  function watch(server: Remote) {
    if (api !== server) api?.controller.abort();
    api = server;
    reconnect();
  }
  function clearAlarm() {
    clearTimeout(alarm?.timer);
    alarm = undefined;
  }
  function detach() {
    clearAlarm();
    connection?.controller.abort();
    connection = undefined;
    requested = false;
  }
  function reconnect() {
    if (!api || (!store.state.ticket && !temporary)) return;
    detach();
    const server = new Remote(api.server, api.device, api.token, host, api.account);
    connection = server;
    failures = 0;
    void server.listen(() => {
      if (connection === server) schedule(75);
    });
    schedule(0);
  }
  function schedule(ms: number) {
    if (!connection) return;
    // An event received after the directory read belongs to the next round, even when
    // this round finishes before the event's debounce interval elapses.
    if (working) {
      requested = true;
      return;
    }
    const at = performance.now() + ms;
    if (alarm && alarm.at <= at) return;
    clearAlarm();
    alarm = {
      at,
      timer: setTimeout(() => void client.sync().catch(() => {}), ms),
    };
  }
  function stop() {
    accountPaused = false;
    detach();
    api?.controller.abort();
    api = undefined;
    devices = [];
    recovery = undefined;
  }
  async function cycle() {
    const server = connection;
    if (!server) return;
    let source = store.state;
    status = 'syncing';
    error = undefined;
    emit();
    try {
      // The background connection sends batches and object chunks within one
      // cycle. Verify the current browser subject before even marking uploads.
      if (api?.account) {
        await checkAccount(api.account, server.controller.signal);
        if (connection !== server) return;
        if (source !== store.state) {
          requested = true;
          return;
        }
      }
      if (unlocked && source.replicas.some((r) => !r.published && !r.publishing)) {
        const next = {
          ...source,
          replicas: source.replicas.map((r) => (r.published ? r : { ...r, publishing: true })),
        };
        await persist(source, next);
        if (connection !== server) return;
        source = next;
      }
      const result = await synchronize(
        host,
        server,
        source,
        unlocked,
        store.reader(source),
        (step) => {
          if (connection !== server) return;
          transfer = step;
          emit();
        },
        async (emergency) => {
          if (connection !== server || source !== store.state) throw new ExternalChange();
          const next = { ...source, emergency };
          await write(source, next);
          source = next;
          emit();
          // Checkpoints compare against the disk object that owns the current manifest.
          return store.reader(source);
        },
      );
      if (connection !== server) return;
      if (store.state !== source) {
        requested = true;
        return;
      }
      const changed = result.next.replicas.some(
        (r) => source.replicas.find((s) => s.directory.id === r.directory.id)?.directory.epoch !== r.directory.epoch,
      );
      if (changed || source.replicas.length !== result.next.replicas.length) {
        cache = new Map();
      }
      const entered = generation;
      const known = unlocked ? await readDevices(host, source.profile!, result.devices) : [];
      if (connection !== server) return;
      if (store.state !== source) {
        requested = true;
        return;
      }
      if (entered === generation) {
        devices = known;
        recovery = unlocked ? result.recovery : undefined;
      }
      if (result.dirty || store.resuming) {
        await write(source, result.next, true);
        // A different installation may have created the same private log first.
        // Never discard a local code before committing the server's chosen key.
        if (source.organizationKey && !result.next.organizationKey)
          await forgetDestruction(source.organizationKey, source.copyId).catch(() => {});
        await render();
        if (connection !== server) return;
      }
      observedSync = result.next.lastSync;
      if (result.error) throw result.error;
      failures = 0;
      status = result.next.replicas.some((r) => r.pending.length) ? 'pending' : 'synced';
      if (result.next.unsent?.length) {
        error = 'An access change left unpublished edits in your encrypted backup.';
        status = 'error';
      }
    } catch (e) {
      if (server !== connection) return;
      failures++;
      if (e instanceof AccountChanged) {
        detach();
        status = 'account-paused';
      } else if (e instanceof Refused && (e.status === 401 || e.status === 423)) {
        const expiredPicker = temporary && e.status === 401 && !!store.state.ticket;
        stop();
        await client.lock();
        status = 'sign-in';
        if (expiredPicker) throw e;
        const d = store.state;
        // A fresh identity still requires an explicit browser approval. Never reuse a revoked ID.
        await persist(d, {
          ...d,
          ticket: undefined,
          trust: e.status === 423 ? undefined : d.trust,
          device: e.status === 423 ? crypto.randomUUID() : d.device,
        });
      } else if (e instanceof Refused && e.status === 409 && failures === 1) {
        requested = true;
        return;
      } else status = e instanceof TypeError || e instanceof DOMException ? 'offline' : 'error';
      error =
        status === 'offline'
          ? 'Offline. Local changes are saved and will retry.'
          : e instanceof Error
            ? e.message
            : 'Sync unavailable.';
      throw e;
    } finally {
      transfer = undefined;
      emit();
    }
  }
  async function synchronizeNow() {
    if (!connection) reconnect();
    if (!connection) return;
    clearAlarm();
    if (working) {
      requested = true;
      return working;
    }
    const run = async () => {
      try {
        do {
          requested = false;
          await cycle();
        } while (requested && connection);
      } finally {
        working = undefined;
        schedule(requested ? 100 : failures ? Math.min(60000, 1000 * 2 ** Math.min(6, failures)) : 60000);
      }
    };
    working = run();
    return working;
  }
  // The owner-only directory is an internal profile log. Its ID is stable
  // even if two installations first organize items while disconnected.
  async function privateChanges(source: Disk, changes: import('./client').Edit[]) {
    const profile = active(),
      started = generation;
    const { id, publicKey, signingKey } = profile;
    if (changes.some((c) => c.item === id)) throw Error('Reserved item identifier.');
    const existing = source.replicas.find((r) => r.directory.id === id);
    const replica = existing ?? {
      directory: {
        id,
        owner: id,
        epoch: 1,
        head: 0,
        destroyKey: await createDestruction(host, source.copyId),
        members: [{ id, publicKey, signingKey, item: null, write: true, history: true }],
      },
      published: false,
      cursor: 0,
      commits: log(),
      pending: log(),
    };
    try {
      await verifyDirectory(host, profile, replica.directory);
      const history = new Timeline(
        store.reader(source),
        host,
        replica,
        () => unlocked && generation === started && source === store.state,
        cache,
      );
      history.check();
      const current = await history.project();
      const batch = await encryptEdits(host, id, replica.directory, changes, current, history);
      const { pending, append, next } = await history.prepare(cache, batch);
      return { replica: { ...replica, pending }, append, next };
    } catch (error) {
      if (!existing) await forgetDestruction(replica.directory.destroyKey, source.copyId).catch(() => {});
      throw error;
    }
  }
  async function mutate(
    id: string,
    changes: Parameters<typeof encryptEdits>[3],
    personal: import('./client').Edit[] = [],
    review?: Review,
  ) {
    const current = view(id);
    const source = store.state;
    if (!source.replicas.some((r) => r.directory === current.directory)) throw Error('Vault changed. Try again.');
    await verifyDirectory(host, active(), current.directory);
    if (view(id) !== current || store.state !== source) throw Error('The preview changed. Review your edit again.');
    if (changes.some((c) => !c.deleted && c.value.kind === 'passkey') && !provider)
      throw Error('Start passkey registration on the website.');
    if (
      provider &&
      (source.delegation ||
        current.directory.owner !== active().id ||
        [...current.directory.members, ...(current.directory.standby ?? [])].some(
          (m) => m.id !== active().id && (!m.item || changes.some((c) => c.item === m.item)),
        ))
    )
      throw Error('Choose a private vault.');
    if (changes.some((c) => c.item === id)) throw Error('Reserved item identifier.');
    validateLinks(current, changes);
    const rows: Rows = [];
    const updates = [];
    const history = timeline(id);
    if (changes.length) {
      const batch = await encryptEdits(
        host,
        active().id,
        current.directory,
        changes,
        current,
        history,
        rows,
        undefined,
        undefined,
        review,
      );
      const { pending, append, next } = await history.prepare(cache, batch);
      updates.push({ replica: { ...history.replica, pending }, append, next });
    }
    if (personal.length) updates.push(await privateChanges(source, personal));
    if (!updates.length) throw Error('Select at least one change.');
    history.check();
    const replicas = [...source.replicas];
    for (const { replica } of updates) {
      const index = replicas.findIndex((r) => r.directory.id === replica.directory.id);
      if (index < 0) replicas.push(replica);
      else replicas[index] = replica;
    }
    const next = { ...source, replicas };
    const created =
      personal.length && !source.replicas.some((r) => r.directory.id === source.profile!.id)
        ? updates.at(-1)!.replica.directory.destroyKey
        : undefined;
    if (created) next.organizationKey = created;
    if (connection) status = 'pending';
    // A new item and its optional personal location become visible in one
    // local transaction. Only the ordinary item can go to vault readers.
    try {
      await write(
        source,
        next,
        false,
        updates.map((u) => u.append),
        { rows },
      );
    } catch (error) {
      if (created) await forgetDestruction(created, source.copyId).catch(() => {});
      throw error;
    }
    if (unlocked && store.state === next) for (const u of updates) cache.set(u.replica.pending.key, u.next);
    await render();
    schedule(0);
  }
  async function changeProtection(source: Disk, password: string | null, reuseDevice = false): Promise<Disk> {
    const profile = source.profile!;
    if (domainOf(profile.id) === 'managed') throw Error('Managed protection belongs to REZICS Account.');
    let deviceLock = source.deviceLock;
    if (password === null) {
      if (reuseDevice && deviceLock) await verifyDevice(host, source);
      else deviceLock = await protectDevice(host, profile, source.device);
    }
    // Replacing a missing local key does not change an already device-only synced profile.
    if (password === null && profile.wrappedKey === null) return { ...source, deviceLock };
    const passwordChange =
      source.passwordChange || source.account || source.replicas.some((r) => r.published)
        ? { base: source.passwordChange?.base ?? profile.protectionId }
        : undefined;
    const wrappedKey = password === null ? null : await host.rewrap(password);
    return {
      ...source,
      deviceLock,
      profile: { ...profile, protectionId: crypto.randomUUID(), wrappedKey },
      passwordChange,
    };
  }
  async function confirmCurrent(password: string) {
    const profile = active();
    const source = store.state;
    const entered = generation;
    if (profile.wrappedKey) await host.confirm(profile, password, false);
    else if (managed() && !source.deviceLock) {
      if (!api && source.archivePassword) {
        await host.confirm({ ...profile, wrappedKey: source.archivePassword }, password, false);
        if (generation !== entered || store.state !== source) throw Error('Vault changed. Try again.');
        return;
      }
      if (!api) throw Error('Sign in to the original REZICS Account first.');
      const current = await api.request<Identity>('/profile');
      if (!sameProfile(profile, current) || current.account !== source.account)
        throw Error('The paired account changed.');
    } else await verifyDevice(host, source);
    if (generation !== entered || store.state !== source) throw Error('Vault changed. Try again.');
  }
  async function open(
    password: string | null,
    recovery: boolean,
    newPassword?: string | null,
    refresh?: Pairing,
    useDevice = false,
    automatic = false,
  ) {
    const source = store.state;
    if (checkLock()) throw Error('Vault locked.');
    if (unlocked) throw Error('Vault is already unlocked.');
    if (!source.profile) throw Error('Create or connect a profile first.');
    if (typeof newPassword === 'string') checkPassword(newPassword);
    const approved = refresh?.approved?.server;
    let profile = source.profile;
    if (refresh) {
      if (!approved || refresh.refresh !== source || !refreshServer()) throw Error('Start sign-in again.');
      const identity = await approved.request<Identity>('/profile');
      if (refresh !== pairing || source !== store.state || !refreshServer()) throw Error('Start sign-in again.');
      if (identity.account !== source.account || !sameProfile(profile, identity))
        throw Error('This account belongs to another profile.');
      profile = { ...profile, protectionId: identity.protectionId, wrappedKey: identity.wrappedKey };
    }
    const entered = ++generation;
    try {
      if (password === null) await unlockLocalDevice(host, source);
      else if (useDevice) {
        const trust = source.trust;
        if (!trust || !approved || trust.server !== approved.server || source.delegation)
          throw Error('Sign in on your enrolled device.');
        const { unlock } = await approved.request<{ unlock: string }>('/recovery/trust/' + trust.id);
        if (entered !== generation || refresh !== pairing || source !== store.state)
          throw Error('Approve this device again.');
        await host.unlockDevice(profile, source.device, trust.id, password, trust.protected, unlock);
      } else if (managed()) {
        if (recovery || !source.archivePassword) throw Error('Sign in to REZICS Account.');
        await host.unlock({ ...profile, wrappedKey: source.archivePassword }, password, false);
      } else await host.unlock(profile, password, recovery);
      for (const r of source.replicas) await verifyDirectory(host, source.profile, r.directory);
      if ((await host.signingKey()) !== source.profile.signingKey) throw Error('Invalid profile signing key.');
      const next = newPassword !== undefined ? await changeProtection(source, newPassword) : { ...source, profile };
      if (approved) await saveTicket(approved, next);
      else if (api && !next.ticket) await saveTicket(api, next);
      let resumed: Remote | undefined;
      if (!host.openDeviceKey && !api && source.server && source.ticket) {
        const token = await host.open(binding(source), source.ticket.ciphertext, source.ticket.box);
        const url = endpoint(source.server);
        resumed = new Remote(url, source.device, token, host, browserAccount(url, source.account));
      }
      if (automatic && (document.hidden || !browser || (await browser.current()) !== source.account))
        throw Error('The paired account changed.');
      if (checkLock() || entered !== generation || (refresh && refresh !== pairing)) throw Error('Vault locked.');
      if (approved || newPassword !== undefined || (next.ticket && !source.ticket)) {
        await write(source, next);
      }
      if (approved) {
        // Transfer the approved connection only after the local password check and
        // the atomic replacement. Canceling or mistyping leaves the old session intact.
        pairing = undefined;
        if (resumed) releaseApproval(resumed);
        resumed = approved;
      }
      if (checkLock() || entered !== generation) throw Error('Vault locked.');
      if (store.state !== source && store.state !== next) throw Error('Vault changed. Unlock again.');
      unlocked = true;
      if (!provider) rememberLock(false);
      await render();
      if (entered !== generation) throw Error('Vault locked.');
      if (resumed) watch(resumed);
      else if (api && !connection && status !== 'account-paused') reconnect();
      schedule(0);
    } catch (e) {
      if (refresh && pairing === refresh && !unlocked && entered === generation) await host.lock();
      else await client.lock();
      throw e;
    }
  }
  function owned(id: string) {
    if (view(id).directory.owner !== active().id) throw Error('Only the vault owner can do that.');
    const r = store.state.replicas.find((r) => r.directory.id === id)!;
    if (r.publishing) throw Error('Finish publishing the vault first.');
    return r;
  }
  function releaseApproval(server: Remote) {
    server.controller.abort();
    void new Remote(server.server, server.device, server.token).request('/login/end', 'POST').catch(() => {});
  }

  async function activateManaged(attempt: Pairing, source: Disk) {
    const { server, account } = attempt.approved!;
    const entered = ++generation;
    let staged = source;
    let prepared: Disk['deviceLock'];
    const valid = () => entered === generation && staged === store.state && attempt === pairing;
    try {
      // Verifying a website request must not replace a live manager's ticket
      // and lock other tabs with pending edits. Keep this approval in memory.
      const picker = provider && !!(source.profile && source.ticket && source.lastSync);
      const profile = await openManaged(host, server, account, source.copyId, source.profile, picker, valid);
      if (!valid() || (await host.signingKey()) !== profile.signingKey) throw Error('Start sign-in again.');
      for (const r of source.replicas) await verifyDirectory(host, profile, r.directory);
      const next: Disk = picker ? source : { ...source, account, server: server.server, profile };
      if (!picker) await saveTicket(server, next);
      // Publish the first complete download at once. A returning installation
      // keeps its independent queue and can render before the next sync.
      let initial = next;
      if (!source.lastSync && source.replicas.length === 0) {
        if (!valid()) throw Error('Start sign-in again.');
        await write(source, next);
        staged = next;
        initial = (await synchronize(host, server, next, true, store.reader(next))).next;
      }
      if (server.account) await checkAccount(server.account, server.controller.signal);
      if (!valid() || checkLock()) throw Error('Start sign-in again.');
      if (!provider && isTauri() && deviceSupported && (!source.deviceLock || source.deviceLock.session)) {
        prepared = await prepareAccountLock(host, source.device);
        if (!valid() || checkLock()) throw Error('Start sign-in again.');
        initial.deviceLock = prepared;
      }
      if (!picker) await write(staged, initial, staged !== source);
      prepared = undefined;
      if (entered !== generation || attempt !== pairing || store.state !== initial) throw Error('Vault locked.');
      pairing = undefined;
      unlocked = true;
      if (!provider) rememberLock(false);
      await render();
      if (entered !== generation) throw Error('Vault locked.');
      temporary = picker;
      watch(server);
    } catch (e) {
      if (prepared && store.state.deviceLock?.id !== prepared.id) await discardDevice(prepared).catch(() => {});
      if (attempt === pairing) client.cancelLogin();
      if (entered === generation) await client.lock();
      if (e instanceof Refused && e.status === 423 && source === store.state) {
        await persist(source, { ...source, device: crypto.randomUUID(), ticket: undefined });
      }
      throw e;
    }
  }

  async function finishPairing(attempt: Pairing): ReturnType<Client['finishLogin']> {
    // Approval consumes a single-use ticket. If the network drops while fetching the
    // profile, retry that step with the in-memory session until canceled or locked.
    if (!attempt.approved) {
      const info = await attempt.api.request<{ pending: true } | { account: string; token: string }>(
        '/login/finish',
        'POST',
        { ticket: attempt.ticket, delegation: attempt.delegation },
      );
      if ('pending' in info) return 'pending';
      const server = new Remote(attempt.api.server, attempt.api.device, info.token, host, attempt.expectedAccount);
      if (attempt !== pairing || store.state.device !== attempt.api.device) {
        releaseApproval(server);
        throw Error('Start sign-in again.');
      }
      attempt.approved = { account: info.account, server };
    }
    const source = store.state;
    const { server, account: approvedAccount } = attempt.approved;
    const expected = attempt.expectedAccount;
    if (expected) {
      // Check only after redemption, including retries of an interrupted profile read.
      // Keep the approved device in memory while the issuer is temporarily unavailable.
      const same = approvedAccount === expected.subject && (await expected.current()) === expected.subject;
      if (attempt !== pairing || store.state !== source) throw Error('Start sign-in again.');
      if (!same) {
        client.cancelLogin();
        throw Error('The REZICS Account changed. Start again with the same account.');
      }
    }
    if (source.account && source.account !== approvedAccount) throw Error('Sign in with the original account.');
    if (managed()) {
      await activateManaged(attempt, source);
      return 'connected';
    }
    if (attempt.refresh) {
      if (source !== attempt.refresh || !refreshServer()) throw Error('Start sign-in again.');
      return 'password';
    }
    let identity: Identity;
    try {
      identity = await server.request<Identity>('/profile');
    } catch (e) {
      if (e instanceof Refused && e.status === 423 && attempt === pairing) {
        client.cancelLogin();
        await persist(source, { ...source, trust: undefined, device: crypto.randomUUID(), ticket: undefined });
      }
      if (!(e instanceof Refused && e.status === 404)) throw e;
      if (pairing !== attempt || source !== store.state) throw Error('Start sign-in again.');
      if (
        !source.profile &&
        ((expected && server.account && browser?.server === server.server) ||
          (!browser && selection === 'independent')) &&
        !attempt.restore &&
        !attempt.assist &&
        !attempt.delegation
      ) {
        // A live, paired Sync lookup is the only evidence of a missing hosted profile.
        // Keep this session in memory until independent recovery has been confirmed.
        setup = attempt.approved;
        pairing = undefined;
        emit();
        return 'connected';
      }
      if (!source.profile || attempt.assist || attempt.delegation)
        throw Error('No synced Vault found. Check the server and sign in with the original account.');
      if (source.replicas.some((r) => r.published))
        throw Error('The original server profile is missing. Your local copy is safe.');
      await server.request('/profile', 'PUT', active());
      identity = await server.request<Identity>('/profile');
    }
    const { account, ...profile } = identity;
    if (domainOf(profile.id) !== 'independent' || !profile.recovery || !profile.recoveryVerifier)
      throw Error('Expected an independently protected profile.');
    if (account !== approvedAccount || (source.profile && !sameProfile(source.profile, profile)))
      throw Error('This account has a different Vault profile. Back up the local profile before switching.');

    if (attempt.assist || (!attempt.restore && !source.profile && profile.wrappedKey === null && !attempt.delegation)) {
      if (unlocked || source.passwordChange || source.delegation || store.state !== source || pairing !== attempt)
        throw Error('Start recovery again.');
      const activeRequest = await askDevice(host, server, account, profile).catch((cause) => {
        // With no approver left, keep the verified encrypted profile available for RV1.
        if (cause instanceof Refused && cause.status === 404) {
          if (!attempt.assist) return;
          throw Error('No other recovery device is enrolled. Use your recovery code.');
        }
        throw cause;
      });
      if (activeRequest) {
        if (unlocked || store.state !== source || pairing !== attempt) {
          void cancelRequest(activeRequest).catch(() => {});
          throw Error('Start recovery again.');
        }
        detach();
        pairing = undefined;
        assistance = activeRequest;
        emit();
        return 'unlock';
      }
    }
    const next: Disk = {
      ...source,
      account,
      delegation: attempt.delegation,
      profile: source.profile ?? profile,
      server: server.server,
      ticket: undefined,
    };
    if (unlocked) await saveTicket(server, next);
    if (attempt !== pairing || source !== store.state) throw Error('Start sign-in again.');
    // The UI may unmount as soon as the profile appears. Transfer ownership before notifying it.
    pairing = undefined;
    try {
      await persist(source, next);
    } catch (error) {
      releaseApproval(server);
      throw error;
    }
    if (unlocked) watch(server);
    else api = server;
    emit();
    return unlocked ? 'connected' : 'unlock';
  }
  const client: Client = {
    snapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async switchProfile(target) {
      const subject = browser ? await browser.current().catch(() => undefined) : undefined;
      const server = browser?.server;
      const suffix = server && subject ? '-' + (await accountScope(server, subject)) : scope.slice(1);
      const next = target === 'local' ? '' : (target === 'managed' ? 'm' : 'i') + suffix;
      await client.lock('profile');
      stop();
      await selectScope(next);
      window.location.reload();
    },
    async setArchivePassword(password) {
      checkPassword(password);
      active();
      if (!managed()) throw Error('Use the independent recovery method for this profile.');
      const source = store.state,
        started = generation;
      const archivePassword = await host.rewrap(password);
      if (generation !== started || source !== store.state) throw Error('Vault changed. Try again.');
      await persist(source, { ...source, archivePassword });
    },
    async personalDestruction() {
      const profile = active();
      const started = generation;
      if (!managed()) throw Error('Check the active profile.');
      const key = owned(profile.protectionId).directory.destroyKey;
      const code = await readDestruction(key, store.state.copyId);
      if (started !== generation || active() !== profile) throw Error('Vault locked.');
      return code;
    },
    async create(password) {
      if (managed()) throw Error('Choose independent protection to create a separate profile.');
      const source = store.state;
      if (source.profile) throw Error('This device already has a profile.');
      if (password !== null) checkPassword(password);
      const entered = ++generation;
      try {
        const { profile: created, recoveryCode } = await host.create(password);
        const profile = { ...created, signingKey: await host.signingKey() };
        const deviceLock = password === null ? await protectDevice(host, profile, source.device) : undefined;
        if (generation !== entered) throw Error('Vault locked.');
        await write(source, { ...source, profile, deviceLock });
        if (generation !== entered) throw Error('Vault locked.');
        unlocked = true;
        emit();
        return recoveryCode;
      } catch (e) {
        await client.lock();
        throw e;
      }
    },
    cancelSetup() {
      if (!setup) return;
      releaseApproval(setup.server);
      setup = undefined;
      emit();
    },
    async finishSetup(code, approver) {
      const pending = setup;
      const source = store.state;
      const profile = active();
      if (!pending || source.account || source.server || (approver && !source.deviceLock))
        throw Error('Connect this profile again from Settings.');
      const { server, account } = pending;
      const entered = generation;
      await host.confirm(profile, code, true);
      const valid = () => setup === pending && store.state === source && generation === entered && unlocked;
      if ((pending.server.account && (await pending.server.account.current()) !== account) || !valid())
        throw Error('Check the active account and start again.');
      const next = { ...source, server: server.server, account };
      await saveTicket(server, next);
      if (!valid()) throw Error('Vault locked.');
      // The profile endpoint compares the complete immutable identity on conflict.
      // A concurrent first setup must never replace another device's profile.
      await server.request('/profile', 'PUT', profile);
      if (!valid()) throw Error('Vault locked.');
      if (approver) next.trust = await trustDevice(host, server, next, '', '');
      if (!valid()) throw Error('Vault locked.');
      await write(source, next);
      if (generation !== entered || setup !== pending) throw Error('Unlock Vault again.');
      setup = undefined;
      watch(server);
      emit();
      schedule(0);
    },
    unlock: (password) => open(password, false),
    unlockDevice: () => open(null, false),
    async useDeviceLock(password, code) {
      const source = store.state;
      const profile = active();
      if (managed()) {
        const entered = generation;
        const deviceLock = await protectDevice(host, profile, source.device);
        if (generation !== entered || source !== store.state) {
          await discardDevice(deviceLock);
          throw Error('Unlock Vault again.');
        }
        await persist(source, { ...source, deviceLock });
        return;
      }
      if (!profile.wrappedKey) throw Error('This profile already uses device unlock.');
      const entered = generation;
      await host.confirm(profile, password, false);
      await host.confirm(profile, code, true);
      if (generation !== entered || source !== store.state) throw Error('Vault changed. Try again.');
      const next = await changeProtection(source, null, true);
      if (generation !== entered) throw Error('Vault locked.');
      await persist(source, next);
      schedule(0);
    },
    async unlockSynced(password, useDevice) {
      if (!pairing?.refresh || !pairing.approved || pairing.approved.account !== store.state.account)
        throw Error('Approve this device first.');
      await open(password, false, undefined, pairing, useDevice);
    },
    recover: (code, password) => open(code, true, password),
    async setPassword(old, password) {
      checkPassword(password);
      const source = store.state;
      const entered = generation;
      await confirmCurrent(old);
      const next = await changeProtection(source, password);
      if (generation !== entered) throw Error('Vault locked.');
      await persist(source, next);
      schedule(0);
    },
    async resolvePassword(review, choice) {
      active();
      const source = store.state;
      const entered = generation;
      try {
        const next = await choosePassword(host, remote(), source, review, choice);
        if (generation !== entered) throw Error('Vault locked.');
        await persist(source, next);
      } finally {
        // Re-read on a stale review as well as on success.
        schedule(0);
      }
    },
    async lock(scope) {
      automaticLogin = false;
      if (!provider && scope !== 'page') rememberLock(true);
      if (scope === 'profile') announceLock();
      generation++;
      if (temporary) {
        temporary = false;
        if (api) releaseApproval(api);
        stop();
      }
      client.cancelLogin();
      client.cancelSetup();
      client.cancelAssistance();
      recovery = undefined;
      unlocked = false;
      cache = new Map();
      views = [];
      exceptions = undefined;
      nickname = undefined;
      devices = [];
      emit();
      await host.lock();
    },
    async forget(password) {
      const source = store.state;
      await confirmCurrent(password).catch(async (e) => {
        await client.lock();
        throw e;
      });
      const prior = api;
      stop();
      await client.lock();
      const personal = source.replicas.find((r) => r.directory.id === source.profile?.protectionId);
      await persist(source, fresh());
      if (source.organizationKey) await forgetDestruction(source.organizationKey, source.copyId).catch(() => {});
      if (personal) await forgetDestruction(personal.directory.destroyKey, source.copyId).catch(() => {});
      if (source.deviceLock && !source.deviceLock.session) await discardDevice(source.deviceLock).catch(() => {});
      observedSync = undefined;
      status = 'local';
      error = undefined;
      emit();
      if (prior) void new Remote(prior.server, prior.device, prior.token).request('/login/end', 'POST').catch(() => {});
    },
    async startLogin(address, purpose, delegation, expectedAccount) {
      automaticLogin = false;
      client.cancelSetup();
      client.cancelLogin();
      const url = endpoint(address);
      if (browser?.server === url) {
        if (!expectedAccount?.subject) throw Error('Sign in to REZICS Account first.');
        expectedAccount = browserAccount(url, expectedAccount.subject);
      }
      const d = store.state;
      if (managed() && (delegation || purpose || unlocked)) throw Error('Lock the account vault and sign in again.');
      if (managed() && browser && url !== browser.server) throw Error('Use your REZICS Account sync server.');
      if (
        scope &&
        browser &&
        expectedAccount &&
        scope.slice(2) !== (await accountScope(url, expectedAccount.subject))
      ) {
        await client.switchProfile('managed');
        throw Error('The account changed. Select the account vault again.');
      }
      if (managed()) {
        // A first release can commit before we receive the response. Keep the
        // installation ID that owns the local destruction code across reloads.
        if (!d.profile && (await host.manifest()) === null) await write(d, d);
        const prior = api;
        stop();
        if (prior) releaseApproval(prior);
      }
      if (delegation && (!identifier(delegation) || d.profile || purpose))
        throw Error('Enter the delegation ID on an empty installation.');
      if (purpose === 'assist' && (unlocked || d.delegation || d.passwordChange || assistance || completing))
        throw Error('Use your local password or recovery code before requesting help.');
      if (store.state.server && store.state.server !== url) throw Error('Disconnect the current server first.');
      const refresh = purpose === 'refresh' ? store.state : undefined;
      if (refresh) {
        if (url !== refreshServer()) throw Error('Use the original server to refresh this device.');
      } else if (store.state.profile && purpose !== 'assist' && !managed()) active();
      if (refresh || purpose === 'assist') detach();
      const starter = new Remote(url, store.state.device);
      pairing = {
        api: starter,
        expectedAccount,
        ticket: '',
        refresh,
        assist: purpose === 'assist',
        restore: purpose === 'restore',
        delegation: d.delegation ?? delegation,
      };
      const {
        url: approval,
        code,
        ticket,
      } = await starter.request<{ url: string; code: string; ticket: string }>('/login/start', 'POST', {
        domain: managed() ? 'managed' : 'independent',
      });
      if (pairing?.api !== starter) throw Error('Start sign-in again.');
      pairing.ticket = ticket;
      return { url: approval, code };
    },
    cancelLogin() {
      const attempt = pairing;
      pairing = undefined;
      attempt?.api.controller.abort();
      if (attempt?.approved) releaseApproval(attempt.approved.server);
      if (attempt && !connection && !assistance) reconnect();
    },
    async finishLogin() {
      if (!pairing?.ticket) throw Error('Start sign-in again.');
      const attempt = pairing;
      return (attempt.checking ??= finishPairing(attempt).finally(() => {
        delete attempt.checking;
      }));
    },
    async enroll(master, passphrase, rescue) {
      active();
      if (!store.state.deviceLock) checkPassword(passphrase);
      const source = store.state,
        server = remote(),
        started = generation;
      const trust = await trustDevice(host, server, source, master, passphrase, rescue);
      try {
        if (
          started !== generation ||
          server !== api ||
          store.state.device !== source.device ||
          store.state.profile?.id !== source.profile?.id
        )
          throw Error('The active installation changed. Enroll again.');
        await persist(store.state, { ...store.state, trust });
      } catch (error) {
        await server.request('/recovery/trust/' + trust.id, 'DELETE').catch(() => {});
        throw error;
      }
      await synchronizeNow();
    },
    async disableTrust(id) {
      active();
      await remote().request('/recovery/trust/' + encodeURIComponent(id), 'DELETE');
      if (store.state.trust?.id === id) await persist(store.state, { ...store.state, trust: undefined });
      await synchronizeNow();
    },
    async approveRequest(id, code, passphrase, promote = false) {
      active();
      if (!recovery) throw Error('Sync and try again.');
      await approveDevice(host, remote(), store.state, recovery, id, code, passphrase, promote);
      await synchronizeNow();
    },
    async denyRequest(id) {
      active();
      await remote().request('/recovery/request/' + encodeURIComponent(id), 'DELETE');
      await synchronizeNow();
    },
    async checkAssistance() {
      if (!assistance) throw Error('Start recovery again.');
      const { server, request } = assistance;
      return (await server.request<{ ready: boolean }>('/recovery/request/' + request.id)).ready;
    },
    cancelAssistance() {
      const a = assistance;
      if (!a) return;
      assistance = undefined;
      error = undefined;
      void host.endTransfer().catch(() => {});
      void cancelRequest(a)
        .catch(() => {})
        .finally(() => releaseApproval(a.server));
      emit();
      reconnect();
    },
    async finishAssistance(password, once = false) {
      if (password !== null) checkPassword(password);
      if (once && password !== null) throw Error('This approval requires a new password.');
      const a = assistance,
        before = store.state;
      if (!a || unlocked || completing || before.passwordChange) throw Error('Start recovery again.');
      completing = true;
      const started = ++generation;
      let created: Disk['deviceLock'];
      const valid = () => assistance === a && generation === started && store.state === before && !unlocked;
      try {
        const delivery = await getApproval(a);
        if (!delivery) throw Error('Wait for approval on the other device.');
        const profile = await receiveDevice(host, a, delivery, password, valid, once);
        if (!valid()) throw Error('Vault changed. Start again.');
        for (const r of before.replicas) await verifyDirectory(host, profile, r.directory);
        const next: Disk = { ...before, profile, account: a.account, server: a.server.server };
        if (password === null && !once && !before.deviceLock) {
          created = await protectDevice(host, profile, before.device);
          next.deviceLock = created;
        }
        if (!once) await saveTicket(a.server, next);
        else next.ticket = undefined;
        if (!valid()) throw Error('Vault changed. Start again.');
        await write(before, next);
        created = undefined;
        if (generation !== started || assistance !== a) throw Error('Unlock Vault again.');
        assistance = undefined;
        temporary = once;
        unlocked = true;
        await render();
        if (generation === started) watch(a.server);
      } catch (e) {
        if (created) await discardDevice(created).catch(() => {});
        if (started === generation && unlocked) await client.lock();
        else if (started === generation) {
          await host.lock();
          if (assistance === a) {
            // The response can disappear after committing the new password. Keep
            // the recovery screen mounted so the caller can explain what to do.
            error =
              password === null
                ? 'Device setup stopped. Cancel and request approval again.'
                : 'Recovery stopped. Try the new password after reconnecting.';
            emit();
          }
        }
        throw e;
      } finally {
        completing = false;
      }
    },
    async takeOver(id, owner, current, next) {
      checkPassword(next);
      if (current === next) throw Error('Choose a different password for the recovered profile.');
      await confirmCurrent(current);
      const outcome = await takeOver(host, remote(), active(), id, owner, next);
      await synchronizeNow();
      return outcome;
    },
    async disconnect() {
      temporary = false;
      const prior = api;
      stop();
      const d = store.state;
      observedSync = undefined;
      status = 'local';
      error = undefined;
      await client.lock();
      await persist(d, { ...d, ticket: undefined, server: undefined, lastSync: undefined, emergency: undefined });
      if (prior)
        await new Remote(prior.server, prior.device, prior.token).request('/login/end', 'POST').catch(() => {
          throw Error('Disconnected locally. Revoke this device from another signed-in device to end server access.');
        });
    },
    sync: synchronizeNow,
    async nameProfile(id, expected, name) {
      const profile = active();
      const source = store.state;
      const started = generation;
      if (
        source.delegation ||
        profile.id !== id ||
        source.profileName !== nickname?.sealed ||
        nickname?.name !== expected
      )
        throw Error('The profile changed. Reopen it and check the nickname.');
      const profileName = await sealProfileName(host, source, name);
      if (started !== generation || source !== store.state) throw Error('Vault changed. Try again.');
      await persist(source, { ...source, profileName });
    },
    async nameDevice(id, name) {
      const server = remote();
      const label = await labelDevice(host, active(), id, name);
      await server.request('/devices/' + encodeURIComponent(id) + '/label', 'PUT', label);
      await synchronizeNow();
    },
    async revokeDevice(id) {
      active();
      await remote().request('/devices/' + encodeURIComponent(id), 'DELETE');
      if (id === store.state.device) {
        await client.disconnect();
        await client.lock();
      } else await synchronizeNow();
    },
    async audit(id, after) {
      owned(id);
      return remote().request<import('./client').AuditPage>(path(id) + '/audit?after=' + after);
    },
    async recoverUnsent() {
      const p = active(),
        source = store.state;
      const entered = generation;
      function check() {
        if (!unlocked || entered !== generation || source !== store.state) throw Error('Vault changed. Try again.');
      }
      if (!source.unsent?.length) throw Error('No unpublished edits.');
      const id = crypto.randomUUID();
      const { publicKey, code } = await host.destruction();
      const directory: Directory = {
        id,
        owner: p.id,
        head: 0,
        epoch: 1,
        destroyKey: publicKey,
        members: [
          { id: p.id, publicKey: p.publicKey, signingKey: p.signingKey, item: null, write: true, history: true },
        ],
      };
      const pending = log(),
        reader = store.reader(source);
      await reader.append(pending, [
        await encryptEdits(host, p.id, directory, [
          { item: id, parents: [], value: { kind: 'note', title: 'Recovered edits' } },
        ]),
      ]);
      const rows: Rows = [];
      const remove: string[] = [];
      // Recovery can span several refused uploads. A registration deleted
      // before it ever reached Sync must not become usable again here.
      const superseded = new Set<string>();
      for (const group of source.unsent)
        for await (const batch of reader.batches(group.batches))
          for (const row of batch.revisions)
            for (const parent of row.parents) superseded.add(group.directory.id + '/' + parent);
      for (const group of source.unsent) {
        for await (const batch of reader.batches(group.batches)) {
          for (const row of batch.revisions) {
            const entry = await decrypt(host, p.id, group.directory, batch, row, true);
            if (entry.value.passkey && superseded.has(group.directory.id + '/' + entry.id)) continue;
            let value: import('./client').Content = entry.deleted
              ? { kind: 'note' as const, title: 'Unpublished deletion', notes: entry.item }
              : entry.value.organization
                ? { kind: 'note' as const, title: entry.value.title, notes: JSON.stringify(entry.value.organization) }
                : await openCode(host, reader, group.directory.id, entry.item, entry.value);
            // A private review copy is outside the original login and its
            // permissions. Never offer an unpublished password to a site.
            if (!value.passkey) value = { ...value, account: undefined, links: undefined };
            const edits: import('./client').Edit[] = [];
            if (value.passkey) {
              // A locally registered credential may be the only usable copy.
              // Preserve it with a fresh, private root, never a dangling link.
              const account = crypto.randomUUID();
              const { title, username, url } = value;
              edits.push({ item: account, parents: [], value: { kind: 'login', title, username, url } });
              value = { ...value, account };
            }
            edits.push({ item: crypto.randomUUID(), parents: [], value });
            if (entry.value.localOtp?.id === entry.id)
              remove.push(localCodeKey(group.directory.id, entry.item, entry.id));
            await reader.append(pending, [
              await encryptEdits(host, p.id, directory, edits, undefined, undefined, rows, reader, check),
            ]);
          }
        }
      }
      check();
      await persist(
        source,
        {
          ...source,
          unsent: [],
          replicas: [...source.replicas, { directory, published: false, cursor: 0, commits: log(), pending }],
        },
        undefined,
        { rows, remove },
      );
      schedule(0);
      return { id, code };
    },
    async createVault(name) {
      const p = active(),
        source = store.state;
      const id = crypto.randomUUID();
      const { publicKey, code } = await host.destruction();
      const directory: Directory = {
        id,
        owner: p.id,
        head: 0,
        epoch: 1,
        destroyKey: publicKey,
        members: [
          { id: p.id, publicKey: p.publicKey, signingKey: p.signingKey, item: null, write: true, history: true },
        ],
      };
      const batch = await encryptEdits(host, p.id, directory, [
        { item: id, parents: [], value: { kind: 'note', title: name } },
      ]);
      const replica = { directory, published: false, cursor: 0, commits: log(), pending: log() };
      const entered = generation;
      const history = new Timeline(
        store.reader(source),
        host,
        replica,
        () => unlocked && generation === entered && source === store.state,
      );
      const { pending, append } = await history.prepare(cache, batch);
      await persist(source, { ...source, replicas: [...source.replicas, { ...replica, pending }] }, append);
      schedule(0);
      return { id, code };
    },
    async siteAllowed(origin) {
      if (checkLock()) return false;
      active();
      const source = store.state;
      const started = generation;
      if (provider && browser && source.server === browser.server && source.account) {
        try {
          if ((await browser.current()) !== source.account) return false;
        } catch {
          // Offline use still requires this profile's explicit local unlock.
          if (navigator.onLine) return false;
        }
      }
      // A dormant manager may have missed a broadcast. Recheck durable state before disclosure.
      if (await store.load()) {
        await changedElsewhere(source);
        return false;
      }
      if (checkLock() || started !== generation || source !== store.state) return false;
      if (source.siteExceptions === undefined) return true;
      return exceptions?.sealed === source.siteExceptions && !!exceptions.sites && !exceptions.sites.includes(origin);
    },
    async resetUnreadableSites() {
      active();
      const source = store.state;
      if (source.delegation || !exceptions || exceptions.sealed !== source.siteExceptions || exceptions.sites !== null)
        throw Error('Vault changed. Review blocked sites again.');
      await persist(source, { ...source, siteExceptions: undefined });
    },
    async setSiteException(origin, blocked) {
      active();
      const source = store.state;
      if (source.delegation) throw Error('Open your own profile to change site exceptions.');
      const started = generation;
      const sealed = await changeException(host, source, origin, blocked);
      if (started !== generation || source !== store.state) throw Error('Vault changed. Try again.');
      // An allow can remove the last exception while another manager sleeps.
      // Keep only opaque block identities, never a history of allowed origins.
      const siteBlock = blocked ? { id: crypto.randomUUID(), previous: source.siteBlock?.id } : source.siteBlock;
      await persist(source, { ...source, siteExceptions: sealed, siteBlock });
    },
    async save(id, edits) {
      const current = view(id);
      const deleted = new Set(current.heads.filter((row) => row.deleted).map((row) => row.id));
      if (edits.some((change) => !change.deleted && change.parents.length === 1 && deleted.has(change.parents[0]!)))
        throw Error('Review the readers before restoring a trashed item.');
      const shared = edits.flatMap(splitLogin),
        personal: import('./client').Edit[] = [];
      for (const edit of edits) {
        if (edit.value.organization || current.heads.some((e) => e.item === edit.item && e.value.organization))
          throw Error('Use Organize to change a folder or tag.');
        const folder = edit.initialFolder;
        if (!folder) continue;
        if (edit.parents.length || edit.deleted) throw Error('Choose a new item for this folder.');
        const draft: import('./client').Entry = { ...edit, id: edit.item, deleted: false };
        const placement = organizationEdits({ ...current, heads: [...current.heads, draft] }, folder.scope, [
          { type: 'location', target: edit.item, folder: folder.id },
        ]);
        (folder.scope === 'personal' ? personal : shared).push(...placement);
      }
      await mutate(id, shared, personal);
    },
    async organizationDestruction() {
      const profile = active(),
        source = store.state,
        started = generation;
      const replica = source.replicas.find((r) => r.directory.id === profile.id);
      if (
        !replica ||
        !source.organizationKey ||
        source.delegation ||
        source.organizationKey !== replica.directory.destroyKey
      )
        throw Error('Use the installation that created your personal organization.');
      if (source.server && !replica.published)
        throw Error('Sync personal organization before saving its destruction code.');
      const code = await readDestruction(source.organizationKey, source.copyId);
      if (started !== generation || source !== store.state) throw Error('Vault changed. Try again.');
      return code;
    },
    async organize(current, scope, changes) {
      const { id, members } = current.directory;
      const profile = active().id;
      if (view(id) !== current) throw Error('Vault changed. Review your changes again.');
      if (scope === 'shared' && !members.some((m) => m.id === profile && m.item === null && m.write))
        throw Error('Only a vault-wide writer can change shared organization.');
      const edits = organizationEdits(current, scope, changes);
      await mutate(id, scope === 'shared' ? edits : [], scope === 'personal' ? edits : []);
    },
    async entries(id, ids) {
      const entries = await timeline(id).entries(ids);
      return entries.map((e) => (e.value.passkey ? summary(e) : e));
    },
    async signPasskey(id, revision, request) {
      const denied = () => Error('Choose a current passkey on the website.');
      if (!provider || store.state.delegation || accountPaused || !(await client.siteAllowed(request.origin)))
        throw denied();
      const history = timeline(id);
      const head = passkeyHead(view(id), active().id, revision, request);
      if (!head) throw denied();
      const stored = await history.find(revision);
      const entry = await history.entry(revision);
      const key = entry?.value.passkey;
      if (
        !stored ||
        !entry ||
        !key ||
        entry.deleted ||
        entry.redacted ||
        entry.item !== head.item ||
        key.credentialId !== head.credential?.credentialId
      )
        throw denied();
      // A successful sync of some other vault says nothing about this registration.
      const backedUp = history.replica.published && stored.l.key === history.replica.commits.key;
      const response = await assertPasskey(request, key, backedUp);
      if (accountPaused || !(await client.siteAllowed(request.origin))) throw denied();
      history.check();
      return response;
    },
    async at(id, moment) {
      return timeline(id).at(moment);
    },
    async choices(id) {
      return timeline(id).choices();
    },
    async history(id, query) {
      return timeline(id).history(query);
    },
    async passwords(id, current, cursor) {
      const history = timeline(id);
      const page = await passwordPage(view(id), current, (revision) => history.describe(revision), cursor);
      history.check();
      return page;
    },
    async previewRestore(id, request) {
      const history = timeline(id);
      const { preview } = await prepareRestore(history, view(id), active().id, request);
      history.check();
      return preview;
    },
    async restore(id, preview, publishToReaders) {
      const history = timeline(id);
      const { plan, review } = await restoreWrites(history, view(id), active().id, preview, publishToReaders);
      history.check();
      await mutate(id, plan, [], review);
    },
    async person(id) {
      const profile = active();
      if (domainOf(id) !== domainOf(profile.id)) throw Error('Choose a recipient with the same Vault protection.');
      const peer = await remote().request<Recipient>('/people/' + encodeURIComponent(id));
      await verifyPeer(profile.id, peer, id);
      return peer;
    },
    async inviteEmergency(contact, terms) {
      await verifyPeer(active().id, contact);
      if (managed() && terms.role === 'takeover') throw Error('Only independent profiles support takeover.');
      if (terms.vault && !owned(terms.vault).published) throw Error('Sync this vault first.');
      await remote().request('/emergency', 'POST', { action: 'invite', id: crypto.randomUUID(), contact, ...terms });
      schedule(0);
    },
    async emergency(row, action, password) {
      const profile = active();
      const entered = generation;
      const server = remote();
      const { id, version, vault, peer } = row;
      const current = store.state.emergency?.find((entry) => entry.id === id);
      if (!current || current.version !== version) throw Error('Review the latest emergency access details.');
      let grant, transfer;
      if (action === 'confirm') {
        if (profile.id !== row.owner || row.contact !== peer.id)
          throw Error('Review the participants of this request.');
        await confirmCurrent(password ?? '');
        if (vault) {
          const r = owned(vault);
          if (!r.published) throw Error('Sync and verify the vault before sharing.');
          grant = await makeGrant(
            host,
            { ...peer, emergency: id, item: null, write: false, history: false },
            timeline(vault),
          );
        } else transfer = await prepareTakeover(host, id, profile, peer);
      }
      if (generation !== entered || remote() !== server) throw Error('Vault locked.');
      try {
        await server.request('/emergency', 'POST', { id, version, action, grant, transfer });
      } finally {
        schedule(0);
      }
    },
    async emergencyAudit(before) {
      active();
      return remote().request<import('./client').EmergencyEvent[]>(
        '/emergency/audit' + (before ? '?before=' + before : ''),
      );
    },
    async grant(id, member) {
      const r = owned(id);
      if (!r.published) throw Error('Sync this vault first.');
      if (member.item) {
        const rows = view(id).heads.filter((e) => e.item === member.item);
        if (rows.length !== 1 || rows[0]!.deleted || rows[0]!.redacted || rows[0]!.value.organization)
          throw Error('Choose one available item without unresolved changes.');
      }
      const grant = await makeGrant(host, member, timeline(id));
      await remote().request(path(id) + '/grants', 'POST', grant);
      await synchronizeNow();
    },
    async revoke(id, recipient, item) {
      const { directory } = owned(id);
      const params = new URLSearchParams({ epoch: String(directory.epoch) });
      if (item) params.set('item', item);
      await remote().request(path(id) + '/grants/' + encodeURIComponent(recipient) + '?' + params, 'DELETE');
      await synchronizeNow();
    },
    async destroy(id, kind, target, code) {
      const source = store.state;
      const privateLog = id === active().id;
      const replica = privateLog ? source.replicas.find((r) => r.directory.id === id) : owned(id);
      if (
        !replica ||
        (privateLog &&
          (kind !== 'item' ||
            source.delegation ||
            !views.some((v) =>
              v.personal?.some((e) => e.item === target && e.value.organization && !('target' in e.value.organization)),
            )))
      )
        throw Error('Choose a current personal label.');
      if (replica.publishing || (replica.published && replica.pending.length))
        throw Error('Sync pending changes first.');
      const { directory, published } = replica;
      const request: Destruction = { id: crypto.randomUUID(), vault: id, head: directory.head, kind, target };
      if (kind === 'vault' ? target !== id : target === id) throw Error('Invalid destruction target.');
      const signature = await host.sign(code, authorization(request), directory.destroyKey);
      if (published) {
        await remote().request(path(id) + '/destroy', 'POST', { request, signature });
        if (kind === 'vault' && id === source.profile?.protectionId && managed())
          await forgetDestruction(directory.destroyKey, source.copyId).catch(() => {});
        await synchronizeNow();
      } else {
        const next = { ...source, replicas: source.replicas.map((r) => (r.directory.id === id ? { ...r } : r)) };
        let remove: string[] | undefined;
        if (kind === 'vault') next.replicas = next.replicas.filter((r) => r.directory.id !== id);
        else
          remove = await purgeLocal(
            host,
            next.replicas.find((r) => r.directory.id === id)!,
            kind,
            target,
            timeline(id),
          );
        cache = new Map();
        await persist(source, next, undefined, { remove });
      }
    },
    async otp(value) {
      active();
      const entered = generation;
      const { algorithm = 'SHA1', digits = 6, period = 30 } = value.otp ?? {};
      const seed = value.localOtp ? value.localOtp.seed : value.kind === 'totp' ? value.secret : value.otpSecret;
      if (!seed) throw Error('This setup key is unavailable on this device.');
      const code = await host.otp(seed, Date.now(), algorithm, digits, period);
      if (entered !== generation || !unlocked) throw Error('Vault locked.');
      return code;
    },
    attachment(file) {
      const history = timeline(file.vault);
      // A suspended picker or writer can resume before another tab's notifications.
      // Keep the approved snapshot, including an explicitly chosen historical revision.
      async function checkExport() {
        if (checkLock()) throw Error('Vault locked.');
        history.check();
        if (await store.load()) {
          await changedElsewhere(history.reader.disk);
          throw Error('Vault changed. Export again.');
        }
        if (checkLock()) throw Error('Vault locked.');
        history.check();
      }
      return (async function* () {
        await checkExport();
        const entry = await history.entry(file.revision);
        if (!entry?.value.file || entry.value.file.key !== file.key) throw Error('Attachment unavailable.');
        for await (const chunk of readAttachment(history.reader.objects, entry.value.file)) {
          history.check();
          yield chunk;
        }
        await checkExport();
      })();
    },
    backupIssue,
    backup() {
      active();
      const source = store.state,
        started = generation;
      return backup(host, store.reader(source), () => {
        if (!unlocked || started !== generation || store.state !== source) throw Error('Vault changed. Export again.');
      });
    },
    async checkBackup(file, signal) {
      const profile = active();
      const started = generation;
      return checkCopy(
        host,
        file,
        profile.id,
        () => !signal?.aborted && unlocked && started === generation && profile.id === store.state.profile?.id,
      );
    },
    async importBackup(json, passwordOrCode, newPassword) {
      const source = store.state;
      if (source.profile) throw Error('Import into an empty profile.');
      if (typeof newPassword === 'string') checkPassword(newPassword);
      const entered = ++generation;
      try {
        const copy = await recoverCopy(host, store.reader(source), json, passwordOrCode, newPassword !== undefined);
        if (generation !== entered) throw Error('Vault locked.');
        if (selection !== 'local' && selection !== domainOf(copy.profile!.id))
          throw Error('Choose the matching protection first.');
        const next = newPassword === undefined ? copy : await changeProtection(copy, newPassword);
        if (generation !== entered) throw Error('Vault locked.');
        await write(source, next);
        if (generation !== entered) throw Error('Vault locked.');
        unlocked = true;
        await render();
      } catch (e) {
        await client.lock();
        throw e;
      }
    },
  };
  if (typeof window !== 'undefined') {
    // Header proofs and sync check the account on each request. Also check a
    // visible idle window while a download or a stalled stream is in progress.
    if (browser) {
      const checkIdentity = () => {
        if (document.hidden || !unlocked || !api?.account) return;
        void api.account.current(api.controller.signal).catch(() => {});
      };
      window.addEventListener('focus', checkIdentity);
      document.addEventListener('visibilitychange', checkIdentity);
      window.setInterval(checkIdentity, 15000);
    }
    // A native credential extension writes to the same SQLite log from
    // another process, outside this webview's broadcast channel.
    const refreshStorage = () => {
      const previous = store.state;
      void store
        .load()
        .then((changed) => (changed ? changedElsewhere(previous) : undefined))
        .catch(() => client.lock());
    };
    const foreground = () => {
      if (isTauri()) refreshStorage();
      if (connection) schedule(0);
      else if (navigator.onLine) reconnect();
    };
    window.addEventListener('offline', () => {
      if (!api || !store.state.ticket) return;
      detach();
      status = 'offline';
      error = 'Offline. Local changes are saved and will retry.';
      emit();
      // Some WebViews miss the matching online event.
      alarm = { at: performance.now() + 60000, timer: setTimeout(reconnect, 60000) };
    });
    window.addEventListener('online', reconnect);
    window.addEventListener('vault:suspend', detach);
    window.addEventListener('vault:resume', refreshStorage);
    window.addEventListener('vault:resume', reconnect);
    document.addEventListener('freeze', detach);
    document.addEventListener('resume', reconnect);
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) reconnect();
    });
    window.addEventListener('focus', foreground);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) foreground();
    });
    window.addEventListener('storage', (event) => {
      if (event.key === lockStamp || event.key === null) checkLock();
    });
    window.addEventListener('focus', checkLock);
    window.addEventListener('pageshow', checkLock);
    window.addEventListener('vault:resume', checkLock);
    document.addEventListener('resume', checkLock);
    document.addEventListener('visibilitychange', checkLock);
    channel?.addEventListener('message', (event) => {
      if (event.data === 'lock') return receiveLock();
      refreshStorage();
    });
  }
  emit();
  const initial = store.state;
  if (
    !provider &&
    typeof window !== 'undefined' &&
    browser &&
    browser.server === initial.server &&
    initial.deviceLock &&
    initial.profile &&
    initial.ticket &&
    initial.account &&
    !initial.delegation &&
    !document.hidden
  ) {
    // Only after a matching sign-in. Rechecking the session on focus or
    // token renewal must never restart a canceled or locked ceremony.
    void browser
      .current()
      .then(async (account) => {
        if (
          account !== initial.account ||
          generation ||
          unlocked ||
          store.state !== initial ||
          document.hidden ||
          pairing ||
          assistance ||
          window.localStorage.getItem(lockFlag + initial.profile!.id)
        )
          return;
        await open(null, false, undefined, undefined, false, true);
      })
      .catch(() => {
        // Explicit device unlock still works offline and after cancellation.
      });
  }
  return client;
}
