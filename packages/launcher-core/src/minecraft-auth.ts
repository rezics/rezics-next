import {
  minecraftOfflineId,
  minecraftOfflineInput,
  type MinecraftAccount,
  type MinecraftAccounts,
  type MinecraftMicrosoftAccount,
  type MinecraftOfflineInput,
  type MinecraftOfflinePatch,
  type MinecraftPlayingAccount,
  type MinecraftSignInStatus,
} from '@rezics/launcher-contract';
import type { ChildProcess } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import * as v from 'valibot';
import { MinecraftOfflineProfiles, type MinecraftLaunchIdentity as LaunchIdentity } from './minecraft-accounts.ts';
import {
  type AuthorizedProfile,
  AuthFailure,
  MinecraftAuthProvider,
  minecraftIdentity,
  privateToken,
} from './minecraft-auth-provider.ts';
import { fileInfo, Locks, readJson, writeJson } from './storage.ts';

const expiry = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const savedProfile = v.object({
  profile: minecraftIdentity,
  token: v.optional(privateToken),
  expiresAt: v.optional(expiry),
  refresh: v.optional(privateToken),
});
const currentVault = v.object({
  version: v.literal(2),
  clientId: v.nullable(v.string()),
  activeId: v.nullable(v.string()),
  profiles: v.array(savedProfile),
});
const legacyVault = v.object({
  ...savedProfile.entries,
  clientId: v.string(),
  token: privateToken,
  expiresAt: expiry,
});
const envelope = v.strictObject({ encrypted: v.pipe(v.string(), v.nonEmpty()) });

export type SecretStorage = {
  isAvailable?(): boolean | Promise<boolean>;
  encrypt(plain: string): string | Promise<string>;
  decrypt(encrypted: string): string | Promise<string>;
};
type Entry = v.InferOutput<typeof savedProfile>;
type Vault = { activeId: string | null; profiles: Map<string, Entry> };
type Flow = {
  cancel: AbortController;
  accountId: string | undefined;
};
type Refresh = { entry: Entry; cancel: AbortController; done: Promise<LaunchIdentity> };

function launchIdentity(entry: Entry): LaunchIdentity | undefined {
  if (entry.token && entry.expiresAt && entry.expiresAt > Date.now()) {
    return { profile: { ...entry.profile }, token: entry.token };
  }
}

export class MinecraftAuth {
  private readonly offline: MinecraftOfflineProfiles;
  private playing: MinecraftPlayingAccount | undefined;
  private flow: Flow | undefined;
  private signIn: MinecraftSignInStatus = { state: 'idle' };
  private readonly signInObservers = new Set<() => void>();
  private vault: Vault | undefined;
  private protectedFile: { storage: SecretStorage; encrypted: string | undefined } | undefined;
  private readonly locks = new Locks();
  private readonly refreshing = new Map<string, Refresh>();
  private readonly provider: MinecraftAuthProvider;

  constructor(
    private readonly clientId: string | undefined,
    private readonly file: string,
    private readonly secretStorage?: SecretStorage,
    fetcher = fetch,
  ) {
    this.provider = new MinecraftAuthProvider(clientId, fetcher);
    this.offline = new MinecraftOfflineProfiles(join(dirname(file), 'minecraft-offline-profiles.json'));
  }

  private async readEnvelope() {
    const info = await fileInfo(this.file);
    if (!info) return;
    if (!info.isFile() || info.nlink !== 1) throw new Error('Invalid protected profile file.');
    return v.parse(envelope, await readJson<unknown>(this.file)).encrypted;
  }

