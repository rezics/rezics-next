// Opaque payloads and key envelopes use standard padded base64. All identifiers except the
// authenticated account subject are UUIDs. Times are UTC ISO 8601 strings.
export type Profile = {
  signingKey: string;
  id: string;
  publicKey: string;
  protectionId: string;
  wrappedKey: string | null;
  recovery: string | null;
  recoveryVerifier: string | null;
};
export type Domain = 'managed' | 'independent';
export const domainOf = (id: string): Domain => (id[14] === '8' ? 'managed' : 'independent');

// An ID received out of band commits to both keys and the recovery policy.
// Changing any of the three must change the address users verify.
export async function profileAddress(domain: Domain, publicKey: string, signingKey: string) {
  const digest = await checksum(JSON.stringify(['rezics-vault-address-v1', domain, publicKey, signingKey]));
  const bytes = Uint8Array.from(atob(digest), (c) => c.charCodeAt(0)).slice(0, 16);
  bytes[6] = (bytes[6]! & 15) | (domain === 'managed' ? 128 : 64);
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export type ManagedRelease = { created: boolean; profile: Identity; content: string; authority: string };
export const releaseLabel = (account: string, device: string, profile: string, purpose: 'content' | 'authority') =>
  new TextEncoder().encode(JSON.stringify(['rezics-vault-release-v1', account, device, profile, purpose]));

export type Identity = Profile & { account: string };
export type Member = {
  emergency?: string;
  signingKey: string;
  proof?: string;
  id: string;
  publicKey: string;
  item: string | null;
  write: boolean;
  history: boolean;
};
export type Directory = {
  id: string;
  owner: string;
  epoch: number;
  head: number;
  members: Member[];
  // Writers include these owner-signed recipients when sealing future edits. They have no access yet.
  standby?: Member[];
  destroyKey: string;
};
export type Envelope = { recipient: string; box: string };
export const chunkBytes = 256 * 1024;
export const chunkOverhead = 12 + 16; // AES-GCM IV and tag.
export const chunkCount = (size: number) => Math.max(1, Math.ceil(size / chunkBytes));
export function validChunkSize(sealed: number, index: number, count: number) {
  const size = sealed - chunkOverhead;
  return (
    index >= 0 &&
    index < count &&
    (index + 1 === count ? size >= (count === 1 ? 0 : 1) && size <= chunkBytes : size === chunkBytes)
  );
}
// This descriptor travels only inside the signed, encrypted item.
export type Attachment = {
  id: string;
  name: string;
  type: string;
  size: number;
  vault: string;
  item: string;
  // A revision authorizes access. Several revisions of the same item may
  // point at one immutable version of the bytes.
  revision: string;
  version: string;
  key: string;
};
export type Revision = {
  fileVersion?: string;
  // Ordered SHA-256 checksums of the encoded encrypted chunks. Bound by the revision context.
  chunks?: string[];
  id: string;
  item: string;
  parents: string[];
  restoredFrom?: string;
  ciphertext: string;
  keys: Envelope[];
};
// Reviewed writes are conditional until accepted. A full-vault decision also
// fixes the accepted prefix. Item decisions allow unrelated work to continue.
export type Review = { epoch: number; audience: string; through?: number };
export type Batch = { id: string; created: string; revisions: Revision[]; review?: Review };

export function audience(directory: Directory, items: Iterable<string>) {
  const scope = new Set(items);
  const members = (rows: Member[]) =>
    rows
      .filter((row) => row.item === null || scope.has(row.item))
      .map((m) => JSON.stringify([m.id, m.publicKey, m.signingKey, m.item, m.write, m.history, m.emergency ?? null]))
      .sort();
  return checksum(
    JSON.stringify([
      'rezics-vault-audience-v1',
      directory.id,
      directory.owner,
      directory.destroyKey,
      directory.epoch,
      [...scope].sort(),
      members(directory.members),
      members(directory.standby ?? []),
    ]),
  );
}

export const reviewFields = (review?: Review) =>
  review ? [review.epoch, review.audience, review.through ?? null] : null;
export const pushLimit = 32;
export type Commit = Batch & { seq: number; recorded: string; actor: string; device: string };
// Only a fresh insert binds this device's exact submission to a recorded time.
// An idempotent retry may refer to another device or a now-hidden version.
export type Receipt = Pick<Commit, 'id' | 'seq'> & { recorded: string | null };
export type Page = { commits: Commit[]; next: number; head: number; epoch: number };
export type Grant = { member: Member; head: number; epoch: number; boxes: { revision: string; box: string }[] };
export type Destruction = {
  id: string;
  vault: string;
  head: number;
  kind: 'revision' | 'item' | 'vault';
  target: string;
};
export const authorization = (d: Destruction) =>
  JSON.stringify(['rezics-vault-destroy-v1', d.id, d.vault, d.head, d.kind, d.target]);
export type DeviceLabel = { ciphertext: string; box: string };
export type Device = { id: string; lastSeen: string; revoked: boolean; label: DeviceLabel | null };
export type KeyTransfer = { box: string; proof: string };
export type Trust = { id: string; device: string; verifier: string; proof: string };
export type DeviceRequest = {
  handoff?: string | null;
  id: string;
  device: string;
  publicKey: string;
  expires: string;
  binding: string;
  purpose: 'unlock' | 'reset';
};
export type RecoveryInbox = { canEnroll: boolean; trusted: Trust[]; requests: DeviceRequest[] };
export type DeviceDelivery = { promote: boolean; recipient: DeviceRequest; authority: Trust; transfer: KeyTransfer };
export type Delegation = { owner: Profile; transfer: KeyTransfer };
type Keys = Pick<Profile, 'id' | 'publicKey' | 'signingKey'>;
const identityKeys = (p: Keys) => [p.id, p.publicKey, p.signingKey];
export const takeoverContext = (id: string, owner: Keys, contact: Keys) =>
  JSON.stringify(['rezics-vault-takeover-v1', id, identityKeys(owner), identityKeys(contact)]);
export const delegationProof = (context: string, box: string) =>
  JSON.stringify(['rezics-vault-delegation-v1', context, box]);
export const replacementProof = (context: string, previous: string, protectionId: string, next: string) =>
  JSON.stringify(['rezics-vault-replace-v1', context, previous, protectionId, next]);
export const trustProof = (profile: Keys, t: Omit<Trust, 'proof'>) =>
  JSON.stringify(['rezics-vault-commit-v1', 'enroll', identityKeys(profile), t.device, t.id, t.verifier]);
export const recoveryApproval = (profile: Profile, t: Omit<Trust, 'proof'>) =>
  JSON.stringify(['rezics-vault-recovery-approval-v1', profile.protectionId, trustProof(profile, t)]);
export const deviceContext = (profile: Keys, r: DeviceRequest, promote = false) =>
  JSON.stringify([
    'rezics-vault-device-v1',
    identityKeys(profile),
    r.id,
    r.device,
    r.publicKey,
    r.expires,
    r.binding,
    r.handoff ?? null,
    r.purpose,
    promote,
  ]);
export const approvalProof = (context: string, box: string) =>
  JSON.stringify(['rezics-vault-approval-v1', context, box]);
export type EmergencyTerms = {
  role: 'read' | 'takeover';
  vault: string | null;
  delay: number;
};
export type Emergency = EmergencyTerms & {
  id: string;
  owner: string;
  contact: string;
  peer: Pick<Profile, 'id' | 'publicKey' | 'signingKey'>;
  status: 'invited' | 'accepted' | 'confirmed' | 'requested' | 'granted';
  version: number;
  requested: string | null;
  deadline: string | null;
  ready: boolean;
  completed?: boolean;
};
export type EmergencyAction = 'accept' | 'confirm' | 'request' | 'cancel' | 'deny' | 'claim' | 'revoke' | 'decline';
export type EmergencyEvent = Pick<Emergency, 'owner' | 'contact' | 'delay' | 'vault'> & {
  seq: number;
  emergency: string;
  action: string;
  actor: string | null;
  device: string | null;
  recorded: string;
};
export type SyncOverview = {
  profile: Identity;
  directories: Directory[];
  devices: Device[];
  recovery: RecoveryInbox;
  emergency: Emergency[];
};
export function grantMessage(vault: string, owner: Pick<Profile, 'id' | 'publicKey' | 'signingKey'>, member: Member) {
  return JSON.stringify([
    ...(member.emergency ? ['rezics-vault-emergency-grant-v1', member.emergency] : ['rezics-vault-grant-v1']),
    vault,
    owner.id,
    owner.publicKey,
    owner.signingKey,
    member.id,
    member.publicKey,
    member.signingKey,
    member.item,
    member.write,
    member.history,
  ]);
}

export async function checksum(payload: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

// Authorize writes separately from retrieval of ciphertext by a locked device.
export async function mutationMessage(device: string, method: string, path: string, body: unknown) {
  return JSON.stringify([
    'rezics-vault-commit-v1',
    'request',
    device,
    method,
    path,
    await checksum(JSON.stringify(body ?? null)),
  ]);
}

// Separate the locked installation's transport proof from the unlocked author's signature.
export async function sessionMessage(
  device: string,
  verifier: string,
  token: string | undefined,
  method: string,
  path: string,
  body: unknown,
  nonce: string,
  issued: number,
) {
  const binding = await mutationMessage(device, method, path, body);
  return new TextEncoder().encode(
    JSON.stringify(['rezics-vault-session-v1', verifier, token ? await checksum(token) : null, binding, nonce, issued]),
  );
}
