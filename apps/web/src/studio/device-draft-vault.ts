import {
  deviceDraftAddress,
  deviceDraftByteLimit,
  deviceDraftVersion,
  parseDeviceDraft,
  type DeviceDraft,
  type DeviceDraftEntry,
  type DeviceDraftScope,
} from './device-draft';
import {
  deviceDraftIvBytes,
  deviceDraftSaltBytes,
  deviceDraftStorage,
  deviceDraftTagBytes,
  quarantinedDeviceDraft,
  sealedDeviceDraft,
  type DeviceDraftStorage,
  type SealedDeviceDraft,
} from './device-draft-storage';

type ReadFailure = Readonly<{ state: 'locked' | 'changed' | 'corrupt' | 'unavailable' }>;
export type DeviceDraftRead = Readonly<{ state: 'ready'; entry: DeviceDraftEntry | null }> | ReadFailure;
export type DeviceDraftWrite =
  | Readonly<{ state: 'saved'; token: string }>
  | Readonly<{ state: 'changed' | 'corrupt' | 'invalid' | 'unavailable' }>;
export type DeviceDraftRemove = Readonly<{ state: 'removed' | 'changed' | 'corrupt' | 'unavailable' }>;

export type StudioDeviceDraftVault = Readonly<{
  read(signal?: AbortSignal, expectedToken?: string): Promise<DeviceDraftRead>;
  write(draft: DeviceDraft, expectedToken: string | null, signal?: AbortSignal): Promise<DeviceDraftWrite>;
  remove(expectedToken: string, signal?: AbortSignal): Promise<DeviceDraftRemove>;
  close(): void;
}>;

export type StudioDeviceDraftReader = Pick<StudioDeviceDraftVault, 'read'> & {
  readonly signal: AbortSignal;
  unlockedFor(scope: DeviceDraftScope): boolean;
};

type MountedVault = StudioDeviceDraftVault & StudioDeviceDraftReader;

type DeviceDraftOpen =
  | Readonly<{ state: 'ready'; vault: MountedVault; entry: DeviceDraftEntry | null }>
  | ReadFailure;

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const purpose = 'rezics-studio-device-draft';
const quarantineChannel = 'rezics-studio-device-draft-quarantine';
const workFactor = 600_000;
const locked = { state: 'locked' } as const;
const corrupt = { state: 'corrupt' } as const;
const unavailable = { state: 'unavailable' } as const;
const changed = { state: 'changed' } as const;

async function deviceDraftKey(address: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify([purpose, address])));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function unlockKey(passphrase: string, salt: ArrayBuffer): Promise<CryptoKey> {
  const bytes = encoder.encode(passphrase);
  try {
    const secret = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', iterations: workFactor, salt },
      secret,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  } finally {
    bytes.fill(0);
  }
}

function cryptography(address: string, { token, iv }: Pick<SealedDeviceDraft, 'token' | 'iv'>): AesGcmParams {
  return {
    name: 'AES-GCM',
    iv,
    additionalData: encoder.encode(JSON.stringify([purpose, deviceDraftVersion, address, token])),
    tagLength: deviceDraftTagBytes * 8,
  };
}

async function openDraft(
  sealed: SealedDeviceDraft,
  address: string,
  postId: string,
  key: CryptoKey,
  signal?: AbortSignal,
): Promise<DeviceDraftRead> {
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(cryptography(address, sealed), key, sealed.ciphertext);
  } catch {
    return signal?.aborted ? unavailable : locked;
  }
  try {
    if (signal?.aborted) return unavailable;
    const draft = parseDeviceDraft(JSON.parse(decoder.decode(plaintext)), postId);
    return draft ? { state: 'ready', entry: { token: sealed.token, draft } } : corrupt;
  } catch {
    return corrupt;
  } finally {
    new Uint8Array(plaintext).fill(0);
  }
}

async function sealDraft(
  draft: DeviceDraft,
  address: string,
  salt: ArrayBuffer,
  key: CryptoKey,
): Promise<SealedDeviceDraft | null> {
  const serialized = JSON.stringify(draft);
  if (serialized.length > deviceDraftByteLimit) return null;
  const plaintext = encoder.encode(serialized);
  try {
    if (plaintext.byteLength > deviceDraftByteLimit) return null;
    const token = crypto.randomUUID();
    const iv = crypto.getRandomValues(new Uint8Array(deviceDraftIvBytes)).buffer;
    const ciphertext = await crypto.subtle.encrypt(cryptography(address, { token, iv }), key, plaintext);
    return { version: deviceDraftVersion, token, iv, salt, ciphertext };
  } finally {
    plaintext.fill(0);
  }
}

