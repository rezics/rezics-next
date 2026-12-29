import { expect, test } from 'bun:test';
import { join } from 'node:path';
import type { SteamShortcutRequest } from '@rezics/launcher-core';
import { steamShortcutDesktop } from './steam-shortcuts';

test('Steam writes require a live native account selection, a one-use review and both confirmations', async () => {
  const calls: SteamShortcutRequest[] = [];
  const picked = Promise.withResolvers<string>();
  let firstPick = true;
  const finish = Promise.withResolvers<void>();
  const preview = {
    instanceId: 'game-a',
    instanceName: 'Train',
    title: 'Train — Standalone',
    executable: join('installed', 'rezics-library-host.exe'),
    workingDirectory: 'installed',
    launchOptions: 'steam-play game-a',
    destination: 'shortcuts.vdf',
    backup: null,
    revision: 'reviewed',
    appId: 1,
    gameId: '1',
  };
  const desktop = steamShortcutDesktop(
    {
      async accounts(folder) {
        return [{ id: '123', configDirectory: join(folder, '123', 'config') }];
      },
      async preview(request) {
        calls.push(request);
        return preview;
      },
      async apply(request, approval) {
        calls.push(request);
        expect(approval).toEqual({ revision: 'reviewed', steamStopped: true, confirmWrite: true });
        await finish.promise;
        return preview;
      },
    },
    async () => {
      if (!firstPick) return 'other';
      firstPick = false;
      return picked.promise;
    },
    join('installed', 'REZICS Library.exe'),
    'default',
  );
  const api = desktop.handlers;
  const pending = api.readSteamAccounts('old', true);
  expect(await api.readSteamAccounts('dialog', false)).toEqual([{ id: '123' }]);
  picked.resolve('obsolete');
  expect(await pending).toBeNull();
  const review = () => api.previewSteamShortcut('dialog', 'game-a', '123', preview.title);
  const apply = (ticket: string) => api.applySteamShortcut('dialog', ticket, true, true);
  await expect(api.previewSteamShortcut('dialog', 'game-a', '/unselected', 'title')).rejects.toThrow();
  await expect(api.previewSteamShortcut('dialog', 'game-a', '123', 'title', '/other.exe')).rejects.toThrow();
  const first = await review();
  await api.discardSteamShortcut('dialog', first.ticket);
  await expect(apply(first.ticket)).rejects.toThrow();
  const second = await review();
  await expect(api.applySteamShortcut('dialog', second.ticket, false, true)).rejects.toThrow();
  await expect(api.applySteamShortcut('dialog', second.ticket, true, 'true')).rejects.toThrow();
  await desktop.abandonRendererRequests();
  await expect(apply(second.ticket)).rejects.toThrow();
  expect(calls).toHaveLength(2);
  await api.readSteamAccounts('dialog', true);
  const latest = await review();
  const writing = apply(latest.ticket);
  await expect(apply(latest.ticket)).rejects.toThrow();
  finish.resolve();
  await writing;
  await expect(apply(latest.ticket)).rejects.toThrow();
  expect(calls).toHaveLength(4);
  expect(calls.at(-1)).toEqual({
    instanceId: 'game-a',
    title: preview.title,
    hostExecutable: preview.executable,
    configDirectory: join('other', '123', 'config'),
  });
});
