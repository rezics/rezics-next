import { afterEach, expect, mock, test } from 'bun:test';
import { generateArguments, MinecraftFolder } from '@xmcl/core';
import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createLauncher } from '../src/index.ts';
import { MinecraftAuth } from '../src/minecraft-auth.ts';
import { minecraftLaunchOptions } from '../src/minecraft-accounts.ts';
import { writeJson } from '../src/storage.ts';

const storage = {
  encrypt: (plain: string) => Buffer.from(plain).toString('base64'),
  decrypt: (encoded: string) => Buffer.from(encoded, 'base64').toString(),
};
const scratch = join(import.meta.dir, '../../../.temp');
const roots: string[] = [];
const owner = { id: 'a'.repeat(32), name: 'OwnerA' };
const other = { id: 'b'.repeat(32), name: 'OwnerB' };

async function fixture() {
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'minecraft-player-'));
  roots.push(root);
  const file = join(root, 'minecraft-account.json');
  const local = join(root, 'minecraft-offline-profiles.json');
  const requests = mock(async () => {
    throw new Error('Unexpected network request');
  });
  const fetcher = requests as unknown as typeof fetch;
  function restart(client = 'test-client') {
    return new MinecraftAuth(client, file, storage, fetcher);
  }
  async function authorized(expiry = Date.now() + 60_000) {
    const data = {
      version: 2,
      clientId: 'test-client',
      activeId: owner.id,
      profiles: [
        { profile: owner, token: 'fixture-session', refresh: 'fixture-refresh', expiresAt: expiry },
        { profile: other, token: 'other-session', expiresAt: Date.now() + 60_000 },
      ],
    };
    await writeJson(file, { encrypted: storage.encrypt(JSON.stringify(data)) });
    return restart();
  }
  const terminal = () => new MinecraftAuth(undefined, file, undefined, fetcher);
  return { root, local, restart, authorized, terminal, requests, fetcher };
}

afterEach(async () => {
  for (const path of roots.splice(0)) await rm(path, { recursive: true, force: true });
});

test('a disconnected player manages multiple durable names, defaults and removals without protected storage', async () => {
  const { terminal, requests } = await fixture();
  const auth = terminal();
  const [first, second] = await Promise.all([
    auth.createOffline({ name: 'Ridge' }),
    auth.createOffline({ name: 'Valley' }),
  ]);
  expect(first.id).not.toBe(second.id);
  expect(first.state).toBe('link-required');
  expect((await auth.accounts()).activeId).toBe(first.id);
  await auth.select(second.id);
  expect(await auth.editOffline(second.id, { name: 'Shore' })).toMatchObject({ id: second.id, name: 'Shore' });
  const reopened = terminal();
  expect(await reopened.account()).toEqual({ id: second.id, name: 'Shore' });
  expect((await reopened.accounts()).profiles).toHaveLength(2);
  await expect(reopened.launchCredentials()).rejects.toThrow('link a Microsoft account');
  await expect(reopened.editOffline(first.id, { name: 'shore' })).rejects.toThrow('already saved');
  await expect(reopened.createOffline({ name: 'X' })).rejects.toThrow('3 to 16');
  await expect(reopened.createOffline({ name: 'New', ownerId: owner.id })).rejects.toThrow('saved Microsoft owner');
  await reopened.forget(second.id);
  expect(await terminal().account()).toBeNull();
  await expect(reopened.launchCredentials(second.id)).rejects.toThrow('removed');
  expect((await reopened.createOffline({ name: 'Shore' })).id).not.toBe(second.id);
  expect(requests).not.toHaveBeenCalled();
});

test('a linked player retains its own game UUID on rename and XMCL gets no owner or session credential', async () => {
  const { root, local, authorized, restart, requests } = await fixture();
  const auth = await authorized();
  const first = await auth.createOffline({ name: 'Ridge', ownerId: owner.id });
  const second = await auth.createOffline({ name: 'Valley', ownerId: owner.id });
  expect(first).toMatchObject({ ownerId: owner.id, state: 'ready' });
  expect((await auth.accounts()).activeId).toBe(owner.id);
  await auth.select(first.id);
  const selected = await auth.launchCredentials();
  expect(selected).toEqual({ profile: { id: first.id, name: 'Ridge' }, token: '', offline: true });
  const before = minecraftLaunchOptions(selected);
  expect(before.gameProfile?.id).not.toBe(owner.id);
  expect(before.gameProfile?.id).not.toBe(
    minecraftLaunchOptions(await auth.launchCredentials(second.id)).gameProfile?.id,
  );
  await auth.editOffline(first.id, { name: 'Ridge_2' });
  const reopened = restart();
  const updated = minecraftLaunchOptions(await reopened.launchCredentials());
  expect(updated.gameProfile).toEqual({ id: before.gameProfile!.id, name: 'Ridge_2' });
  const folder = new MinecraftFolder(root);
  await writeJson(folder.getVersionJson('fixture'), {
    id: 'fixture',
    mainClass: 'fixture.Game',
    libraries: [],
    arguments: {
      jvm: [],
      game: ['${auth_player_name}', '${auth_uuid}', '${auth_access_token}', '${auth_session}', '${user_type}'],
    },
  });
  const args = await generateArguments({ version: 'fixture', gamePath: root, javaPath: process.execPath, ...updated });
  expect(args.slice(-6)).toEqual(['Ridge_2', before.gameProfile!.id, '0', '0', 'legacy', '--disableMultiplayer']);
  for (const value of [
    JSON.stringify(args),
    JSON.stringify(await reopened.accounts()),
    await readFile(local, 'utf8'),
  ]) {
    expect(value).not.toContain('fixture-session');
    expect(value).not.toContain('fixture-refresh');
  }
  expect(await readFile(local, 'utf8')).not.toContain(owner.id);
  expect(JSON.stringify(args)).not.toContain(owner.id);
  expect(await reopened.launchCredentials(owner.id)).toEqual({ profile: owner, token: 'fixture-session' });
  expect(requests).not.toHaveBeenCalled();
});

