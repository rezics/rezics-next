import { expect, spyOn, test } from 'bun:test';
import { connect } from '../src/index';
import { storage, testPlatform } from './memory';
import { Remote } from '../src/sync';
import { profileAddress, releaseLabel } from '../src/protocol';
import { accountScope } from '../src/managed';
import { verifyPeer } from '../src/attestation';
import { Store } from '../src/storage';

test('share recipients must keep both original keys and the same recovery boundary', async () => {
  const owner = crypto.randomUUID();
  const keys = { publicKey: 'encryption', signingKey: 'authority' };
  const peer = { ...keys, id: await profileAddress('independent', keys.publicKey, keys.signingKey) };
  await verifyPeer(owner, peer);
  await expect(verifyPeer(owner, { ...peer, publicKey: 'substituted' })).rejects.toThrow('Verify the recipient');
  await expect(verifyPeer(owner, { ...peer, signingKey: 'substituted' })).rejects.toThrow('Verify the recipient');
  const managed = { ...keys, id: await profileAddress('managed', keys.publicKey, keys.signingKey) };
  await expect(verifyPeer(owner, managed)).rejects.toThrow('same protection');
});

test('a fresh managed picker approval leaves the open manager and its encrypted ticket alone', async () => {
  const server = 'https://sync.example.invalid';
  const account = 'paired';
  const memory = storage();
  const store = new Store(memory.host);
  const profile = {
    id: await profileAddress('managed', 'content', 'authority'),
    publicKey: 'content',
    signingKey: 'authority',
    protectionId: crypto.randomUUID(),
    recovery: null,
    recoveryVerifier: null,
    wrappedKey: null,
  };
  await store.put(store.state, {
    ...store.state,
    server,
    account,
    profile,
    lastSync: new Date().toISOString(),
    ticket: { ciphertext: 'manager', box: 'manager-box' },
  });
  const host = testPlatform({
    ...memory.host,
    managed: async () => {},
    signingKey: async () => profile.signingKey,
    lock: async () => {},
  });
  const current = async () => account;
  const client = await connect(host, { server, current }, 'm-' + (await accountScope(server, account)), true);
  const events = spyOn(Remote.prototype, 'listen').mockResolvedValue(undefined);
  const ended: (string | undefined)[] = [];
  const api = spyOn(Remote.prototype, 'request').mockImplementation(async function <T>(
    this: Remote,
    path: string,
    _method?: string,
    body?: unknown,
  ): Promise<T> {
    if (path === '/login/start') return { ticket: 'approval', code: '0123456789AB', url: server } as T;
    if (path === '/login/finish') return { account, token: 'picker' } as T;
    if (path === '/login/end') {
      ended.push(this.token);
      return {} as T;
    }
    if (path !== '/login/managed') throw Error('Unexpected picker request');
    expect(body).toMatchObject({ expected: profile.id, temporary: true, destroyKey: undefined });
    const publicKey = await crypto.subtle.importKey(
      'spki',
      Buffer.from((body as { recipient: string }).recipient, 'base64'),
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['encrypt'],
    );
    const wrap = async (purpose: 'content' | 'authority') =>
      Buffer.from(
        await crypto.subtle.encrypt(
          { name: 'RSA-OAEP', label: releaseLabel(account, this.device, profile.id, purpose) },
          publicKey,
          new Uint8Array(32),
        ),
      ).toString('base64');
    return {
      profile: { account, ...profile },
      content: await wrap('content'),
      authority: await wrap('authority'),
      created: false,
    } as T;
  });
  try {
    await client.startLogin(server, undefined, undefined, { current, subject: account });
    expect(await client.finishLogin()).toBe('connected');
    expect(client.snapshot().locked).toBe(false);
    await client.lock('page');
    expect(ended).toEqual(['picker']);
    expect(await store.load()).toBe(false);
  } finally {
    await client.lock('page');
    events.mockRestore();
    api.mockRestore();
  }
});