  private async load(): Promise<Vault> {
    if (this.vault) return this.vault;
    const empty = { activeId: null, profiles: new Map<string, Entry>() };
    const storage = this.secretStorage;
    if (!storage) return (this.vault = empty);
    let encrypted: string | undefined;
    let plain: unknown;
    try {
      if (storage.isAvailable && !(await storage.isAvailable())) return empty;
      encrypted = await this.readEnvelope();
      if (encrypted === undefined) {
        this.protectedFile = { storage, encrypted };
        return (this.vault = empty);
      }
      plain = JSON.parse(await storage.decrypt(encrypted));
    } catch {
      // Retry on the next access. A new sign-in during an outage stays in memory for this session.
      return empty;
    }

    const current = v.safeParse(currentVault, plain);
    if (current.success) {
      const { activeId, profiles, clientId } = current.output;
      const entries = new Map(
        profiles.map((entry) => [entry.profile.id, clientId === this.clientId ? entry : { profile: entry.profile }]),
      );
      this.protectedFile = { storage, encrypted };
      return (this.vault = { activeId: activeId && entries.has(activeId) ? activeId : null, profiles: entries });
    }

    const legacy = v.safeParse(legacyVault, plain);
    if (!legacy.success) return empty;
    const { clientId, ...entry } = legacy.output;
    const compatible = clientId === this.clientId;
    const migrated = {
      activeId: entry.profile.id,
      profiles: new Map([[entry.profile.id, compatible ? entry : { profile: entry.profile }]]),
    };
    this.protectedFile = { storage, encrypted };
    this.vault = migrated;
    if (compatible) await this.store(migrated).catch(() => {});
    return migrated;
  }

  private async store(vault: Vault) {
    const file = this.protectedFile;
    if (file) {
      try {
        let encrypted: string | undefined;
        if (vault.profiles.size) {
          const state = {
            version: 2,
            clientId: this.clientId ?? null,
            activeId: vault.activeId,
            profiles: [...vault.profiles.values()],
          };
          encrypted = await file.storage.encrypt(JSON.stringify(state));
          if (typeof encrypted !== 'string' || !encrypted) throw new Error('Invalid ciphertext.');
        }
        // OS access may have waited for a keychain prompt. Recheck before replacing or removing the file.
        if ((await this.readEnvelope()) !== file.encrypted) throw new Error('Changed protected profile file.');
        if (encrypted === undefined) await rm(this.file, { force: true });
        else await writeJson(this.file, { encrypted });
        file.encrypted = encrypted;
      } catch {
        throw new Error('Minecraft could not update the protected profile store.');
      }
    }
    this.vault = vault;
  }

  private microsoftProfiles(vault: Vault): MinecraftMicrosoftAccount[] {
    return [...vault.profiles.values()].map(({ profile, token, expiresAt, refresh }) => {
      const verified = token && expiresAt && expiresAt > Date.now();
      return {
        ...profile,
        kind: 'microsoft',
        state: verified ? 'ready' : refresh ? 'renew-online' : 'needs-sign-in',
        ...(verified && { validUntil: expiresAt }),
      };
    });
  }

  private async defaultId(vault: Vault) {
    const { selected } = await this.offline.load();
    return selected === undefined ? vault.activeId : selected;
  }

  private async view(vault: Vault): Promise<MinecraftAccounts> {
    const owners = this.microsoftProfiles(vault);
    const offline = await this.offline.overview(owners);
    return {
      activeId: offline.selected === undefined ? vault.activeId : offline.selected,
      persistent: this.protectedFile !== undefined,
      profiles: [...owners, ...offline.profiles],
      ...(offline.error && { offlineError: offline.error }),
      ...(this.playing && { playing: { ...this.playing } }),
    };
  }

  accounts(): Promise<MinecraftAccounts> {
    return this.locks.run('credentials', async () => this.view(await this.load()));
  }

  async account(): Promise<MinecraftAccount | null> {
    const { profiles, activeId } = await this.accounts();
    const active = profiles.find((row) => row.id === activeId);
    return active ? { id: active.id, name: active.name } : null;
  }

  createOffline(input: MinecraftOfflineInput) {
    return this.locks.run('credentials', async () => {
      const vault = await this.load();
      const saved = await this.offline.update(
        undefined,
        minecraftOfflineInput(input, true),
        this.microsoftProfiles(vault),
        (await this.defaultId(vault)) === null,
      );
      this.notify();
      return saved;
    });
  }

  editOffline(id: string, input: MinecraftOfflinePatch) {
    return this.locks.run('credentials', async () => {
      if (typeof id !== 'string' || !minecraftOfflineId.test(id)) throw new Error('Select a saved offline profile.');
      const saved = await this.offline.update(
        id,
        minecraftOfflineInput(input, false),
        this.microsoftProfiles(await this.load()),
        false,
      );
      this.notify();
      return saved;
    });
  }