test('expiry, a different public client and removal block the exact offline owner without refresh or fallback', async () => {
  const { authorized, restart, requests } = await fixture();
  const auth = await authorized();
  const local = await auth.createOffline({ name: 'Dusk', ownerId: owner.id });
  await auth.select(local.id);
  const changedClient = restart('changed-client');
  await expect(changedClient.launchCredentials()).rejects.toThrow('Reconnect');
  const expired = await authorized(Date.now() - 1);
  const players = await expired.accounts();
  expect(players.profiles.find((row) => row.id === owner.id)?.state).toBe('renew-online');
  expect(players.profiles.find((row) => row.id === local.id)?.state).toBe('needs-sign-in');
  await expect(expired.launchCredentials()).rejects.toThrow('Reconnect');
  await expired.forget(owner.id);
  await expect(expired.launchCredentials(local.id)).rejects.toThrow('link a Microsoft account');
  expect((await expired.editOffline(local.id, { ownerId: other.id })).state).toBe('ready');
  expect((await expired.launchCredentials()).offline).toBe(true);
  await expired.editOffline(local.id, { ownerId: null });
  await expect(expired.launchCredentials()).rejects.toThrow('link a Microsoft account');
  expect(requests).not.toHaveBeenCalled();
});

test('only the host creates player IDs, edited files cannot grant ownership and offline names cannot copy saved players', async () => {
  const { local, authorized, restart, requests } = await fixture();
  const auth = await authorized();
  await expect(auth.createOffline({ name: 'ownera', ownerId: owner.id })).rejects.toThrow('already saved');
  const claimedIdentity = { name: 'Test', id: owner.id };
  await expect(auth.createOffline(claimedIdentity)).rejects.toThrow('Only an offline name');
  await expect(auth.editOffline(owner.id, { name: 'Test' })).rejects.toThrow('saved offline profile');
  const player = await auth.createOffline({ name: 'Dawn' });
  await expect(auth.editOffline(player.id, { ownerId: player.id })).rejects.toThrow('saved Microsoft owner');
  await auth.begin(player.id);
  expect(auth.readSignIn()).toMatchObject({ state: 'failed' });
  await writeFile(
    local,
    JSON.stringify({
      selected: player.id,
      profiles: [{ ...player, state: 'ready', validUntil: Date.now() + 3600000 }],
    }),
  );
  await expect(restart().launchCredentials()).rejects.toThrow('Could not read offline');
  expect(requests).not.toHaveBeenCalled();
});

test('the running identity stays pinned when the next default changes, then clears on exit', async () => {
  const { authorized } = await fixture();
  const auth = await authorized();
  const local = await auth.createOffline({ name: 'Shore', ownerId: owner.id });
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null }) as ChildProcess;
  const changed = mock(() => {});
  const stop = auth.subscribeSignIn(changed);
  auth.trackSession(await auth.launchCredentials(local.id), child);
  await auth.select(other.id);
  expect(await auth.accounts()).toMatchObject({
    activeId: other.id,
    playing: { kind: 'offline', id: local.id, name: 'Shore' },
  });
  child.emit('exit', 0, null);
  expect((await auth.accounts()).playing).toBeUndefined();
  expect(changed).toHaveBeenCalledTimes(3);
  stop();
});

