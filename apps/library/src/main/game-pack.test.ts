import { createLauncher } from '@rezics/launcher-core';
import { afterEach, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fixtureDirectories } from '../../../../packages/launcher-core/test/fixtures/directories';
import { locale, writeGamePack } from '../../../../packages/launcher-core/test/fixtures/game-packs';
import { manualModDesktop } from './manual-mods';

const directories = fixtureDirectories('desktop-game-pack-');
afterEach(directories.cleanup);

test('a private shop pack stays bound to the selected installation, receipt and single native approval', async () => {
  const offline = async (): Promise<never> => {
    throw new Error('Unexpected network request.');
  };
  const core = createLauncher({
    dataDir: await directories.create(),
    catalogUrl: 'https://catalog.example.invalid',
    webUrl: 'https://rezics.example.invalid',
    launcherVersion: '0.1.0',
    openExternal: offline,
  });
  async function installation() {
    const root = await realpath(await directories.create());
    const executable = join(root, 'Game.exe');
    const mods = join(root, 'mods');
    await mkdir(mods);
    await writeFile(executable, 'fixture', { mode: 0o700 });
    const { id } = await core.importInstance({ kind: 'local', name: 'Factorio', executable });
    return { root, executable, mods, id };
  }
  const first = await installation();
  const selected = await installation();
  const downloads = await realpath(await directories.create());
  const file = join(downloads, 'private-download.zip');
  const record = join(downloads, 'private.json');
  const { bytes, sha256 } = await writeGamePack(file, locale);
  const receipt = {
    id: 'sky-locale',
    productId: randomUUID(),
    targetId: randomUUID(),
    stamp: '1'.repeat(64),
    title: 'Blue sky',
    version: '1.0.1',
    requires: [],
    file: { name: 'sky.zip', size: bytes.length, sha256 },
    license: {
      name: 'Personal',
      terms: 'For the buyer only.',
      seats: 1,
      commercial: false,
      modify: false,
      redistribute: false,
      attribution: true,
      training: false,
    },
    source: { kind: 'order', status: 'held', orderId: randomUUID(), transactionId: 'private-order-charge' },
  };
  let accepted = false;
  let detail = '';
  let paths: string[] = [];
  const desktop = manualModDesktop(
    core,
    async () => paths.shift() ?? null,
    async () => null,
    offline,
    async (_, text) => {
      detail = text;
      return accepted;
    },
    (english) => english,
  );
  const { chooseGamePack, finishGamePack } = desktop.handlers;
  const choose = () => {
    paths = [record, file, selected.root];
    return chooseGamePack(selected.id, 'factorio', '2.0.16');
  };
  try {
    await writeFile(record, JSON.stringify({ review: receipt }));
    await expect(choose()).rejects.toThrow('completed receipt');
    await writeFile(record, JSON.stringify({ receipt }));
    const comparison = await choose();
    for (const value of [downloads, selected.root, receipt.source.orderId, receipt.source.transactionId])
      expect(JSON.stringify(comparison)).not.toContain(value);
    expect(await finishGamePack(comparison!.ticket, true)).toBe(false);
    expect(detail).toContain(selected.executable);
    expect(detail).toContain(join(selected.mods, 'blue-sky_1.0.1.zip'));
    await expect(finishGamePack(comparison!.ticket, true)).rejects.toThrow('Review');
    accepted = true;
    const changed = await choose();
    await writeFile(record, JSON.stringify({ receipt: { ...receipt, license: { ...receipt.license, seats: 2 } } }));
    await expect(finishGamePack(changed!.ticket, true)).rejects.toThrow('Review');
    const moved = await choose();
    const settings = await core.readLocalGameSettings(selected.id);
    await core.updateLocalGameSettings(selected.id, { name: 'Different installation label' }, settings.revision);
    await expect(finishGamePack(moved!.ticket, true)).rejects.toThrow('Review');
    const abandoned = await choose();
    await desktop.abandon();
    await expect(finishGamePack(abandoned!.ticket, true)).rejects.toThrow('Review');
    expect(await readdir(selected.mods)).toEqual([]);
    const fresh = await choose();
    expect(await finishGamePack(fresh!.ticket, true)).toBe(true);
    expect(await readFile(join(selected.mods, 'blue-sky_1.0.1.zip'))).toEqual(bytes);
    expect(await readdir(first.mods)).toEqual([]);
  } finally {
    await desktop.abandon();
  }
});