  select(id: string): Promise<MinecraftAccounts> {
    return this.locks.run('credentials', async () => {
      const vault = await this.load();
      if (minecraftOfflineId.test(id)) {
        await this.offline.select(id);
        // Losing the local file must not silently switch offline play to an online sign-in.
        if (vault.activeId) await this.store({ ...vault, activeId: null });
      } else {
        if (!vault.profiles.has(id)) throw new Error('Select a saved Minecraft profile.');
        // A default change needs both stores. Validate the offline selection before changing either.
        await this.offline.load();
        if (vault.activeId !== id) await this.store({ ...vault, activeId: id });
        await this.offline.select(undefined);
      }
      this.notify();
      return this.view(await this.load());
    });
  }

  trackSession(identity: LaunchIdentity, child: ChildProcess) {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const playing: MinecraftPlayingAccount = { ...identity.profile, kind: identity.offline ? 'offline' : 'microsoft' };
    this.playing = playing;
    const ended = () => {
      child.removeListener('exit', ended);
      child.removeListener('close', ended);
      if (this.playing !== playing) return;
      this.playing = undefined;
      this.notify();
    };
    child.once('exit', ended);
    child.once('close', ended);
    this.notify();
  }

  private async forgetFrom(vault: Vault, id: string) {
    if (!vault.profiles.has(id)) return vault;
    const next = { activeId: vault.activeId === id ? null : vault.activeId, profiles: new Map(vault.profiles) };
    next.profiles.delete(id);
    await this.store(next);
    this.refreshing.get(id)?.cancel.abort();
    return next;
  }

  forget(id: string): Promise<MinecraftAccounts> {
    return this.locks.run('credentials', async () => {
      if (this.flow?.accountId === id) this.cancelFlow();
      if (minecraftOfflineId.test(id)) {
        await this.offline.forget(id);
        this.notify();
      } else {
        await this.forgetFrom(await this.load(), id);
        if (this.signIn.state === 'signed-in') this.setSignIn({ state: 'idle' });
        else this.notify();
      }
      return this.view(await this.load());
    });
  }

  subscribeSignIn(listener: () => void) {
    this.signInObservers.add(listener);
    return () => {
      this.signInObservers.delete(listener);
    };
  }

  readSignIn(): MinecraftSignInStatus {
    return this.signIn;
  }

  private setSignIn(status: MinecraftSignInStatus) {
    this.signIn = status;
    this.notify();
  }

  private notify() {
    for (const listener of this.signInObservers) {
      try {
        listener();
      } catch {
        // A window closing during notification does not interrupt sign-in.
      }
    }
  }

  private cancelFlow() {
    if (this.signIn.state === 'saving') return;
    this.flow?.cancel.abort(new AuthFailure('cancelled'));
    this.flow = undefined;
    this.setSignIn({ state: 'idle' });
  }

  async cancelSignIn(): Promise<void> {
    this.cancelFlow();
  }

  async begin(accountId?: string): Promise<void> {
    if (this.flow) throw new Error('A Microsoft sign-in is already in progress.');
    const flow: Flow = { accountId, cancel: new AbortController() };
    this.flow = flow;
    this.setSignIn({ state: 'requesting' });
    try {
      if (accountId !== undefined) {
        await this.locks.run('credentials', async () => {
          if (!(await this.load()).profiles.has(accountId))
            throw new Error('Select a saved Minecraft profile to reconnect.');
        });
      }
      const { signal } = flow.cancel;
      signal.throwIfAborted();
      const device = await this.provider.begin(signal);
      signal.throwIfAborted();
      const { url, code, expiresAt } = device;
      this.setSignIn({ state: 'waiting', device: { url, code, expiresAt } });
      void this.finish(flow, device).catch((error: unknown) => this.failFlow(flow, error));
    } catch (error) {
      this.failFlow(flow, error);
    }
  }

  private endFlow(flow: Flow, status: MinecraftSignInStatus) {
    if (this.flow !== flow) return;
    this.flow = undefined;
    this.setSignIn(status);
  }

  private failFlow(flow: Flow, error: unknown) {
    const message = error instanceof Error ? error.message : 'Microsoft sign-in could not be completed. Try again.';
    this.endFlow(flow, { state: 'failed', message: message.slice(0, 320) });
  }

