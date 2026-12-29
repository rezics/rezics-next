import { verifyDPoP } from '@rezics/auth-contract/dpop';
import { afterEach, expect, mock, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createRezicsDevice } from './rezics-device';
import { createRezicsShelf } from './rezics-shelf';

const issuer = 'http://127.0.0.1:3200';
const catalogUrl = 'http://127.0.0.1:3300';
const offer = {
  verification_uri: issuer + '/device',
  device_code: 'synthetic_device_code_for_a_local_fixture',
  user_code: 'TEST-1234',
  expires_in: 60,
};
const scopes = ['library_entry:list', 'progress_session:list'];
const request = { name: 'Gaming PC', remember: true, scopes };
const first = {
  scope: scopes.join(' '),
  access_token: 'synthetic.access.one',
  token_type: 'DPoP',
  account_id: randomUUID(),
  grant_id: 'a'.repeat(43),
  refresh_token: 'fixture.' + 'b'.repeat(43),
  refresh_expires_in: 2_592_000,
  expires_in: 300,
};
const rotated = { ...first, access_token: 'synthetic.access.two', refresh_token: 'fixture.' + 'c'.repeat(43) };
const directories: string[] = [];
afterEach(() => {
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fixture() {
  mkdirSync('.temp', { recursive: true });
  const dataDir = mkdtempSync('.temp/device-');
  directories.push(dataDir);
  const file = join(dataDir, 'rezics-device.vault');
  const vault = new Map<string, string>();
  const secretStorage = {
    isAvailable: mock(async () => true),
    encrypt: mock(async (value: string) => {
      const opaque = randomUUID();
      vault.set(opaque, value);
      return opaque;
    }),
    decrypt: mock(async (value: string) => vault.get(value)!),
  };
  const replies: (Response | Promise<Response>)[] = [Response.json(offer), Response.json(first)];
  const requests: { url: URL; form: URLSearchParams; headers: Headers }[] = [];
  const fetcher: typeof fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(String(input));
      requests.push({ url, form: init?.body as URLSearchParams, headers: new Headers(init?.headers) });
      const response = replies.shift();
      if (!response) throw new Error('No response');
      return response;
    },
    { preconnect: fetch.preconnect },
  );
  const options = {
    issuer,
    catalogUrl,
    dataDir,
    fetcher,
    locale: 'en',
    openExternal: mock(async (_uri: string) => {}),
    secretStorage,
  };
  const time = { now: () => 0, wait: async () => {} };
  const start = () => createRezicsDevice(options, time);
  const device = start();
  async function approve(remember = true) {
    await device.handlers.signInRezicsDevice(randomUUID(), { ...request, remember });
    await device.handlers.setRezicsConnected(true);
  }
  return { device, approve, start, file, options, secretStorage, requests, replies, vault };
}

test('remembered sessions bind the issuer and account, rotate once on demand and never expose credentials to IPC', async () => {
  const { approve, device, file, requests, replies, vault, start } = fixture();
  await approve();
  expect(requests[0]?.form.get('device_name')).toBe(request.name);
  expect(requests[0]?.form.get('scope')).toBe(first.scope);
  expect(JSON.stringify(await device.handlers.readRezicsDevice())).not.toContain(first.refresh_token);
  const sealed = readFileSync(file, 'utf8');
  expect(sealed).not.toContain(first.account_id);
  expect(vault.get(sealed)).not.toContain(first.access_token);
  await device.abandonRendererRequests();
  const resumed = start();
  expect(await resumed.handlers.readRezicsDevice()).toMatchObject({
    connected: false,
    account: { id: first.account_id },
  });
  await resumed.handlers.setRezicsConnected(true);
  await expect(resumed.authorize(['app_data:write'])).rejects.toThrow('permissions');
  expect(requests).toHaveLength(2);
  const renewal = Promise.withResolvers<Response>();
  replies.push(renewal.promise);
  const reads = Promise.all([resumed.authorize(scopes), resumed.authorize(scopes)]);
  expect(existsSync(file)).toBe(false);
  renewal.resolve(Response.json(rotated));
  const [a, b] = await reads;
  expect(a.token).toBe(rotated.access_token);
  expect(b.signal).toBe(a.signal);
  expect(requests).toHaveLength(3);
  expect(requests[2]?.form.get('refresh_token')).toBe(first.refresh_token);
  expect(vault.get(readFileSync(file, 'utf8'))).toContain(rotated.refresh_token);
  replies.push(new Response(null, { status: 200 }));
  await resumed.handlers.signOutRezicsDevice(true);
  expect(requests.at(-1)?.url.pathname).toBe('/revoke');
  expect(requests.at(-1)?.form.get('token')).toBe(rotated.refresh_token);
  expect(requests.at(-1)?.form.get('token_type_hint')).toBe('refresh_token');
  const proofs = await Promise.all(requests.map(({ url, headers }) => verifyDPoP(headers.get('dpop'), 'POST', url)));
  expect(proofs.every((proof) => proof && proof.jkt === proofs[0]?.jkt)).toBe(true);
  expect(new Set(proofs.map((proof) => proof?.replay)).size).toBe(requests.length);
  expect(a.signal.aborted).toBe(true);
  expect(existsSync(file)).toBe(false);
  expect(resumed.currentAccount()).toBeUndefined();
});

