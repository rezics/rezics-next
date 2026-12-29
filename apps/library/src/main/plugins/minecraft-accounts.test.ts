import type { MinecraftOfflineProfile } from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import { minecraftAccountCommands } from './minecraft-account-automation';
import { minecraftAccountDesktop } from './minecraft-accounts';

test('desktop and host accept only a player name and explicit owner choice, never credentials or supplied identities', async () => {
  const local: MinecraftOfflineProfile = {
    id: 'offline:1000000000004000a000000000000001',
    name: 'Orchard',
    kind: 'offline',
    state: 'link-required',
  };
  const core = {
    createMinecraftOfflineProfile: mock(async () => local),
    editMinecraftOfflineProfile: mock(async () => local),
  };
  const desktop = minecraftAccountDesktop(core);
  const create = async (input: unknown) => desktop.createMinecraftOfflineProfile(input);
  const cli = async (input: unknown) => minecraftAccountCommands['create-minecraft-offline-profile'].run(core, input);
  for (const input of [
    { name: 'Orchard', id: local.id },
    { name: 'Orchard', token: 'unknown' },
    { name: 'Orchard', validUntil: 12 },
    { name: 'Orchard', ownerId: local.id },
    { name: 'Orchard', kind: 'microsoft' },
    { ownerId: 'owner' },
    null,
  ]) {
    await expect(create(input)).rejects.toThrow();
    await expect(cli(input)).rejects.toThrow();
  }
  expect(core.createMinecraftOfflineProfile).not.toHaveBeenCalled();
  expect(await cli({ name: 'Orchard' })).toEqual({ value: local });
  expect(await desktop.createMinecraftOfflineProfile({ name: 'Orchard' })).toEqual(local);
  await desktop.editMinecraftOfflineProfile(local.id, { ownerId: 'owner' });
  expect(core.editMinecraftOfflineProfile).toHaveBeenCalledWith(local.id, { ownerId: 'owner' });
  await minecraftAccountCommands['edit-minecraft-offline-profile'].run(core, { id: local.id, ownerId: null });
  expect(core.editMinecraftOfflineProfile).toHaveBeenLastCalledWith(local.id, { ownerId: null });
});
