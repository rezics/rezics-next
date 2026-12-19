// Opaque payloads and key envelopes use standard padded base64. All identifiers except the
// authenticated account subject are UUIDs. Times are UTC ISO 8601 strings.
export type Profile = { signingKey: string; id: string; publicKey: string; wrappedKey: string; recovery: string };
export type Identity = Profile & { account: string };
export type Member = {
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
  destroyKey: string;
};
export type Envelope = { recipient: string; box: string };
export type Revision = {
  id: string;
  item: string;
  parents: string[];
  restoredFrom?: string;
  ciphertext: string;
  keys: Envelope[];
};
export type Batch = { id: string; created: string; revisions: Revision[] };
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
export type SyncOverview = { profile: Identity; directories: Directory[]; devices: Device[] };
export function grantMessage(vault: string, owner: Pick<Profile, 'id' | 'publicKey' | 'signingKey'>, member: Member) {
  return JSON.stringify([
    'rezics-vault-grant-v1',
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