test('Minecraft instance overrides keep player identity through restarts, rename, removal and default reset', async () => {
  const { root, requests, fetcher } = await fixture();
  const reopen = () =>
    createLauncher({
      dataDir: root,
      fetch: fetcher,
      webUrl: 'https://example.invalid',
      catalogUrl: 'https://example.invalid',
      launcherVersion: '0.1.0',
      openExternal: async () => {},
    });
  const launcher = reopen();
  const first = await launcher.createMinecraftOfflineProfile({ name: 'Ridge' });
  const second = await launcher.createMinecraftOfflineProfile({ name: 'Shore' });
  const game = await launcher.createMinecraft({ name: 'World', loader: 'vanilla' });
  await launcher.setMinecraftSettings(game.id, { accountId: second.id, maxMemoryMiB: 2048 });
  await launcher.editMinecraftOfflineProfile(second.id, { name: 'Sea' });
  const restored = reopen();
  expect((await restored.minecraftAccounts()).activeId).toBe(first.id);
  expect((await restored.listInstances())[0]?.minecraft?.settings?.accountId).toBe(second.id);
  await restored.forgetMinecraftAccount(second.id);
  await expect(restored.setMinecraftSettings(game.id, { accountId: second.id })).rejects.toThrow(
    'saved Minecraft account',
  );
  expect((await restored.listInstances())[0]?.minecraft?.settings?.accountId).toBe(second.id);
  const updated = await restored.setMinecraftSettings(game.id, { accountId: null });
  expect(updated.minecraft?.settings).toEqual({ java: { kind: 'managed' }, maxMemoryMiB: 2048 });
  expect(requests).not.toHaveBeenCalled();
});

test('a damaged offline file leaves protected profiles usable only through an explicit identity', async () => {
  const { root, local, authorized, requests } = await fixture();
  const auth = await authorized();
  const player = await auth.createOffline({ name: 'Ridge', ownerId: owner.id });
  await auth.select(player.id);
  const original = await readFile(local, 'utf8');
  const protectedPath = join(root, 'minecraft-account.json');
  const before = await readFile(protectedPath, 'utf8');
  const damaged = '{"selected":"private-corrupt-content",';
  await writeFile(local, damaged);
  const view = await auth.accounts();
  expect(view).toMatchObject({
    persistent: true,
    activeId: null,
    offlineError: expect.stringContaining('Could not read offline Minecraft profiles'),
  });
  expect(view.profiles.map((row) => row.id)).toEqual([owner.id, other.id]);
  expect(JSON.stringify(view)).not.toContain('private-corrupt-content');
  expect(JSON.stringify(view)).not.toContain('fixture-session');
  expect(await auth.account()).toBeNull();
  await expect(auth.launchCredentials()).rejects.toThrow('Could not read offline');
  await expect(auth.launchCredentials(player.id)).rejects.toThrow('Could not read offline');
  await expect(auth.createOffline({ name: 'Another' })).rejects.toThrow('Could not read offline');
  await expect(auth.editOffline(player.id, { name: 'Other' })).rejects.toThrow('Could not read offline');
  await expect(auth.forget(player.id)).rejects.toThrow('Could not read offline');
  await expect(auth.select(other.id)).rejects.toThrow('Could not read offline');
  await expect(auth.signOut()).rejects.toThrow('Could not read offline');
  expect(await auth.launchCredentials(owner.id)).toEqual({ profile: owner, token: 'fixture-session' });
  expect(await readFile(protectedPath, 'utf8')).toBe(before);
  expect((await auth.forget(other.id)).profiles.map((row) => row.id)).toEqual([owner.id]);
  expect(await readFile(local, 'utf8')).toBe(damaged);
  await writeFile(local, original);
  expect(await auth.account()).toEqual({ id: player.id, name: player.name });
  expect(await auth.launchCredentials()).toMatchObject({ offline: true, token: '' });
  expect(await auth.accounts()).not.toHaveProperty('offlineError');
  expect(requests).not.toHaveBeenCalled();
});

test('an invalid selection masks even a valid protected default without changing the protected file', async () => {
  const { root, local, authorized, restart, requests } = await fixture();
  const auth = await authorized();
  const saved = join(root, 'minecraft-account.json');
  const before = await readFile(saved, 'utf8');
  expect(await auth.account()).toEqual(owner);
  const damaged = JSON.stringify({ selected: 'offline:0132456789ab4abca123456789012345', profiles: [] });
  await writeFile(local, damaged);
  for (const current of [auth, restart()]) {
    expect((await current.accounts()).activeId).toBeNull();
    await expect(current.launchCredentials()).rejects.toThrow('Could not read offline');
    expect(await current.launchCredentials(other.id)).toEqual({ profile: other, token: 'other-session' });
  }
  expect(await readFile(saved, 'utf8')).toBe(before);
  expect(await readFile(local, 'utf8')).toBe(damaged);
  expect(requests).not.toHaveBeenCalled();
});

test('loss of the offline store never restores a hidden Microsoft default', async () => {
  const { authorized, restart, local, requests } = await fixture();
  const auth = await authorized(Date.now() - 1);
  const offline = await auth.createOffline({ name: 'Ridge', ownerId: owner.id });
  await auth.select(offline.id);
  await rm(local);
  const reopened = restart();
  expect((await reopened.accounts()).activeId).toBeNull();
  await expect(reopened.launchCredentials()).rejects.toThrow('Select or sign in');
  await expect(reopened.launchCredentials(offline.id)).rejects.toThrow('removed');
  expect(requests).not.toHaveBeenCalled();
});