  private async finish(flow: Flow, device: Awaited<ReturnType<MinecraftAuthProvider['begin']>>) {
    const entry = await this.provider.complete(device, flow.cancel.signal);
    return this.locks.run('credentials', async () => {
      const stored = await this.load();
      flow.cancel.signal.throwIfAborted();
      if (device.expiresAt <= Date.now()) throw new AuthFailure('expired');
      const id = entry.profile.id;
      if (flow.accountId !== undefined && (id !== flow.accountId || !stored.profiles.has(flow.accountId))) {
        throw new Error('Sign in with the same Minecraft profile to reconnect this account.');
      }
      const offline = await this.offline.overview(this.microsoftProfiles(stored));
      flow.cancel.signal.throwIfAborted();
      // Keep an approved identity available for explicit use without guessing the default player.
      const activate = flow.accountId === undefined && !offline.error && !offline.selected;
      const activeId = offline.error ? null : activate ? id : stored.activeId;
      this.setSignIn({ state: 'saving' });
      await this.store({ activeId, profiles: new Map(stored.profiles).set(id, entry) });
      if (activate && offline.selected === null) {
        await this.offline.followAfterSignIn();
      }
      this.refreshing.get(id)?.cancel.abort();
      this.endFlow(flow, { state: 'signed-in' });
    });
  }

  async launchCredentials(id?: string): Promise<LaunchIdentity> {
    const selection = await this.locks.run('credentials', async () => {
      const vault = await this.load();
      const selected = id ?? (await this.defaultId(vault));
      if (selected && minecraftOfflineId.test(selected)) {
        return { credentials: await this.offline.launch(selected, this.microsoftProfiles(vault)) };
      }
      const entry = selected && vault.profiles.get(selected);
      if (!entry)
        throw new Error(
          id
            ? 'Reconnect or change the Minecraft profile for this instance.'
            : 'Select or sign in to a Minecraft profile before launching.',
        );
      const credentials = launchIdentity(entry);
      if (credentials) return { credentials };
      if (!entry.refresh) throw new AuthFailure('expired');

      const current = this.refreshing.get(entry.profile.id);
      if (current?.entry === entry) return { pending: current.done };
      const cancel = new AbortController();
      const work = { entry, cancel, done: this.refresh(entry, entry.refresh, cancel.signal) };
      this.refreshing.set(entry.profile.id, work);
      void work.done
        .finally(() => {
          if (this.refreshing.get(entry.profile.id) === work) this.refreshing.delete(entry.profile.id);
        })
        .catch(() => {});
      return { pending: work.done };
    });
    return selection.credentials ?? selection.pending;
  }

  private async refresh(entry: Entry, refresh: string, cancel: AbortSignal): Promise<LaunchIdentity> {
    const id = entry.profile.id;
    const signal = AbortSignal.any([cancel, AbortSignal.timeout(40_000)]);
    let next: AuthorizedProfile;
    try {
      next = await this.provider.refresh(refresh, signal);
      if (next.profile.id !== id) throw new AuthFailure('denied');
    } catch (error) {
      if (cancel.aborted) throw new Error('The selected Minecraft profile changed. Select a profile and retry.');
      if (error instanceof AuthFailure && ['expired', 'denied', 'entitlement', 'profile'].includes(error.kind)) {
        await this.locks.run('credentials', async () => {
          const vault = await this.load();
          if (vault.profiles.get(id) === entry) {
            await this.store({ ...vault, profiles: new Map(vault.profiles).set(id, { profile: entry.profile }) });
            this.notify();
          }
        });
      }
      throw error;
    }

    return this.locks.run('credentials', async () => {
      const vault = await this.load();
      if (cancel.aborted || vault.profiles.get(id) !== entry) {
        throw new Error('The selected Minecraft profile changed. Select a profile and retry.');
      }
      const credentials = launchIdentity(next);
      if (!credentials) throw new AuthFailure('expired');
      await this.store({ ...vault, profiles: new Map(vault.profiles).set(id, next) });
      this.notify();
      return credentials;
    });
  }

  signOut(): Promise<void> {
    this.cancelFlow();
    return this.locks.run('credentials', async () => {
      const vault = await this.load();
      const current = await this.defaultId(vault);
      if (current && minecraftOfflineId.test(current)) await this.offline.select(null);
      else if (current) await this.forgetFrom(vault, current);
      if (this.signIn.state === 'signed-in') this.setSignIn({ state: 'idle' });
      else this.notify();
    });
  }
}
