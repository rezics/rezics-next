import type { Envelope, Profile, KeyTransfer } from './protocol';
export type Recipient = Pick<Profile, 'id' | 'publicKey'>;
export type Snapshot = { manifest: string; records: [string, string][] };
// Each read checks the manifest and returns rows from that same transaction.
// The cursor is exclusive in either direction. An empty cursor starts at the edge.
export interface Persistence {
  manifest(): Promise<string | null>;
  scan(
    expected: string,
    prefix: string,
    after: string,
    limit: number,
    reverse?: boolean,
    keysOnly?: boolean,
  ): Promise<Snapshot['records']>;
  get(expected: string, keys: string[]): Promise<Snapshot['records']>;
  count(expected: string, prefix: string): Promise<number>;
  swap(expected: string | null, next: Snapshot, remove: string[], clearPrefixes?: string[]): Promise<boolean>;
}

export interface Platform extends Persistence {
  managed(owner: Recipient, content: string, authority: string): Promise<void>;
  create(password: string | null): Promise<{ profile: Omit<Profile, 'signingKey'>; recoveryCode: string }>;
  // A credential extension runs outside Tauri and can use only an existing device binding.
  openDeviceKey?(id: string): Promise<string>;
  unlock(profile: Profile, password: string, recovery: boolean): Promise<void>;
  confirm(profile: Profile, password: string, recovery: boolean): Promise<void>;
  wrapLocal(installation: string, key: string): Promise<string>;
  openLocal(owner: Recipient, installation: string, key: string, sealed: string, confirm: boolean): Promise<void>;
  rewrap(password: string): Promise<string>;
  enroll(
    device: string,
    id: string,
    password: string,
  ): Promise<{ verifier: string; protected: string; unlock: string }>;
  unlockDevice(
    owner: Recipient,
    device: string,
    id: string,
    password: string,
    protectedKey: string,
    unlock: string,
  ): Promise<void>;
  approve(
    device: string,
    id: string,
    password: string,
    protectedKey: string,
    context: string,
    recipient: Recipient,
  ): Promise<KeyTransfer>;
  beginTransfer(id: string): Promise<Recipient>;
  endTransfer(): Promise<void>;
  acceptTransfer(context: string, envelope: string, owner: Recipient): Promise<void>;
  delegate(context: string, recipient: Recipient): Promise<KeyTransfer>;
  takeOver(
    context: string,
    envelope: string,
    profile: Profile,
    protectionId: string,
    password: string,
  ): Promise<{ wrappedKey: string; proof: string }>;
  lock(): Promise<void>;
  seal(context: string, plaintext: string, recipients: Recipient[]): Promise<{ ciphertext: string; keys: Envelope[] }>;
  open(context: string, ciphertext: string, box: string): Promise<string>;
  rebox(context: string, box: string, recipient: Recipient): Promise<string>;
  destruction(): Promise<{ publicKey: string; code: string }>;
  localIndex(rows: [string, string][], read: boolean): Promise<string[]>;
  signingKey(): Promise<string>;
  attest(message: string): Promise<string>;
  verify(publicKey: string, message: string, signature: string): Promise<void>;
  sign(code: string, message: string, publicKey: string): Promise<string>;
  authenticateArchive(digest: string): Promise<string>;
  verifyArchive(digest: string, mac: string): Promise<void>;
  otp(
    seed: string,
    timeMs: number,
    algorithm: 'SHA1' | 'SHA256' | 'SHA512',
    digits: 6 | 8,
    period: number,
  ): Promise<string>;
}
