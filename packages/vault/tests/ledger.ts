import type { Directory, Edit, Profile } from '../src/client';
import { encryptEdits } from '../src/operations';
import { Timeline } from '../src/projection';
import { log, Store } from '../src/storage';
import { storage, testPlatform } from './memory';

// Real projection, attachment encryption, snapshot and log storage. The
// identity ports expose their inputs so callers can inspect disclosure.
export async function ledger() {
  const memory = storage();
  const profile: Profile = {
    id: crypto.randomUUID(),
    publicKey: 'owner',
    signingKey: 'verify',
    protectionId: crypto.randomUUID(),
    wrappedKey: 'wrapped',
    recovery: 'recovery',
    recoveryVerifier: 'verifier',
  };
  const directory: Directory = {
    owner: profile.id,
    id: crypto.randomUUID(),
    epoch: 1,
    head: 0,
    destroyKey: 'destroy',
    members: [
      {
        id: profile.id,
        publicKey: profile.publicKey,
        signingKey: profile.signingKey,
        write: true,
        history: true,
        item: null,
      },
    ],
  };
  const host = testPlatform({
    ...memory.host,
    async open(_, data) {
      return data;
    },
    async seal(_, ciphertext, recipients) {
      return { ciphertext, keys: recipients.map(({ id }) => ({ recipient: id, box: 'test' })) };
    },
    async verify() {},
    async signingKey() {
      return profile.signingKey;
    },
    async attest() {
      return 'signature';
    },
    async authenticateArchive() {
      return 'mac';
    },
    async localIndex(rows) {
      return rows.map(([, value]) => value);
    },
  });
  const store = new Store(memory.host);
  const initial = { commits: log(), pending: log(), directory, cursor: 0, published: false };
  await store.put(store.state, { ...store.state, profile, replicas: [initial] });
  const timeline = () => new Timeline(store.reader(), host, store.state.replicas[0]!, () => true);
  async function write(...edits: Edit[]) {
    const t = timeline();
    const view = await t.project();
    const batch = await encryptEdits(host, profile.id, directory, edits, view, t);
    const { pending, append } = await t.prepare(t.cache, batch);
    await store.put(store.state, { ...store.state, replicas: [{ ...t.replica, pending }] }, false, append);
    return batch;
  }
  return { ...memory, host, store, profile, directory, timeline, write };
}
