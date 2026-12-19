import type { Envelope, Profile, KeyTransfer } from './protocol';
export type Recipient = Pick<Profile, 'id' | 'publicKey'>;
export type Snapshot = { manifest: string; records: [string, string][] };
export interface Platform {
  read(): Promise<Snapshot | null>;
  swap(expected: string | null, next: Snapshot, remove: string[]): Promise<boolean>;
  create(id: string, password: string): Promise<{ profile: Omit<Profile, 'signingKey'>; recoveryCode: string }>;
  unlock(profile: Profile, password: string, recovery: boolean): Promise<void>;
  confirm(profile: Profile, password: string, recovery: boolean): Promise<void>;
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
    password: string,
  ): Promise<{ wrappedKey: string; proof: string }>;
  lock(): Promise<void>;
  seal(context: string, plaintext: string, recipients: Recipient[]): Promise<{ ciphertext: string; keys: Envelope[] }>;
  open(context: string, ciphertext: string, box: string): Promise<string>;
  rebox(context: string, box: string, recipient: Recipient): Promise<string>;
  destruction(): Promise<{ publicKey: string; code: string }>;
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