test('temporary approval works without a vault, reads multiple pages and drops previous account access on switch', async () => {
  const { approve, device, options, file, requests, replies, secretStorage } = fixture();
  secretStorage.isAvailable.mockResolvedValue(false);
  await expect(approve()).rejects.toThrow('Protected storage');
  expect(requests).toHaveLength(0);
  await approve(false);
  expect(existsSync(file)).toBe(false);
  const { signal } = await device.authorize(scopes);
  const shelf = createRezicsShelf(options, async () => [], undefined, device);
  device.subscribe(() => void shelf.abandonRendererRequests());
  replies.push(
    Response.json({ libraryEntries: [], next: 'first-private-cursor' }),
    Response.json({ libraryEntries: [], next: 'second-private-cursor' }),
  );
  const firstPage = randomUUID();
  const nextPage = randomUUID();
  expect(await shelf.handlers.beginRezicsShelf(firstPage, 'video-games')).toEqual({ status: 'reading' });
  expect(await shelf.handlers.finishRezicsShelf(firstPage)).toMatchObject({ status: 'ready', hasNext: true });
  await shelf.handlers.beginRezicsShelf(nextPage, 'video-games', firstPage);
  expect(await shelf.handlers.finishRezicsShelf(nextPage)).toMatchObject({ status: 'ready' });
  expect(requests[3]?.url.searchParams.get('cursor')).toBe('first-private-cursor');
  expect(requests[3]?.headers.get('Authorization')).toBe('DPoP ' + first.access_token);
  await device.handlers.setRezicsConnected(false);
  expect(signal.aborted).toBe(true);
  await expect(device.authorize(scopes)).rejects.toThrow('Sign in');
  await device.handlers.signOutRezicsDevice(false);
  const replacement = randomUUID();
  replies.push(Response.json(offer), Response.json({ ...first, account_id: replacement, grant_id: 'd'.repeat(43) }));
  await approve(false);
  expect(device.currentAccount()?.accountId).toBe(replacement);
  await expect(shelf.handlers.beginRezicsShelf(randomUUID(), 'video-games', nextPage)).rejects.toThrow('first shelf');
  expect(secretStorage.encrypt).not.toHaveBeenCalled();
});

test('rejects unexpected consent, compromised endpoint pairs and unapproved scopes without exposing responses', async () => {
  const { device, requests, options, replies, approve, file } = fixture();
  await expect(
    device.handlers.signInRezicsDevice(randomUUID(), { ...request, scopes: ['account:update'] }),
  ).rejects.toThrow();
  await expect(device.handlers.signInRezicsDevice(randomUUID(), { ...request, name: 'D:/games' })).rejects.toThrow();
  const mismatched = createRezicsDevice({ ...options, issuer: 'https://auth.rezics.com' });
  await expect(mismatched.handlers.signInRezicsDevice(randomUUID(), request)).rejects.toThrow('Could not sign in');
  expect(requests).toHaveLength(0);
  replies[1] = Response.json({ ...first, scope: first.scope + ' app_data:write' });
  await expect(approve()).rejects.toThrow('Could not sign in');
  expect(device.currentAccount()).toBeUndefined();
  expect(existsSync(file)).toBe(false);
});

test('cancel invalidates the displayed code and rejects a late approval, including renderer loss', async () => {
  const { options, file } = fixture();
  const wait = Promise.withResolvers<void>();
  const shown = Promise.withResolvers<void>();
  const device = createRezicsDevice(options, { now: () => 0, wait: () => wait.promise });
  device.subscribe(() => shown.resolve());
  const id = randomUUID();
  const approving = device.handlers.signInRezicsDevice(id, request);
  await shown.promise;
  const state = await device.handlers.readRezicsDevice();
  expect(state.offer?.userCode).toBe(offer.user_code);
  expect(JSON.stringify(state)).not.toContain(offer.device_code);
  await device.handlers.openRezicsVerification(id);
  expect(options.openExternal).toHaveBeenCalledWith(offer.verification_uri);
  await device.abandonRendererRequests();
  wait.resolve();
  await approving;
  await expect(device.handlers.openRezicsVerification(id)).rejects.toThrow();
  expect(device.currentAccount()).toBeUndefined();
  expect(existsSync(file)).toBe(false);
});

