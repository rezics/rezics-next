import { expect, test } from 'bun:test';
import { decrypt, safeContent } from '../src/history';
import { passkeyHead } from '../src/passkey';
import { Timeline } from '../src/projection';
import { log, root, Store } from '../src/storage';
import { storage, testPlatform } from './memory';
import type { Batch, Commit, Content } from '../src/client';

function ledger() {
  const { host: persistence, reads, blocks } = storage();
  const profile = {
    id: crypto.randomUUID(),
    publicKey: 'owner',
    signingKey: 'verify',
    protectionId: crypto.randomUUID(),
    wrappedKey: 'key',
    recovery: 'recovery',
    recoveryVerifier: 'verifier',
  };
  const writer = {
    id: profile.id,
    publicKey: profile.publicKey,
    signingKey: profile.signingKey,
    item: null,
    write: true,
    history: true,
  };
  const directory = {
    id: crypto.randomUUID(),
    owner: profile.id,
    members: [writer],
    destroyKey: 'erase',
    epoch: 1,
    head: 0,
  };
  const store = new Store(persistence);
  const replica = { commits: log(), pending: log(), directory, cursor: 0, published: true };
  const host = testPlatform({
    ...persistence,
    async open(_aad: string, data: string) {
      return data;
    },
    async verify() {},
    async localIndex(rows: [string, string][]) {
      return rows.map(([, text]) => text);
    },
  });
  function revision(id: string, parents: string[], value: Content, deleted = false) {
    return {
      id: crypto.randomUUID(),
      item: id,
      parents,
      ciphertext: JSON.stringify({ writer, payload: JSON.stringify({ value, deleted }) }),
      keys: [{ recipient: profile.id, box: 'test' }],
    };
  }
  const batches: Commit[] = [];
  function append(...revisions: Batch['revisions']) {
    const seq = batches.length * 2 + 1;
    const recorded = new Date(seq * 1000).toISOString();
    const commit = {
      id: crypto.randomUUID(),
      created: recorded,
      recorded,
      seq,
      device: store.state.device,
      actor: profile.id,
      revisions,
    };
    batches.push(commit);
    return commit;
  }
  async function save(pending: Batch) {
    directory.head = replica.cursor = batches.at(-1)!.seq;
    await store.reader().append(replica.commits, batches);
    await store.reader().append(replica.pending, [pending]);
    await store.put(store.state, { ...store.state, profile, replicas: [replica] });
  }
  const timeline = () => new Timeline(store.reader(), host, replica, () => true);
  return { host, profile, replica, reads, blocks, revision, append, batches, save, timeline };
}

test('cached history preserves branches, erased edges and offline spending without reopening the ledger', async () => {
  const { replica, reads, blocks, revision, append, batches, save, timeline } = ledger();
  const item = crypto.randomUUID();
  const recovery = crypto.randomUUID();
  const list: Content = { kind: 'recovery', title: 'Printout', secret: 'alpha\nbeta' };
  const base = revision(item, [], {
    kind: 'password',
    title: 'Initial',
    secret: 'private',
    otpSecret: 'private-seed',
    otp: { algorithm: 'SHA1', digits: 6, period: 30 },
  });
  const codes = revision(recovery, [], list);
  const start = append(base, codes);
  const live = revision(item, [base.id], { kind: 'password', title: 'Current', secret: 'new' });
  append(live);
  const sibling = revision(item, [base.id], { kind: 'password', title: 'Sibling' });
  const fork = append(sibling);
  const broken = { ...revision(item, [live.id], liveValue()), ciphertext: 'invalid' };
  const invalid = append(broken);
  const gone = { ...revision(item, [sibling.id], liveValue()), ciphertext: '', keys: [] };
  const erased = append(gone);
  function liveValue(): Content {
    return { kind: 'note', title: 'Placeholder' };
  }
  for (let i = 0; i < 62; i++) append(revision(crypto.randomUUID(), [], liveValue()));
  const pending = {
    id: crypto.randomUUID(),
    created: new Date(500).toISOString(),
    revisions: [
      revision(item, [live.id], { kind: 'password', title: 'Offline' }),
      revision(recovery, [codes.id], { ...list, spent: ['beta'] }),
    ],
  };
  await save(pending);
  await timeline().project();
  reads.length = 0;
  const reopened = timeline();
  const view = await reopened.project();
  expect(view.heads.filter((e) => e.item === item).map((e) => e.id)).toEqual([broken.id, pending.revisions[0]!.id]);
  const past = await reopened.at(start.id);
  expect(JSON.stringify(past)).not.toContain('private');
  expect((await reopened.at(fork.id)).map((e) => e.id)).toContain(sibling.id);
  expect((await reopened.at(invalid.id)).map((e) => e.id)).toContain(live.id);
  const atErasure = await reopened.at(erased.id);
  expect(atErasure.some((e) => e.id === gone.id && e.destroyed)).toBe(true);
  expect(atErasure.some((e) => e.id === sibling.id)).toBe(false);
  const first = await reopened.history({});
  expect(first.moments).toHaveLength(50);
  expect(first.moments[0]?.id).toBe(pending.id);
  const rest = await reopened.history({ before: first.next });
  expect([...first.moments, ...rest.moments].map((p) => p.id)).toEqual(
    [pending, ...batches.slice().reverse()].map((p) => p.id),
  );
  expect((await reopened.history({ item: recovery })).moments.map((p) => p.id)).toEqual([pending.id, start.id]);
  expect((await reopened.history({ cutoff: 501 })).moments).toEqual([]);
  expect((await reopened.history({ stream: 'pending' })).moments.map((p) => p.id)).toEqual([pending.id]);
  expect((await reopened.history({ cutoff: 1000 })).moments.map((p) => p.id)).toEqual([start.id]);
  expect(reads.filter((key) => key.includes('/b/'))).toEqual([]);
  expect((await reopened.entry(codes.id))?.value.spent).toEqual(['beta']);
  expect(reads.filter((key) => key.includes('/b/'))).toHaveLength(1);
  blocks.delete(root(replica.pending) + 'i/s/' + recovery);
  const rebuilt = timeline();
  await rebuilt.project();
  expect((await rebuilt.entry(codes.id))?.value.spent).toEqual(['beta']);
});

