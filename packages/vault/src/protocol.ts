// Opaque payloads and key envelopes use standard padded base64. All identifiers except the
// authenticated account subject are UUIDs. Times are UTC ISO 8601 strings.
export type Profile = { id: string; publicKey: string; wrappedKey: string; recovery: string }
export type Identity = Profile & { account: string }
export type Member = { id: string; publicKey: string; item: string | null; write: boolean; history: boolean }
export type Directory = { id: string; owner: string; epoch: number; head: number; members: Member[]; destroyKey: string }
export type Envelope = { recipient: string; box: string }
export type Revision = {
  id: string; item: string; parents: string[]; restoredFrom?: string
  ciphertext: string; keys: Envelope[]
}
export type Batch = { id: string; created: string; revisions: Revision[] }
export type Commit = Batch & { seq: number; recorded: string; actor: string; device: string }
export type Page = { commits: Commit[]; next: number; head: number; epoch: number }
export type Grant = { member: Member; head: number; epoch: number; boxes: { revision: string; box: string }[] }
export type Destruction = { id: string; vault: string; head: number; kind: 'revision' | 'item' | 'vault'; target: string }
export const authorization = (d: Destruction) => JSON.stringify(['rezics-vault-destroy-v1',d.id,d.vault,d.head,d.kind,d.target])
export type Device = { id: string; lastSeen: string; revoked: boolean }