// A write or quarantine can commit in another tab while decryption is pending.
function checkStoredVersion(latest: unknown, token: string, signal: AbortSignal): ReadFailure | null {
  if (signal.aborted) return unavailable;
  if (quarantinedDeviceDraft(latest)) return locked;
  return sealedDeviceDraft(latest)?.token === token ? null : changed;
}

function mountedVault(input: {
  address: string;
  postId: string;
  storageKey: string;
  salt: ArrayBuffer;
  key: CryptoKey;
  storage: DeviceDraftStorage;
}): MountedVault {
  const { address, postId, storageKey, salt, storage } = input;
  const lifetime = new AbortController();
  let key: CryptoKey | null = input.key;
  const currentSignal = (signal?: AbortSignal) =>
    signal ? AbortSignal.any([lifetime.signal, signal]) : lifetime.signal;

  return {
    signal: lifetime.signal,
    unlockedFor(scope) {
      return key !== null && deviceDraftAddress(scope) === address;
    },
    async read(signal, expectedToken) {
      const current = currentSignal(signal);
      if (!key || current.aborted) return unavailable;
      try {
        const stored = await storage.read(storageKey, current);
        if (!key || current.aborted) return unavailable;
        if (stored === undefined) return expectedToken === undefined ? { state: 'ready', entry: null } : changed;
        if (quarantinedDeviceDraft(stored)) return locked;
        const sealed = sealedDeviceDraft(stored);
        if (!sealed) return corrupt;
        if (expectedToken !== undefined && sealed.token !== expectedToken) return changed;
        const read = await openDraft(sealed, address, postId, key, current);
        if (read.state !== 'ready') return read;
        const latest = await storage.read(storageKey, current);
        return checkStoredVersion(latest, sealed.token, current) ?? read;
      } catch {
        return unavailable;
      }
    },
    async write(draft, expectedToken, signal) {
      const current = currentSignal(signal);
      if (!key || current.aborted) return unavailable;
      try {
        const parsed = parseDeviceDraft(draft, postId);
        if (!parsed) return { state: 'invalid' };
        const replacement = await sealDraft(parsed, address, salt, key);
        if (!replacement) return { state: 'invalid' };
        if (current.aborted) return unavailable;
        const result = await storage.exchange(storageKey, { kind: 'replace', expectedToken, replacement }, current);
        if (current.aborted) return unavailable;
        return result === 'updated' ? { state: 'saved', token: replacement.token } : { state: result };
      } catch {
        return unavailable;
      }
    },
    async remove(expectedToken, signal) {
      const current = currentSignal(signal);
      if (!key || current.aborted) return unavailable;
      try {
        const result = await storage.exchange(
          storageKey,
          { kind: 'replace', expectedToken, replacement: null },
          current,
        );
        if (current.aborted) return unavailable;
        return { state: result === 'updated' ? 'removed' : result };
      } catch {
        return unavailable;
      }
    },
    close() {
      key = null;
      lifetime.abort();
    },
  };
}