test('ambiguous rotation and changed account replies require fresh consent, with no replay after restart', async () => {
  for (const reply of [
    new Response('ambiguous', { status: 502 }),
    Response.json({ ...rotated, account_id: randomUUID() }),
  ]) {
    const { approve, start, replies, requests, file } = fixture();
    await approve();
    const restored = start();
    await restored.handlers.setRezicsConnected(true);
    replies.push(reply);
    await expect(restored.authorize(scopes)).rejects.toThrow('Sign in again');
    expect(existsSync(file)).toBe(false);
    const next = start();
    await next.handlers.setRezicsConnected(true);
    await expect(next.authorize(scopes)).rejects.toThrow('Sign in');
    expect(requests).toHaveLength(3);
  }
});

test('revocation during rotation invalidates waiters and removes the rotated grant without saving it', async () => {
  const { approve, start, replies, requests, file } = fixture();
  await approve();
  const restored = start();
  await restored.handlers.setRezicsConnected(true);
  const rotation = Promise.withResolvers<Response>();
  replies.push(rotation.promise, new Response(null));
  const pending = restored.authorize(scopes);
  const signOut = restored.handlers.signOutRezicsDevice(true);
  rotation.resolve(Response.json(rotated));
  await expect(pending).rejects.toThrow('Sign in');
  await signOut;
  expect(requests.at(-1)?.form.get('token')).toBe(rotated.refresh_token);
  expect(existsSync(file)).toBe(false);
});

test('a narrowed grant clears active work and requires an explicit resume under the remaining permissions', async () => {
  const { approve, start, replies } = fixture();
  await approve();
  const restored = start();
  await restored.handlers.setRezicsConnected(true);
  const previous = restored.currentAccount();
  replies.push(Response.json({ ...rotated, scope: 'library_entry:list' }));
  await expect(restored.authorize(scopes)).rejects.toThrow('permissions changed');
  expect(previous?.signal.aborted).toBe(true);
  expect(restored.currentAccount()).toBeUndefined();
  const state = await restored.handlers.readRezicsDevice();
  expect(state.account?.scopes).toEqual(['library_entry:list']);
  await restored.handlers.setRezicsConnected(true);
  await expect(restored.authorize(scopes)).rejects.toThrow('permissions');
  expect((await restored.authorize(['library_entry:list'])).token).toBe(rotated.access_token);
});

test('a locked vault or mismatched issuer cannot expose the account, send a credential or replace the saved device', async () => {
  const { approve, start, options, secretStorage, file, requests } = fixture();
  await approve();
  const original = readFileSync(file, 'utf8');
  const other = createRezicsDevice({ ...options, issuer: 'http://localhost:3200' });
  await other.handlers.setRezicsConnected(true);
  expect(await other.handlers.readRezicsDevice()).toMatchObject({ connected: false, blocked: true });
  expect(other.currentAccount()).toBeUndefined();
  secretStorage.decrypt.mockRejectedValueOnce(new Error(first.refresh_token));
  const locked = start();
  const saved = await locked.handlers.readRezicsDevice();
  expect(saved.account).toBeUndefined();
  expect(JSON.stringify(saved)).not.toContain(first.refresh_token);
  await expect(locked.handlers.signInRezicsDevice(randomUUID(), request)).rejects.toThrow('Could not sign in');
  expect(readFileSync(file, 'utf8')).toBe(original);
  expect(requests).toHaveLength(2);
  await locked.handlers.signOutRezicsDevice(false);
  expect(existsSync(file)).toBe(false);
});

test('losing the network invalidates online work but retains the local queue until explicit disconnect', async () => {
  const { device, approve, requests } = fixture();
  await approve();
  const firstSession = await device.authorize(scopes);
  const count = requests.length;
  await device.handlers.setRezicsConnected(false, true);
  expect(firstSession.signal.aborted).toBe(true);
  expect(device.currentAccount()?.accountId).toBe(first.account_id);
  await expect(device.authorize(scopes)).rejects.toThrow();
  expect(requests).toHaveLength(count);
  const offline = device.currentAccount()!;
  await device.handlers.setRezicsConnected(false);
  expect(offline.signal.aborted).toBe(true);
  expect(device.currentAccount()).toBeUndefined();
});