test('an account switch during device approval releases the device before any profile read or write', async () => {
  const client = await connect(testPlatform(storage().host));
  const requests: string[] = [];
  const api = spyOn(Remote.prototype, 'request').mockImplementation(async <T>(path: string): Promise<T> => {
    requests.push(path);
    if (path === '/login/start')
      return { ticket: 'fixture', code: '0123456789AB', url: 'https://example.invalid' } as T;
    if (path === '/login/finish') return { account: 'first', token: 'fixture' } as T;
    if (path === '/login/end') return { signedOut: true } as T;
    throw Error('Unexpected access after account switch');
  });
  try {
    await client.startLogin('https://sync.example.invalid', undefined, undefined, {
      subject: 'first',
      current: async () => 'second',
    });
    await expect(client.finishLogin()).rejects.toThrow('REZICS Account changed');
    expect(client.snapshot().signedIn).toBe(false);
    expect(requests).toEqual(['/login/start', '/login/finish', '/login/end']);
    await expect(client.finishLogin()).rejects.toThrow('Start sign-in again.');
  } finally {
    api.mockRestore();
  }
});

test('an account switch locks the paired browser and resuming the original session requires explicit unlock', async () => {
  const server = 'https://sync.example.invalid';
  const memory = storage();
  const store = new Store(memory.host);
  const profile = {
    id: crypto.randomUUID(),
    publicKey: 'local',
    signingKey: 'signing',
    protectionId: crypto.randomUUID(),
    wrappedKey: 'wrapped',
    recovery: 'recovery',
    recoveryVerifier: 'verifier',
  };
  const previousProtection = crypto.randomUUID();
  await store.put(store.state, {
    ...store.state,
    server,
    profile,
    account: 'original',
    passwordChange: { base: previousProtection },
    ticket: { ciphertext: 'sealed', box: 'box' },
  });
  const host = testPlatform({
    ...memory.host,
    unlock: async () => {},
    open: async () => 'fixture',
    signingKey: async () => profile.signingKey,
    attest: async () => 'proof',
    lock: async () => {},
  });
  let current: string | null = 'different';
  let offline = false;
  const client = await connect(host, {
    server,
    current: async () => {
      if (offline) throw new TypeError('Offline');
      return current;
    },
  });
  const recipient = {
    id: await profileAddress('independent', 'peer', 'peer-signer'),
    publicKey: 'peer',
    signingKey: 'peer-signer',
  };
  const requests: string[] = [];
  const events = spyOn(Remote.prototype, 'listen').mockResolvedValue(undefined);
  const network = spyOn(globalThis, 'fetch').mockImplementation((async (input) => {
    const path = new URL(String(input)).pathname;
    requests.push(path);
    if (path === '/v1/sync') {
      // The overview was authorized, but the pending password update must not follow it.
      current = 'different';
      return Response.json({ profile: { ...profile, account: 'original', protectionId: previousProtection } });
    }
    if (path === '/v1/login/end') return Response.json({ signedOut: true });
    if (path === '/v1/people/' + recipient.id) return Response.json(recipient);
    throw Error('Unexpected sync request');
  }) as typeof fetch);
  try {
    await client.unlock('local fixture');
    await expect(client.sync()).rejects.toThrow('Sync paused');
    expect(client.snapshot()).toMatchObject({
      locked: true,
      status: 'account-paused',
      pairedAccount: undefined,
      profileId: profile.id,
    });
    current = null;
    await expect(client.person(recipient.id)).rejects.toThrow('Unlock Vault first.');
    expect(requests).toEqual([]);
    offline = true;
    await client.unlock('local fixture');
    await expect(client.sync()).rejects.toThrow('Offline');
    expect(client.snapshot()).toMatchObject({ locked: false, status: 'account-paused', pairedAccount: 'original' });
    expect(requests).toEqual([]);
    await client.lock();
    offline = false;
    current = 'original';
    await expect(client.person(recipient.id)).rejects.toThrow('Unlock Vault first.');
    await client.unlock('local fixture');
    expect((await client.person(recipient.id)).id).toBe(recipient.id);
    await expect(client.sync()).rejects.toThrow('Sync paused');
    expect(client.snapshot()).toMatchObject({ locked: true, status: 'account-paused' });
    await client.unlock('local fixture');
    expect(client.snapshot().passwordChange).toBe('pending');
    await client.disconnect();
    expect(requests).toEqual(['/v1/people/' + recipient.id, '/v1/sync', '/v1/login/end']);
    expect(client.snapshot()).toMatchObject({ locked: true, signedIn: false, status: 'local' });
  } finally {
    if (client.snapshot().signedIn) await client.disconnect().catch(() => {});
    events.mockRestore();
    network.mockRestore();
  }
});