test('a new suffix boundary preserves the registration and pending deletion but prevents current use', async () => {
  const { host, profile, replica, reads, blocks, revision, append, save, timeline } = ledger();
  const item = crypto.randomUUID();
  const rpId = 'kobe.jp';
  const origin = 'https://login.kobe.jp';
  // Zero-filled format samples only.
  const passkey = { rpId, credentialId: 'A'.repeat(43), userHandle: 'AA', privateKey: 'A'.repeat(86) };
  const value: Content = {
    kind: 'passkey',
    title: 'Mail',
    username: 'Reader',
    account: crypto.randomUUID(),
    url: origin,
    passkey,
  };
  const saved = revision(item, [], value);
  const commit = append(saved);
  const removed = revision(item, [saved.id], { kind: 'note', title: 'Deleted item' }, true);
  await save({ id: crypto.randomUUID(), created: commit.created, revisions: [removed] });
  const strict = (row: typeof saved) => decrypt(host, profile.id, replica.directory, commit, row, true);
  expect((await strict(saved)).id).toBe(saved.id);
  for (const invalid of [
    { ...value, url: 'https://evilkobe.jp' },
    { ...value, url: 'https://127.0.0.1', passkey: { ...passkey, rpId: '127.0.0.1' } },
    { ...value, passkey: { ...passkey, userHandle: 'AA==' } },
  ])
    await expect(strict(revision(item, [], invalid))).rejects.toThrow();
  expect(() => safeContent(value, [])).toThrow();

  const cold = timeline();
  const view = await cold.project();
  const heads = await cold.at(commit.id);
  expect(heads[0]?.credential).toEqual({ rpId, credentialId: passkey.credentialId });
  expect(heads[0]?.value.passkey).toBeUndefined();
  const request = { kind: 'get' as const, rpId, origin, ids: [], data: { challenge: 'unused' } };
  expect(passkeyHead({ ...view, heads }, profile.id, saved.id, request)).toBeUndefined();
  expect(view.heads).toHaveLength(1);
  expect(view.heads[0]).toMatchObject({
    id: removed.id,
    parents: [saved.id],
    deleted: true,
    credential: heads[0]!.credential,
  });

  // Old indexes could record a policy rejection as an invalid item, even with matching row counts.
  for (const log of [replica.commits, replica.pending]) {
    const prefix = root(log) + 'i/';
    const checkpoint = JSON.parse(blocks.get(prefix + 'done')!);
    delete checkpoint.format;
    if (log === replica.commits) {
      blocks.set(prefix + 'invalid/' + item, '1');
      checkpoint.counts['invalid/'] = 1;
    }
    blocks.set(prefix + 'done', JSON.stringify(checkpoint));
  }
  reads.length = 0;
  const rebuilt = timeline();
  expect((await rebuilt.project()).heads).toEqual(view.heads);
  expect(await rebuilt.invalid(item)).toBe(false);
  expect(reads.filter((key) => key.includes('/b/'))).toHaveLength(2);
  reads.length = 0;
  expect((await timeline().project()).heads).toEqual(view.heads);
  expect(reads.filter((key) => key.includes('/b/'))).toEqual([]);
});