async function openDeviceDraft(
  scope: DeviceDraftScope,
  passphrase: string,
  liftQuarantine: boolean,
  signal: AbortSignal,
  storage: DeviceDraftStorage,
): Promise<DeviceDraftOpen> {
  const address = deviceDraftAddress(scope);
  const postId = scope.postId;
  if (!address || signal.aborted) return unavailable;
  if (!passphrase || passphrase.length > 1024) return locked;
  try {
    const storageKey = await deviceDraftKey(address);
    if (signal.aborted) return unavailable;
    const stored = await storage.read(storageKey, signal);
    if (signal.aborted) return unavailable;
    const quarantine = quarantinedDeviceDraft(stored);
    if (quarantine && !liftQuarantine) return locked;
    const sealed = quarantine ? quarantine.sealed : sealedDeviceDraft(stored);
    if (stored !== undefined && !quarantine && !sealed) return corrupt;
    const salt = sealed?.salt ?? crypto.getRandomValues(new Uint8Array(deviceDraftSaltBytes)).buffer;
    const key = await unlockKey(passphrase, salt);
    if (signal.aborted) return unavailable;
    const read = sealed
      ? await openDraft(sealed, address, postId, key, signal)
      : ({ state: 'ready', entry: null } as const);
    if (read.state !== 'ready') return read;
    let entry = read.entry;
    if (quarantine) {
      const replacement = entry ? await sealDraft(entry.draft, address, salt, key) : null;
      if (signal.aborted || (entry && !replacement)) return unavailable;
      const updated = await storage.exchange(
        storageKey,
        { kind: 'lift', expectedToken: quarantine.quarantineToken, replacement },
        signal,
      );
      if (updated !== 'updated' || signal.aborted) return unavailable;
      if (entry && replacement) entry = { ...entry, token: replacement.token };
    } else if (sealed) {
      const latest = await storage.read(storageKey, signal);
      const failure = checkStoredVersion(latest, sealed.token, signal);
      if (failure) return failure;
    }
    const vault = mountedVault({ address, postId, storageKey, salt, key, storage });
    return { state: 'ready', vault, entry };
  } catch {
    return unavailable;
  }
}

/** This browser-only unlock never lifts a previously observed denial. */
export function openStudioDeviceDraft(
  scope: DeviceDraftScope,
  passphrase: string,
  signal = new AbortController().signal,
  storage: DeviceDraftStorage = deviceDraftStorage,
): Promise<DeviceDraftOpen> {
  return openDeviceDraft(scope, passphrase, false, signal, storage);
}

/** Call only after current native edit and platform grant admission for this exact account, epoch and draft. */
export function openGrantedStudioDeviceDraft(
  scope: DeviceDraftScope,
  passphrase: string,
  signal = new AbortController().signal,
  storage: DeviceDraftStorage = deviceDraftStorage,
): Promise<DeviceDraftOpen> {
  return openDeviceDraft(scope, passphrase, true, signal, storage);
}

/** Fence an explicitly denied scope without discarding its encrypted writing. */
export async function quarantineStudioDeviceDraft(
  scope: DeviceDraftScope,
  signal = new AbortController().signal,
  storage: DeviceDraftStorage = deviceDraftStorage,
): Promise<boolean> {
  const address = deviceDraftAddress(scope);
  if (!address || signal.aborted) return false;
  try {
    const storageKey = await deviceDraftKey(address);
    if (signal.aborted) return false;
    const result = await storage.exchange(storageKey, { kind: 'quarantine', token: crypto.randomUUID() }, signal);
    if (result === 'updated') announceQuarantine(storageKey);
    return result === 'updated' && !signal.aborted;
  } catch {
    return false;
  }
}

function announceQuarantine(storageKey: string) {
  try {
    const channel = new BroadcastChannel(quarantineChannel);
    try {
      channel.postMessage(storageKey);
    } finally {
      channel.close();
    }
  } catch {
    // Fresh unlock and every storage transaction still enforce the committed quarantine.
  }
}

/** Retire an already rendered copy if another tab confirms denial for the same exact scope. */
export function subscribeStudioDeviceDraftQuarantine(scope: DeviceDraftScope, onQuarantine: () => void): () => void {
  const lifetime = new AbortController();
  const address = deviceDraftAddress(scope);
  if (!address) return () => lifetime.abort();
  const key = deviceDraftKey(address);
  let channel: BroadcastChannel | undefined;
  let reported = false;
  async function check(notice?: unknown) {
    try {
      const storageKey = await key;
      if (lifetime.signal.aborted || reported || (notice !== undefined && notice !== storageKey)) return;
      const stored = await deviceDraftStorage.read(storageKey, lifetime.signal);
      if (!lifetime.signal.aborted && !reported && quarantinedDeviceDraft(stored)) {
        reported = true;
        onQuarantine();
      }
    } catch {
      // A transient observation failure does not change the durable access state.
    }
  }
  try {
    channel = new BroadcastChannel(quarantineChannel);
    channel.onmessage = (event: MessageEvent) => void check(event.data);
  } catch {
    // A browser can lack cross-tab delivery while supporting IndexedDB.
  }
  void check();
  return () => {
    lifetime.abort();
    channel?.close();
  };
}
